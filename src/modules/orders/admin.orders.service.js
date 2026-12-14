import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../../config/env.js';
import { query, withTransaction } from '../../db/pool.js';
import { AppError } from '../../utils/AppError.js';
import { roundMoney } from '../../utils/money.js';
import { generateOrderCode, withOrderCodeRetry } from '../../utils/orderCode.js';
import { buildMeta } from '../../utils/pagination.js';
import {
  buildCsvTemplate,
  normalizeIndoPhoneCell,
  parseDateCell,
  parseIntCell,
  parseMoneyCell,
  pickColumn,
} from '../../utils/spreadsheetImport.js';
import { escapeLike } from '../../utils/sql.js';
import { buildOrderMessage, buildWaUrl, calculateEstimate } from '../../utils/whatsapp.js';
import { slugify } from '../categories/categories.service.js';
import {
  ORDER_STATUSES,
  canTransition,
  computePaymentStatus,
  recordOrderStatusLog,
} from './orderStatus.js';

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

async function insertOrderItems(client, orderId, items, createdAt = null) {
  const inserted = [];
  const hasTimestamp = Boolean(createdAt);
  const sql = hasTimestamp
    ? `INSERT INTO order_items (
         order_id,
         product_id,
         product_name_snapshot,
         category_name_snapshot,
         quantity,
         customer_notes,
         material_spec,
         size_spec,
         unit_price_snapshot,
         subtotal_snapshot,
         created_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`
    : `INSERT INTO order_items (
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
       RETURNING *`;

  for (const item of items) {
    const params = [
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
    ];
    if (hasTimestamp) {
      params.push(createdAt);
    }
    const res = await client.query(sql, params);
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
    const isCompleted = targetStatus === 'selesai';
    const { rows } = await client.query(
      `UPDATE orders
       SET
         order_status = $1,
         admin_notes = $2,
         completed_at = CASE WHEN $3 THEN COALESCE(completed_at, NOW()) ELSE completed_at END
       WHERE id = $4
       RETURNING *`,
      [targetStatus, nextAdminNotes, isCompleted, orderId]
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

const VALID_PAYMENT_SCHEMES = new Set(['dp_50', 'full_payment']);
const VALID_PAYMENT_METHODS = new Set(['transfer', 'tunai', 'qris', 'lainnya']);
const PAID_REQUIRED_STATUSES = new Set(['dalam_produksi', 'siap_kirim', 'selesai']);
const VALID_ORDER_STATUS_SET = new Set(ORDER_STATUSES);

export function getOrdersImportTemplateCsv() {
  return buildCsvTemplate(
    [
      'order_code',
      'order_date',
      'customer_name',
      'customer_email',
      'customer_category',
      'recipient_phone',
      'shipping_address',
      'shipping_province',
      'category_name',
      'product_name',
      'quantity',
      'unit_price',
      'final_total',
      'payment_scheme',
      'payment_status',
      'order_status',
      'paid_amount',
      'detail_custom',
      'admin_notes',
    ],
    [
      {
        order_code: 'MP-2026-101',
        order_date: '2026-07-15',
        customer_name: 'Budi Santoso (SMAN 1 Semarang)',
        customer_email: 'budi@example.test',
        customer_category: 'Sekolah SMA',
        recipient_phone: '081234567890',
        shipping_address: 'Jl. Menteri Supeno No. 1, Semarang',
        shipping_province: 'Jawa Tengah',
        category_name: 'Alat Musik Perkusi',
        product_name: 'Snare Drum HTS 14 Inch',
        quantity: 4,
        unit_price: 1850000,
        final_total: 7400000,
        payment_scheme: 'dp_50',
        payment_status: 'dp_paid',
        order_status: 'dalam_produksi',
        paid_amount: 3700000,
        detail_custom: 'Warna biru metalik logo sekolah',
        admin_notes: 'DP diterima via transfer BCA',
      },
    ]
  );
}

function parseCustomerLabel(rawName, rawCategory = '') {
  const cleaned = String(rawName ?? '').trim();
  const parenMatch = cleaned.match(/^(.+?)\s*\((.+)\)$/);
  if (parenMatch) {
    return {
      name: parenMatch[1].trim().slice(0, 120),
      institutionName: parenMatch[2].trim().slice(0, 150) || null,
    };
  }
  return {
    name: cleaned.slice(0, 120),
    institutionName: String(rawCategory ?? '').trim().slice(0, 150) || null,
  };
}

function normalizeImportCustomerKey(name, institutionName = '') {
  return `${String(name ?? '').trim().toLowerCase()}::${String(institutionName ?? '').trim().toLowerCase()}`;
}

function buildInternalImportEmail(rawName, usedEmails) {
  const localBase = slugify(rawName).slice(0, 60) || 'pelanggan';
  const domain = 'import.marchingpose.local';
  let candidate = `${localBase}@${domain}`;
  let suffix = 2;
  while (usedEmails.has(candidate)) {
    candidate = `${localBase.slice(0, 52)}-${suffix}@${domain}`;
    suffix += 1;
  }
  usedEmails.add(candidate);
  return candidate;
}

function normalizeHistoricalPhone(rawPhone) {
  const cleaned = String(rawPhone ?? '').trim();
  if (!cleaned) {
    return '-';
  }
  const normalized = normalizeIndoPhoneCell(cleaned);
  if (normalized) {
    return normalized.slice(0, 25);
  }
  // Allow masked historical phone numbers such as "0812-2345-XXXX" from legacy sales sheets.
  if (cleaned.length >= 6 && /^[0-9X+\-\s()]+$/i.test(cleaned) && /[0-9]/.test(cleaned)) {
    return cleaned.slice(0, 25);
  }
  return null;
}

function resolveImportOrderCustomer(customerRef, customerById, customerByEmail) {
  if (!customerRef) {
    return null;
  }
  if (/^\d+$/.test(customerRef)) {
    return customerById.get(Number.parseInt(customerRef, 10)) ?? null;
  }
  return customerByEmail.get(customerRef.trim().toLowerCase()) ?? null;
}

function resolveImportOrderProduct(productRef, productById, productByName) {
  if (!productRef) {
    return null;
  }
  if (/^\d+$/.test(productRef)) {
    return productById.get(Number.parseInt(productRef, 10)) ?? null;
  }
  return productByName.get(productRef.trim().toLowerCase()) ?? null;
}

function inferStatusAndPaymentDefaults(rawPaymentStatus, rawOrderStatus, rawPaymentScheme, rawPaidAmount, finalTotal) {
  const payHint = String(rawPaymentStatus ?? '').trim().toLowerCase();
  let inferredOrderStatus = rawOrderStatus;
  let inferredScheme = rawPaymentScheme;
  let paidAmount = rawPaidAmount;

  if (payHint === 'lunas' || payHint === 'paid') {
    inferredOrderStatus = inferredOrderStatus || 'selesai';
    inferredScheme = inferredScheme || 'full_payment';
    if (paidAmount === null) {
      paidAmount = finalTotal;
    }
  } else if (payHint === 'dp' || payHint === 'dp_paid' || payHint === 'uang muka') {
    inferredOrderStatus = inferredOrderStatus || 'dalam_produksi';
    inferredScheme = inferredScheme || 'dp_50';
    if (paidAmount === null) {
      paidAmount = roundMoney(finalTotal * 0.5);
    }
  } else if (payHint === 'belum lunas' || payHint === 'belum bayar' || payHint === 'unpaid') {
    inferredOrderStatus = inferredOrderStatus || 'menunggu_dp';
    if (paidAmount === null) {
      paidAmount = 0;
    }
  } else if (payHint) {
    return { error: { field: 'payment_status', message: `Status pembayaran "${rawPaymentStatus}" tidak dikenali` } };
  }

  return {
    orderStatus: (inferredOrderStatus || 'menunggu_dp').toLowerCase(),
    paymentScheme: (inferredScheme || 'dp_50').toLowerCase(),
    paidAmount: paidAmount ?? 0,
  };
}

function buildImportAdminNotes({
  explicitNotes,
  customerCategory,
  orderNoteType,
  needMoment,
  dataSource,
}) {
  const parts = [];
  if (explicitNotes) {
    parts.push(explicitNotes);
  }
  const metaTags = [
    customerCategory ? `Segmen: ${customerCategory}` : null,
    orderNoteType ? `Jenis Order: ${orderNoteType}` : null,
    needMoment ? `Kebutuhan: ${needMoment}` : null,
    dataSource ? `Sumber: ${dataSource}` : null,
  ].filter(Boolean);
  if (metaTags.length > 0) {
    parts.push(metaTags.join(' | '));
  }
  return parts.length > 0 ? parts.join('\n') : null;
}

function generateUniqueImportOrderCode(existingOrderCodes, orderTimestamp) {
  const dateObj = orderTimestamp ? new Date(orderTimestamp) : new Date();
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = generateOrderCode(dateObj);
    if (!existingOrderCodes.has(candidate)) {
      existingOrderCodes.add(candidate);
      return candidate;
    }
  }
  throw new AppError(500, 'INTERNAL_ERROR', 'Gagal membuat kode pesanan unik');
}

export async function importAdminOrders(rows, adminUser, { mode = 'skip', dryRun = false } = {}) {
  const [customersRes, categoriesRes, productsRes, existingOrdersRes] = await Promise.all([
    query(
      `SELECT id, name, institution_name, lower(email) AS email, phone_wa, address, province, is_active
       FROM users
       WHERE role = 'customer'`
    ),
    query('SELECT id, name, slug FROM categories'),
    query(
      `SELECT p.id, p.name, p.category_id, p.base_price, p.default_material, p.default_size_info, c.name AS category_name
       FROM products p
       JOIN categories c ON c.id = p.category_id`
    ),
    query('SELECT id, customer_id, upper(order_code) AS order_code FROM orders ORDER BY id ASC'),
  ]);

  const customerById = new Map(customersRes.rows.map((c) => [c.id, c]));
  const customerByEmail = new Map(customersRes.rows.map((c) => [c.email, c]));
  const customerByLabelKey = new Map();
  const customerByNameOnly = new Map();
  const usedEmails = new Set(customersRes.rows.map((c) => c.email));
  for (const c of customersRes.rows) {
    customerByLabelKey.set(normalizeImportCustomerKey(c.name, c.institution_name), c);
    if (!customerByNameOnly.has(c.name.trim().toLowerCase())) {
      customerByNameOnly.set(c.name.trim().toLowerCase(), c);
    }
  }

  const categoryBySlug = new Map(categoriesRes.rows.map((c) => [c.slug.toLowerCase(), c]));
  const categoryByName = new Map(categoriesRes.rows.map((c) => [c.name.trim().toLowerCase(), c]));
  const productById = new Map(productsRes.rows.map((p) => [p.id, p]));
  const productByName = new Map(productsRes.rows.map((p) => [p.name.trim().toLowerCase(), p]));

  const existingOrderCodes = new Set(existingOrdersRes.rows.map((o) => o.order_code));
  const lastOrderIdByCustomerId = new Map();
  for (const o of existingOrdersRes.rows) {
    if (o.customer_id) {
      lastOrderIdByCustomerId.set(o.customer_id, o.id);
    }
  }

  const seenOrderCodes = new Set();
  const plannedCustomers = new Map();
  const plannedCategories = new Map();
  const plannedProducts = new Map();
  const preparedRows = [];
  const errors = [];
  let skipped = 0;

  for (const { rowNumber, values } of rows) {
    const rawOrderCode = pickColumn(values, ['order_code', 'kode_pesanan', 'id_pesanan'])
      .toUpperCase()
      .slice(0, 40);
    if (rawOrderCode) {
      if (seenOrderCodes.has(rawOrderCode)) {
        errors.push({
          row: rowNumber,
          field: 'order_code',
          message: `Kode pesanan duplikat dalam file (${rawOrderCode})`,
        });
        continue;
      }
      seenOrderCodes.add(rawOrderCode);
      if (existingOrderCodes.has(rawOrderCode)) {
        skipped += 1;
        continue;
      }
    }

    const orderDateRaw = pickColumn(values, ['order_date', 'tanggal', 'tanggal_pesanan', 'created_at']);
    let orderTimestamp = null;
    if (orderDateRaw) {
      const parsedDate = parseDateCell(orderDateRaw);
      if (!parsedDate) {
        errors.push({
          row: rowNumber,
          field: 'order_date',
          message: `Format tanggal "${orderDateRaw}" tidak valid (gunakan YYYY-MM-DD)`,
        });
        continue;
      }
      orderTimestamp = `${parsedDate}T12:00:00+07:00`;
    }

    const customerRef = pickColumn(values, ['customer_email', 'email_pelanggan', 'email', 'customer_id']);
    const customerNameRaw = pickColumn(values, [
      'customer_name',
      'nama_pelanggan',
      'pelanggan',
      'nama_konsumen',
    ]);
    const customerCategory = pickColumn(values, ['customer_category', 'kategori_pelanggan']);
    const rawPhoneInput = pickColumn(values, [
      'recipient_phone',
      'telepon_penerima',
      'no_wa_penerima',
      'no_hp',
      'phone_wa',
      'no_wa',
      'telepon',
    ]);
    const rawAddressInput = pickColumn(values, ['shipping_address', 'alamat_pengiriman', 'alamat']);
    const rawProvinceInput = pickColumn(values, [
      'shipping_province',
      'provinsi_pengiriman',
      'wilayah',
      'provinsi',
    ]);

    let resolvedCustomer = resolveImportOrderCustomer(customerRef, customerById, customerByEmail);
    let customerPlanKey = null;

    if (!resolvedCustomer && customerNameRaw) {
      const parsedLabel = parseCustomerLabel(customerNameRaw, customerCategory);
      const labelKey = normalizeImportCustomerKey(parsedLabel.name, parsedLabel.institutionName);
      resolvedCustomer =
        customerByLabelKey.get(labelKey) ||
        customerByNameOnly.get(customerNameRaw.trim().toLowerCase()) ||
        null;

      if (!resolvedCustomer) {
        if (!plannedCustomers.has(labelKey)) {
          const autoPhone = normalizeHistoricalPhone(rawPhoneInput);
          if (!autoPhone) {
            errors.push({
              row: rowNumber,
              field: 'recipient_phone',
              message: `Format nomor telepon "${rawPhoneInput}" tidak valid`,
            });
            continue;
          }
          const email =
            customerRef && !/^\d+$/.test(customerRef)
              ? customerRef.trim().toLowerCase()
              : buildInternalImportEmail(customerNameRaw, usedEmails);

          plannedCustomers.set(labelKey, {
            key: labelKey,
            name: parsedLabel.name,
            institution_name: parsedLabel.institutionName,
            email,
            phone_wa: autoPhone,
            address: rawAddressInput || null,
            province: rawProvinceInput || null,
            created_at: orderTimestamp || new Date().toISOString(),
          });
        }
        customerPlanKey = labelKey;
      }
    }

    if (!resolvedCustomer && !customerPlanKey) {
      errors.push({
        row: rowNumber,
        field: customerRef ? 'customer_email' : 'customer_name',
        message: `Pelanggan "${customerRef || customerNameRaw || '(kosong)'}" tidak ditemukan`,
      });
      continue;
    }

    if (resolvedCustomer && !resolvedCustomer.is_active) {
      errors.push({
        row: rowNumber,
        field: 'customer_email',
        message: `Akun pelanggan ${resolvedCustomer.email} sedang tidak aktif`,
      });
      continue;
    }

    const productRef = pickColumn(values, [
      'product_name',
      'item_pesanan',
      'nama_produk',
      'produk',
      'product_id',
    ]);
    if (!productRef || productRef.length < 2) {
      errors.push({
        row: rowNumber,
        field: 'product_name',
        message: 'Nama atau ID produk wajib diisi',
      });
      continue;
    }

    const categoryRaw = pickColumn(values, ['category_name', 'kategori_produk', 'kategori']);
    const matchedProduct = resolveImportOrderProduct(productRef, productById, productByName);
    if (/^\d+$/.test(productRef) && !matchedProduct) {
      errors.push({
        row: rowNumber,
        field: 'product_name',
        message: `Produk ID ${productRef} tidak ditemukan`,
      });
      continue;
    }

    const quantity = parseIntCell(pickColumn(values, ['quantity', 'qty', 'jumlah']));
    if (Number.isNaN(quantity) || quantity === null || quantity < 1 || quantity > 10000) {
      errors.push({
        row: rowNumber,
        field: 'quantity',
        message: 'Jumlah item harus bilangan bulat 1 sampai 10000',
      });
      continue;
    }

    const unitPriceRaw = pickColumn(values, ['unit_price', 'harga_satuan', 'harga']);
    let unitPrice = parseMoneyCell(unitPriceRaw);
    if (
      unitPrice === null &&
      matchedProduct?.base_price !== null &&
      matchedProduct?.base_price !== undefined
    ) {
      unitPrice = roundMoney(matchedProduct.base_price);
    }
    if (unitPrice === null || Number.isNaN(unitPrice)) {
      errors.push({
        row: rowNumber,
        field: 'unit_price',
        message: 'Harga satuan wajib diisi dengan angka >= 0',
      });
      continue;
    }

    const subtotal = roundMoney(unitPrice * quantity);
    const finalTotalRaw = pickColumn(values, ['final_total', 'total_final', 'total_harga', 'total']);
    const finalTotal = finalTotalRaw ? parseMoneyCell(finalTotalRaw) : subtotal;
    if (Number.isNaN(finalTotal)) {
      errors.push({
        row: rowNumber,
        field: 'final_total',
        message: 'Total final harus berupa angka >= 0',
      });
      continue;
    }

    const paidAmountRaw = pickColumn(values, ['paid_amount', 'jumlah_dibayar', 'sudah_dibayar', 'pembayaran']);
    const parsedPaidAmount = paidAmountRaw ? parseMoneyCell(paidAmountRaw) : null;
    if (parsedPaidAmount !== null && Number.isNaN(parsedPaidAmount)) {
      errors.push({
        row: rowNumber,
        field: 'paid_amount',
        message: 'Jumlah dibayar harus berupa angka >= 0',
      });
      continue;
    }

    const inferred = inferStatusAndPaymentDefaults(
      pickColumn(values, ['payment_status', 'status_pembayaran']),
      pickColumn(values, ['order_status', 'status_pesanan', 'status']),
      pickColumn(values, ['payment_scheme', 'skema_pembayaran']),
      parsedPaidAmount,
      finalTotal
    );
    if (inferred.error) {
      errors.push({ row: rowNumber, ...inferred.error });
      continue;
    }

    const { orderStatus, paymentScheme, paidAmount } = inferred;
    if (!VALID_PAYMENT_SCHEMES.has(paymentScheme)) {
      errors.push({
        row: rowNumber,
        field: 'payment_scheme',
        message: 'Skema pembayaran harus dp_50 atau full_payment',
      });
      continue;
    }
    if (!VALID_ORDER_STATUS_SET.has(orderStatus)) {
      errors.push({
        row: rowNumber,
        field: 'order_status',
        message: `Status pesanan "${orderStatus}" tidak valid`,
      });
      continue;
    }
    if (paidAmount > finalTotal) {
      errors.push({
        row: rowNumber,
        field: 'paid_amount',
        message: 'Jumlah dibayar tidak boleh melebihi final_total',
      });
      continue;
    }
    if (PAID_REQUIRED_STATUSES.has(orderStatus) && paidAmount <= 0) {
      errors.push({
        row: rowNumber,
        field: 'paid_amount',
        message: `Status "${orderStatus}" membutuhkan paid_amount > 0`,
      });
      continue;
    }

    const paymentMethodRaw = pickColumn(values, ['payment_method', 'metode_pembayaran']).toLowerCase();
    const paymentMethod = paymentMethodRaw || 'transfer';
    if (!VALID_PAYMENT_METHODS.has(paymentMethod)) {
      errors.push({
        row: rowNumber,
        field: 'payment_method',
        message: 'Metode pembayaran harus transfer, tunai, qris, atau lainnya',
      });
      continue;
    }

    const fallbackCustomer = resolvedCustomer || plannedCustomers.get(customerPlanKey);
    const recipientName = (
      pickColumn(values, ['recipient_name', 'nama_penerima']) || fallbackCustomer.name
    ).slice(0, 120);
    const recipientPhone = rawPhoneInput
      ? normalizeHistoricalPhone(rawPhoneInput)
      : fallbackCustomer.phone_wa;
    if (!recipientPhone) {
      errors.push({
        row: rowNumber,
        field: 'recipient_phone',
        message: 'Nomor telepon penerima tidak valid',
      });
      continue;
    }

    const shippingAddress =
      rawAddressInput || fallbackCustomer.address || 'Alamat pengiriman belum dilengkapi';
    const shippingProvince = (rawProvinceInput || fallbackCustomer.province || '').slice(0, 100) || null;

    // Auto-plan category & product when Kategori_Produk is explicitly supplied on sales import.
    let categoryPlanKey = null;
    let resolvedCategory = null;
    let productPlanKey = null;
    const truncatedProductName = productRef.trim().slice(0, 150);

    if (categoryRaw) {
      const catSlug = slugify(categoryRaw).slice(0, 120) || 'kategori-lainnya';
      const catLower = categoryRaw.trim().toLowerCase();
      resolvedCategory = categoryBySlug.get(catSlug) || categoryByName.get(catLower) || null;
      if (!resolvedCategory && !plannedCategories.has(catSlug)) {
        plannedCategories.set(catSlug, {
          slug: catSlug,
          name: categoryRaw.trim().slice(0, 100),
        });
      }
      if (!resolvedCategory) {
        categoryPlanKey = catSlug;
      }

      if (!matchedProduct) {
        const prodKey = truncatedProductName.toLowerCase();
        if (!plannedProducts.has(prodKey)) {
          plannedProducts.set(prodKey, {
            key: prodKey,
            name: truncatedProductName,
            categoryId: resolvedCategory ? resolvedCategory.id : null,
            categorySlug: categoryPlanKey,
            basePrice: unitPrice,
          });
        }
        productPlanKey = prodKey;
      }
    }

    const categorySnapshot = (
      categoryRaw || (matchedProduct ? matchedProduct.category_name : 'Custom')
    ).slice(0, 100);
    const detailCustom = pickColumn(values, [
      'customer_notes',
      'detail_custom',
      'catatan_pelanggan',
      'spesifikasi',
    ]);
    const materialSpec =
      pickColumn(values, ['material_spec', 'bahan']) ||
      (matchedProduct ? matchedProduct.default_material : null);
    const sizeSpec =
      pickColumn(values, ['size_spec', 'ukuran']) ||
      (matchedProduct ? matchedProduct.default_size_info : null);

    const orderNoteType = pickColumn(values, ['keterangan_order']);
    const needMoment = pickColumn(values, ['momen_kebutuhan']);
    const dataSource = pickColumn(values, ['sumber_data']);
    const adminNotes = buildImportAdminNotes({
      explicitNotes: pickColumn(values, ['admin_notes', 'catatan_admin']),
      customerCategory,
      orderNoteType,
      needMoment,
      dataSource,
    });

    preparedRows.push({
      rawOrderCode,
      orderTimestamp,
      resolvedCustomer,
      customerPlanKey,
      recipientName,
      recipientPhone,
      shippingAddress,
      shippingProvince,
      paymentScheme,
      paymentMethod,
      orderStatus,
      paidAmount,
      finalTotal,
      subtotal,
      unitPrice,
      quantity,
      matchedProduct,
      productPlanKey,
      truncatedProductName,
      categorySnapshot,
      materialSpec: materialSpec ? materialSpec.slice(0, 120) : null,
      sizeSpec: sizeSpec ? sizeSpec.slice(0, 120) : null,
      customerNotes: detailCustom || null,
      adminNotes,
      isRepeatOrder: orderNoteType.toLowerCase().includes('repeat'),
    });
  }

  let customersCreated = 0;
  let categoriesCreated = 0;
  let productsCreated = 0;
  let paymentsCreated = 0;
  let created = 0;

  if (dryRun) {
    return {
      entity: 'orders',
      mode,
      dry_run: true,
      total_rows: rows.length,
      created: preparedRows.length,
      updated: 0,
      skipped,
      failed: errors.length,
      customers_created: plannedCustomers.size,
      categories_created: plannedCategories.size,
      products_created: plannedProducts.size,
      payments_created: preparedRows.filter((r) => r.paidAmount > 0).length,
      errors,
    };
  }

  if (preparedRows.length > 0) {
    const sharedPasswordHash =
      plannedCustomers.size > 0
        ? await bcrypt.hash(crypto.randomBytes(16).toString('hex'), env.BCRYPT_ROUNDS)
        : null;

    await withTransaction(async (client) => {
      const insertedCustomerMap = new Map();
      for (const [planKey, cust] of plannedCustomers.entries()) {
        const res = await client.query(
          `INSERT INTO users (
             name,
             institution_name,
             email,
             password_hash,
             phone_wa,
             address,
             province,
             role,
             is_active,
             created_at,
             updated_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'customer', true, $8, $8)
           RETURNING id, name, institution_name, email, phone_wa, address, province`,
          [
            cust.name,
            cust.institution_name,
            cust.email,
            sharedPasswordHash,
            cust.phone_wa,
            cust.address,
            cust.province,
            cust.created_at,
          ]
        );
        insertedCustomerMap.set(planKey, res.rows[0]);
        customersCreated += 1;
      }

      const insertedCategoryMap = new Map();
      for (const [slugKey, cat] of plannedCategories.entries()) {
        const res = await client.query(
          `INSERT INTO categories (name, slug)
           VALUES ($1, $2)
           ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
           RETURNING id, name, slug`,
          [cat.name, cat.slug]
        );
        insertedCategoryMap.set(slugKey, res.rows[0]);
        categoriesCreated += 1;
      }

      const insertedProductMap = new Map();
      for (const [prodKey, prod] of plannedProducts.entries()) {
        const catId = prod.categoryId ?? insertedCategoryMap.get(prod.categorySlug)?.id;
        if (!catId) {
          continue;
        }
        const res = await client.query(
          `INSERT INTO products (category_id, name, base_price, is_available)
           VALUES ($1, $2, $3, true)
           RETURNING id, name`,
          [catId, prod.name, prod.basePrice]
        );
        insertedProductMap.set(prodKey, res.rows[0]);
        productsCreated += 1;
      }

      for (const row of preparedRows) {
        const customer = row.resolvedCustomer || insertedCustomerMap.get(row.customerPlanKey);
        const productRecord =
          row.matchedProduct || (row.productPlanKey ? insertedProductMap.get(row.productPlanKey) : null);
        const orderCode =
          row.rawOrderCode || generateUniqueImportOrderCode(existingOrderCodes, row.orderTimestamp);
        if (row.rawOrderCode) {
          existingOrderCodes.add(row.rawOrderCode);
        }

        const estimatedDpAmount =
          row.paymentScheme === 'dp_50' ? roundMoney(row.finalTotal * 0.5) : 0;
        const paymentStatus = computePaymentStatus(row.paidAmount, row.finalTotal);
        const itemSnapshot = [
          {
            product_id: productRecord ? productRecord.id : null,
            product_name_snapshot: productRecord ? productRecord.name : row.truncatedProductName,
            category_name_snapshot: row.categorySnapshot,
            quantity: row.quantity,
            material_spec: row.materialSpec,
            size_spec: row.sizeSpec,
            customer_notes: row.customerNotes,
            unit_price_snapshot: row.unitPrice,
            subtotal_snapshot: row.subtotal,
          },
        ];

        const waMessage = buildOrderMessage({
          order: {
            order_code: orderCode,
            recipient_name: row.recipientName,
            recipient_phone: row.recipientPhone,
            shipping_address: row.shippingAddress,
            shipping_province: row.shippingProvince,
            payment_scheme: row.paymentScheme,
            estimated_total: row.finalTotal,
            estimated_dp_amount: estimatedDpAmount,
          },
          items: itemSnapshot,
          customer,
        });

        const repeatedFromOrderId = row.isRepeatOrder
          ? (lastOrderIdByCustomerId.get(customer.id) ?? null)
          : null;
        const isCompleted = row.orderStatus === 'selesai';
        const effectiveTimestamp = row.orderTimestamp || new Date().toISOString();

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
             final_total,
             paid_amount,
             payment_status,
             order_status,
             completed_at,
             wa_message_template,
             admin_notes,
             confirmed_by_admin_id,
             created_at,
             updated_at
           )
           VALUES (
             $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
             CASE WHEN $15 THEN $16::timestamptz ELSE NULL END,
             $17, $18, $19, $16::timestamptz, $16::timestamptz
           )
           RETURNING id, order_code`,
          [
            orderCode,
            customer.id,
            repeatedFromOrderId,
            row.recipientName,
            row.recipientPhone,
            row.shippingAddress,
            row.shippingProvince,
            row.paymentScheme,
            row.finalTotal,
            estimatedDpAmount,
            row.finalTotal,
            row.paidAmount,
            paymentStatus,
            row.orderStatus,
            isCompleted,
            effectiveTimestamp,
            waMessage,
            row.adminNotes,
            adminUser?.id ?? null,
          ]
        );

        const createdOrder = orderRes.rows[0];
        lastOrderIdByCustomerId.set(customer.id, createdOrder.id);

        await insertOrderItems(client, createdOrder.id, itemSnapshot, row.orderTimestamp);

        if (row.paidAmount > 0) {
          const paymentType = row.paidAmount >= row.finalTotal ? 'pelunasan' : 'dp';
          await client.query(
            `INSERT INTO payments (
               order_id,
               amount,
               payment_type,
               method,
               paid_at,
               note,
               recorded_by_admin_id,
               created_at
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $5)`,
            [
              createdOrder.id,
              row.paidAmount,
              paymentType,
              row.paymentMethod,
              effectiveTimestamp,
              'Pembayaran awal tercatat saat import pesanan',
              adminUser?.id ?? null,
            ]
          );
          paymentsCreated += 1;
        }

        await recordOrderStatusLog(client, {
          orderId: createdOrder.id,
          fromStatus: null,
          toStatus: row.orderStatus,
          note: 'Import pesanan dari spreadsheet',
          changedByUserId: adminUser?.id ?? null,
          createdAt: row.orderTimestamp,
        });

        created += 1;
      }
    });
  }

  return {
    entity: 'orders',
    mode,
    dry_run: false,
    total_rows: rows.length,
    created,
    updated: 0,
    skipped,
    failed: errors.length,
    customers_created: customersCreated,
    categories_created: categoriesCreated,
    products_created: productsCreated,
    payments_created: paymentsCreated,
    errors,
  };
}
