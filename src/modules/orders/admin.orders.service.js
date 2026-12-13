import { env } from '../../config/env.js';
import { query, withTransaction } from '../../db/pool.js';
import { AppError } from '../../utils/AppError.js';
import { roundMoney } from '../../utils/money.js';
import { withOrderCodeRetry } from '../../utils/orderCode.js';
import { buildMeta } from '../../utils/pagination.js';
import { escapeLike } from '../../utils/sql.js';
import { buildOrderMessage, buildWaUrl, calculateEstimate } from '../../utils/whatsapp.js';
import { canTransition, computePaymentStatus, recordOrderStatusLog } from './orderStatus.js';

const SORT_CLAUSE = {
  newest: 'o.created_at DESC, o.id DESC',
  oldest: 'o.created_at ASC, o.id ASC',
  total_desc: 'COALESCE(o.final_total, o.estimated_total) DESC, o.created_at DESC',
};

function cleanOptionalText(value) {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = String(value).trim();
  return trimmed || null;
}

function formatJakartaTimestamp(date = new Date()) {
  const formatted = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  return `${formatted} WIB`;
}

function appendAdminNote(existingNotes, targetStatus, note) {
  const cleaned = cleanOptionalText(note);
  if (!cleaned) {
    return existingNotes ?? null;
  }
  const entry = `[${formatJakartaTimestamp()} | ${targetStatus}] ${cleaned}`;
  return existingNotes ? `${existingNotes}\n${entry}` : entry;
}

function formatAdminOrderSummary(row) {
  const { customer_name, customer_institution_name, customer_phone_wa, items, ...orderFields } = row;
  return {
    ...orderFields,
    items: Array.isArray(items) ? items : [],
    customer: {
      id: row.customer_id,
      name: customer_name,
      institution_name: customer_institution_name ?? null,
      phone_wa: customer_phone_wa,
    },
  };
}

async function insertOrderItems(client, orderId, items) {
  const inserted = [];
  for (const item of items) {
    const res = await client.query(
      `INSERT INTO order_items (
         order_id,
         product_id,
         product_name_snapshot,
         category_name_snapshot,
         quantity,
         customer_notes,
         material_spec,
         size_spec,
         unit_price_snapshot,
         subtotal_snapshot
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        orderId,
        item.product_id,
        item.product_name_snapshot,
        item.category_name_snapshot,
        item.quantity,
        item.customer_notes,
        item.material_spec,
        item.size_spec,
        item.unit_price_snapshot,
        item.subtotal_snapshot,
      ]
    );
    inserted.push(res.rows[0]);
  }
  return inserted;
}

async function resolveAdminItems(rawItems, dbClient = { query }) {
  const productIds = [
    ...new Set(rawItems.map((item) => item.product_id).filter((id) => Number.isInteger(id))),
  ];

  const productsById = new Map();
  if (productIds.length > 0) {
    const { rows } = await dbClient.query(
      `SELECT
         p.id,
         p.name,
         p.default_material,
         p.default_size_info,
         c.name AS category_name
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.id = ANY($1::int[])`,
      [productIds]
    );
    for (const row of rows) {
      productsById.set(row.id, row);
    }
  }

  return rawItems.map((item) => {
    const product = item.product_id ? productsById.get(item.product_id) : null;
    if (item.product_id && !product) {
      throw new AppError(422, 'BUSINESS_RULE_VIOLATION', 'Produk tidak ditemukan di katalog', {
        reason: 'PRODUCT_UNAVAILABLE',
      });
    }

    const unitPrice = roundMoney(item.unit_price);
    return {
      product_id: product ? product.id : null,
      product_name_snapshot: cleanOptionalText(item.product_name) || product.name,
      category_name_snapshot:
        cleanOptionalText(item.category_name) || (product ? product.category_name : 'Custom'),
      quantity: item.quantity,
      material_spec:
        cleanOptionalText(item.material_spec) || (product ? product.default_material : null),
      size_spec: cleanOptionalText(item.size_spec) || (product ? product.default_size_info : null),
      customer_notes: cleanOptionalText(item.customer_notes),
      unit_price_snapshot: unitPrice,
      subtotal_snapshot: roundMoney(unitPrice * item.quantity),
    };
  });
}

export async function listAdminOrders({
  q,
  order_status,
  payment_status,
  customer_id,
  from,
  to,
  sort,
  page,
  limit,
}) {
  const conditions = [];
  const params = [];

  if (q) {
    params.push(`%${escapeLike(q)}%`);
    const idx = params.length;
    conditions.push(
      `(o.order_code ILIKE $${idx} ESCAPE '\\' OR u.name ILIKE $${idx} ESCAPE '\\' OR u.institution_name ILIKE $${idx} ESCAPE '\\' OR o.recipient_name ILIKE $${idx} ESCAPE '\\')`
    );
  }

  if (order_status) {
    params.push(order_status);
    conditions.push(`o.order_status = $${params.length}`);
  }

  if (payment_status) {
    params.push(payment_status);
    conditions.push(`o.payment_status = $${params.length}`);
  }

  if (customer_id !== undefined) {
    params.push(customer_id);
    conditions.push(`o.customer_id = $${params.length}`);
  }

  if (from) {
    params.push(from);
    conditions.push(`(o.created_at AT TIME ZONE 'Asia/Jakarta')::date >= $${params.length}::date`);
  }

  if (to) {
    params.push(to);
    conditions.push(`(o.created_at AT TIME ZONE 'Asia/Jakarta')::date <= $${params.length}::date`);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderSql = SORT_CLAUSE[sort] || SORT_CLAUSE.newest;
  const offset = (page - 1) * limit;

  const countRes = await query(
    `SELECT COUNT(*) AS total
     FROM orders o
     JOIN users u ON u.id = o.customer_id
     ${whereSql}`,
    params
  );
  const total = countRes.rows[0]?.total ?? 0;

  const listParams = [...params, limit, offset];
  const { rows } = await query(
    `SELECT
       o.*,
       u.name AS customer_name,
       u.institution_name AS customer_institution_name,
       u.phone_wa AS customer_phone_wa,
       (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS items_count,
       COALESCE(
         (
           SELECT json_agg(
             json_build_object(
               'id', oi.id,
               'product_id', oi.product_id,
               'product_name_snapshot', oi.product_name_snapshot,
               'category_name_snapshot', oi.category_name_snapshot,
               'quantity', oi.quantity,
               'material_spec', oi.material_spec,
               'size_spec', oi.size_spec,
               'unit_price_snapshot', oi.unit_price_snapshot,
               'subtotal_snapshot', oi.subtotal_snapshot
             )
             ORDER BY oi.id ASC
           )
           FROM order_items oi
           WHERE oi.order_id = o.id
         ),
         '[]'::json
       ) AS items
     FROM orders o
     JOIN users u ON u.id = o.customer_id
     ${whereSql}
     ORDER BY ${orderSql}
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  return {
    items: rows.map(formatAdminOrderSummary),
    meta: buildMeta({ page, limit, total }),
  };
}

export async function getAdminOrderDetail(orderId) {
  const { rows } = await query(
    `SELECT
       o.*,
       u.name AS customer_name,
       u.institution_name AS customer_institution_name,
       u.email AS customer_email,
       u.phone_wa AS customer_phone_wa,
       u.address AS customer_address
     FROM orders o
     JOIN users u ON u.id = o.customer_id
     WHERE o.id = $1`,
    [orderId]
  );

  const row = rows[0];
  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan');
  }

  const {
    customer_name,
    customer_institution_name,
    customer_email,
    customer_phone_wa,
    customer_address,
    ...orderFields
  } = row;

  const [itemsRes, paymentsRes, statusLogsRes] = await Promise.all([
    query('SELECT * FROM order_items WHERE order_id = $1 ORDER BY id ASC', [orderId]),
    query('SELECT * FROM payments WHERE order_id = $1 ORDER BY paid_at ASC, id ASC', [orderId]),
    query(
      `SELECT id, from_status, to_status, note, created_at
       FROM order_status_logs
       WHERE order_id = $1
       ORDER BY created_at ASC, id ASC`,
      [orderId]
    ),
  ]);

  return {
    ...orderFields,
    customer: {
      id: row.customer_id,
      name: customer_name,
      institution_name: customer_institution_name ?? null,
      email: customer_email,
      phone_wa: customer_phone_wa,
      address: customer_address ?? null,
    },
    items: itemsRes.rows,
    payments: paymentsRes.rows,
    status_logs: statusLogsRes.rows,
  };
}

export async function createAdminOrder(input, adminUser) {
  const customerRes = await query(
    `SELECT id, name, institution_name, phone_wa, address, role, is_active
     FROM users
     WHERE id = $1`,
    [input.customer_id]
  );
  const customer = customerRes.rows[0];

  if (!customer || customer.role !== 'customer') {
    throw new AppError(404, 'NOT_FOUND', 'Pelanggan tidak ditemukan');
  }

  if (!customer.is_active) {
    throw new AppError(422, 'BUSINESS_RULE_VIOLATION', 'Akun pelanggan tidak aktif', {
      reason: 'CUSTOMER_INACTIVE',
    });
  }

  const recipientName = cleanOptionalText(input.recipient_name) || customer.name;
  const recipientPhone = cleanOptionalText(input.recipient_phone) || customer.phone_wa;
  const shippingAddress = cleanOptionalText(input.shipping_address) || customer.address;
  const shippingProvince = cleanOptionalText(input.shipping_province);

  if (!shippingAddress || shippingAddress.length < 10) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validasi gagal', {
      errors: [
        {
          field: 'shipping_address',
          message: 'Alamat pengiriman wajib diisi minimal 10 karakter',
        },
      ],
    });
  }

  const items = await resolveAdminItems(input.items);
  const itemsSum = roundMoney(items.reduce((sum, item) => sum + item.subtotal_snapshot, 0));
  const finalTotal =
    input.final_total !== undefined && input.final_total !== null
      ? roundMoney(input.final_total)
      : itemsSum;
  const estimatedTotal = finalTotal;
  const estimatedDpAmount =
    input.payment_scheme === 'dp_50' ? roundMoney(finalTotal * 0.5) : 0;
  const adminNotes = cleanOptionalText(input.admin_notes);

  return withOrderCodeRetry((orderCode) =>
    withTransaction(async (client) => {
      const waMessage = buildOrderMessage({
        order: {
          order_code: orderCode,
          recipient_name: recipientName,
          recipient_phone: recipientPhone,
          shipping_address: shippingAddress,
          shipping_province: shippingProvince,
          payment_scheme: input.payment_scheme,
          estimated_total: estimatedTotal,
          estimated_dp_amount: estimatedDpAmount,
        },
        items,
        customer,
      });

      const orderRes = await client.query(
        `INSERT INTO orders (
           order_code,
           customer_id,
           recipient_name,
           recipient_phone,
           shipping_address,
           shipping_province,
           payment_scheme,
           estimated_total,
           estimated_dp_amount,
           final_total,
           order_status,
           wa_message_template,
           admin_notes,
           confirmed_by_admin_id
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'menunggu_dp', $11, $12, $13)
         RETURNING *`,
        [
          orderCode,
          customer.id,
          recipientName,
          recipientPhone,
          shippingAddress,
          shippingProvince,
          input.payment_scheme,
          estimatedTotal,
          estimatedDpAmount,
          finalTotal,
          waMessage,
          adminNotes,
          adminUser.id,
        ]
      );

      const orderRow = orderRes.rows[0];
      const insertedItems = await insertOrderItems(client, orderRow.id, items);

      await recordOrderStatusLog(client, {
        orderId: orderRow.id,
        fromStatus: null,
        toStatus: 'menunggu_dp',
        note: 'Pesanan dicatat oleh admin',
        changedByUserId: adminUser.id,
      });

      return {
        ...orderRow,
        items: insertedItems,
      };
    })
  );
}

export async function updateAdminOrder(orderId, input, adminUser) {
  return withTransaction(async (client) => {
    const lockRes = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    const order = lockRes.rows[0];

    if (!order) {
      throw new AppError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan');
    }

    if (order.order_status === 'selesai' || order.order_status === 'dibatalkan') {
      throw new AppError(
        422,
        'BUSINESS_RULE_VIOLATION',
        'Pesanan yang sudah selesai atau dibatalkan tidak dapat diubah',
        { reason: 'ORDER_LOCKED' }
      );
    }

    if (
      input.items !== undefined &&
      !['menunggu_dp', 'dalam_produksi'].includes(order.order_status)
    ) {
      throw new AppError(
        422,
        'BUSINESS_RULE_VIOLATION',
        'Item pesanan hanya dapat diubah saat menunggu DP atau dalam produksi',
        { reason: 'ORDER_LOCKED' }
      );
    }

    const resolvedItems =
      input.items !== undefined ? await resolveAdminItems(input.items, client) : null;

    let nextFinalTotal = order.final_total !== null ? roundMoney(order.final_total) : null;
    if (input.final_total !== undefined) {
      nextFinalTotal = roundMoney(input.final_total);
    } else if (resolvedItems !== null) {
      nextFinalTotal = roundMoney(
        resolvedItems.reduce((sum, item) => sum + item.subtotal_snapshot, 0)
      );
    }

    const paidAmount = roundMoney(order.paid_amount);
    if (nextFinalTotal !== null && nextFinalTotal < paidAmount) {
      throw new AppError(
        422,
        'BUSINESS_RULE_VIOLATION',
        'Total final tidak boleh lebih kecil dari jumlah yang sudah dibayar',
        { reason: 'FINAL_TOTAL_BELOW_PAID' }
      );
    }

    const nextPaymentStatus = computePaymentStatus(paidAmount, nextFinalTotal);
    const sets = [];
    const params = [];

    const directFields = {
      recipient_name: input.recipient_name,
      recipient_phone: input.recipient_phone,
      shipping_address: input.shipping_address,
      shipping_province:
        input.shipping_province !== undefined
          ? cleanOptionalText(input.shipping_province)
          : undefined,
      payment_scheme: input.payment_scheme,
      admin_notes:
        input.admin_notes !== undefined ? cleanOptionalText(input.admin_notes) : undefined,
    };

    for (const [col, val] of Object.entries(directFields)) {
      if (val !== undefined) {
        params.push(val);
        sets.push(`${col} = $${params.length}`);
      }
    }

    if (resolvedItems !== null || input.final_total !== undefined) {
      params.push(nextFinalTotal);
      sets.push(`final_total = $${params.length}`);
      params.push(nextPaymentStatus);
      sets.push(`payment_status = $${params.length}`);
      params.push(adminUser.id);
      sets.push(`confirmed_by_admin_id = $${params.length}`);
    }

    let updatedOrder = order;
    if (sets.length > 0) {
      params.push(orderId);
      const updateRes = await client.query(
        `UPDATE orders
         SET ${sets.join(', ')}
         WHERE id = $${params.length}
         RETURNING *`,
        params
      );
      updatedOrder = updateRes.rows[0];
    }

    if (resolvedItems !== null) {
      await client.query('DELETE FROM order_items WHERE order_id = $1', [orderId]);
      await insertOrderItems(client, orderId, resolvedItems);
    }

    const [itemsRes, paymentsRes] = await Promise.all([
      client.query('SELECT * FROM order_items WHERE order_id = $1 ORDER BY id ASC', [orderId]),
      client.query('SELECT * FROM payments WHERE order_id = $1 ORDER BY paid_at ASC, id ASC', [
        orderId,
      ]),
    ]);

    return {
      ...updatedOrder,
      items: itemsRes.rows,
      payments: paymentsRes.rows,
    };
  });
}

export async function updateAdminOrderStatus(
  orderId,
  { order_status: targetStatus, note },
  adminUser = null
) {
  return withTransaction(async (client) => {
    const lockRes = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    const order = lockRes.rows[0];

    if (!order) {
      throw new AppError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan');
    }

    if (!canTransition(order.order_status, targetStatus)) {
      throw new AppError(
        422,
        'BUSINESS_RULE_VIOLATION',
        `Transisi status dari ${order.order_status} ke ${targetStatus} tidak diizinkan`,
        { reason: 'INVALID_STATUS_TRANSITION' }
      );
    }

    if (targetStatus === 'dalam_produksi' && roundMoney(order.paid_amount) <= 0) {
      throw new AppError(
        422,
        'BUSINESS_RULE_VIOLATION',
        'Pesanan harus memiliki pembayaran DP sebelum masuk produksi',
        { reason: 'PAYMENT_REQUIRED' }
      );
    }

    const nextAdminNotes = appendAdminNote(order.admin_notes, targetStatus, note);
    const { rows } = await client.query(
      `UPDATE orders
       SET
         order_status = $1,
         admin_notes = $2,
         completed_at = CASE WHEN $1 = 'selesai' THEN COALESCE(completed_at, NOW()) ELSE completed_at END
       WHERE id = $3
       RETURNING *`,
      [targetStatus, nextAdminNotes, orderId]
    );

    await recordOrderStatusLog(client, {
      orderId,
      fromStatus: order.order_status,
      toStatus: targetStatus,
      note: cleanOptionalText(note),
      changedByUserId: adminUser?.id ?? null,
    });

    return rows[0];
  });
}

export async function repeatAdminOrder(orderId, adminUser = null) {
  const { rows: orderRows } = await query('SELECT * FROM orders WHERE id = $1', [orderId]);
  const sourceOrder = orderRows[0];
  if (!sourceOrder) {
    throw new AppError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan');
  }

  const { rows: customerRows } = await query(
    'SELECT id, name, institution_name, is_active FROM users WHERE id = $1',
    [sourceOrder.customer_id]
  );
  const customer = customerRows[0];
  if (!customer || !customer.is_active) {
    throw new AppError(422, 'BUSINESS_RULE_VIOLATION', 'Akun pelanggan tidak aktif', {
      reason: 'CUSTOMER_INACTIVE',
    });
  }

  const { rows: sourceItems } = await query(
    'SELECT * FROM order_items WHERE order_id = $1 ORDER BY id ASC',
    [orderId]
  );
  if (sourceItems.length === 0) {
    throw new AppError(422, 'BUSINESS_RULE_VIOLATION', 'Pesanan asal tidak memiliki item');
  }

  const copiedItems = sourceItems.map((item) => {
    const unitPrice = roundMoney(item.unit_price_snapshot ?? 0);
    return {
      product_id: item.product_id ?? null,
      product_name_snapshot: item.product_name_snapshot,
      category_name_snapshot: item.category_name_snapshot ?? null,
      quantity: item.quantity,
      material_spec: item.material_spec ?? null,
      size_spec: item.size_spec ?? null,
      customer_notes: item.customer_notes ?? null,
      unit_price_snapshot: unitPrice,
      subtotal_snapshot: roundMoney(unitPrice * item.quantity),
    };
  });

  const { estimated_total, estimated_dp_amount } = calculateEstimate(
    copiedItems,
    sourceOrder.payment_scheme
  );

  return withOrderCodeRetry((orderCode) =>
    withTransaction(async (client) => {
      const waMessage = buildOrderMessage({
        order: {
          order_code: orderCode,
          recipient_name: sourceOrder.recipient_name,
          recipient_phone: sourceOrder.recipient_phone,
          shipping_address: sourceOrder.shipping_address,
          shipping_province: sourceOrder.shipping_province,
          payment_scheme: sourceOrder.payment_scheme,
          estimated_total,
          estimated_dp_amount,
        },
        items: copiedItems,
        customer,
      });

      const orderRes = await client.query(
        `INSERT INTO orders (
           order_code,
           customer_id,
           repeated_from_order_id,
           recipient_name,
           recipient_phone,
           shipping_address,
           shipping_province,
           payment_scheme,
           estimated_total,
           estimated_dp_amount,
           wa_message_template
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING *`,
        [
          orderCode,
          sourceOrder.customer_id,
          sourceOrder.id,
          sourceOrder.recipient_name,
          sourceOrder.recipient_phone,
          sourceOrder.shipping_address,
          sourceOrder.shipping_province ?? null,
          sourceOrder.payment_scheme,
          estimated_total,
          estimated_dp_amount,
          waMessage,
        ]
      );

      const newOrder = orderRes.rows[0];
      const insertedItems = await insertOrderItems(client, newOrder.id, copiedItems);

      await recordOrderStatusLog(client, {
        orderId: newOrder.id,
        fromStatus: null,
        toStatus: 'menunggu_dp',
        note: 'Repeat order dicatat oleh admin',
        changedByUserId: adminUser?.id ?? null,
      });

      return {
        order: {
          ...newOrder,
          items: insertedItems,
        },
        wa_message: waMessage,
        wa_url: buildWaUrl(env.OWNER_WHATSAPP_NUMBER, waMessage),
      };
    })
  );
}
