import { env } from '../../config/env.js';
import { query, withTransaction } from '../../db/pool.js';
import { AppError } from '../../utils/AppError.js';
import { roundMoney } from '../../utils/money.js';
import { withOrderCodeRetry } from '../../utils/orderCode.js';
import { buildMeta } from '../../utils/pagination.js';
import { buildOrderMessage, buildWaUrl, calculateEstimate } from '../../utils/whatsapp.js';

function cleanOptionalText(value) {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = String(value).trim();
  return trimmed || null;
}

async function resolveCatalogItems(rawItems, dbClient = { query }) {
  const productIds = [...new Set(rawItems.map((item) => item.product_id))];
  const { rows } = await dbClient.query(
    `SELECT
       p.id,
       p.name,
       p.base_price,
       p.default_material,
       p.default_size_info,
       p.is_available,
       c.name AS category_name
     FROM products p
     JOIN categories c ON c.id = p.category_id
     WHERE p.id = ANY($1::int[])`,
    [productIds]
  );

  const productsById = new Map(rows.map((row) => [row.id, row]));

  return rawItems.map((item) => {
    const product = productsById.get(item.product_id);
    if (!product || !product.is_available) {
      throw new AppError(422, 'BUSINESS_RULE_VIOLATION', 'Produk tidak tersedia untuk dipesan', {
        reason: 'PRODUCT_UNAVAILABLE',
      });
    }

    const unitPrice = roundMoney(product.base_price ?? 0);
    return {
      product_id: product.id,
      product_name_snapshot: product.name,
      category_name_snapshot: product.category_name,
      quantity: item.quantity,
      material_spec: cleanOptionalText(item.material_spec) || product.default_material || null,
      size_spec: cleanOptionalText(item.size_spec) || product.default_size_info || null,
      customer_notes: cleanOptionalText(item.customer_notes),
      unit_price_snapshot: unitPrice,
      subtotal_snapshot: roundMoney(unitPrice * item.quantity),
    };
  });
}

async function insertOrderWithItems({
  customerId,
  repeatedFromOrderId = null,
  orderInput,
  items,
  customer,
}) {
  const { estimated_total, estimated_dp_amount } = calculateEstimate(
    items,
    orderInput.payment_scheme
  );
  const shippingProvince = cleanOptionalText(orderInput.shipping_province);

  return withOrderCodeRetry((orderCode) =>
    withTransaction(async (client) => {
      const waMessage = buildOrderMessage({
        order: {
          ...orderInput,
          shipping_province: shippingProvince,
          order_code: orderCode,
          estimated_total,
          estimated_dp_amount,
        },
        items,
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
          customerId,
          repeatedFromOrderId,
          orderInput.recipient_name,
          orderInput.recipient_phone,
          orderInput.shipping_address,
          shippingProvince,
          orderInput.payment_scheme,
          estimated_total,
          estimated_dp_amount,
          waMessage,
        ]
      );

      const orderRow = orderRes.rows[0];
      const insertedItems = [];

      for (const item of items) {
        const itemRes = await client.query(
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
            orderRow.id,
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
        insertedItems.push(itemRes.rows[0]);
      }

      return {
        order: {
          ...orderRow,
          items: insertedItems,
        },
        wa_message: waMessage,
        wa_url: buildWaUrl(env.OWNER_WHATSAPP_NUMBER, waMessage),
      };
    })
  );
}

export async function previewWhatsapp(input, user) {
  const items = await resolveCatalogItems(input.items);
  const { estimated_total, estimated_dp_amount } = calculateEstimate(items, input.payment_scheme);
  const message = buildOrderMessage({
    order: {
      ...input,
      shipping_province: cleanOptionalText(input.shipping_province),
      order_code: null,
      estimated_total,
      estimated_dp_amount,
    },
    items,
    customer: user,
  });

  return {
    message,
    wa_url: buildWaUrl(env.OWNER_WHATSAPP_NUMBER, message),
    estimated_total,
    estimated_dp_amount,
  };
}

export async function createCustomerOrder(input, user) {
  const items = await resolveCatalogItems(input.items);
  return insertOrderWithItems({
    customerId: user.id,
    orderInput: input,
    items,
    customer: user,
  });
}

export async function listCustomerOrders(customerId, { order_status, page, limit }) {
  const conditions = ['o.customer_id = $1'];
  const params = [customerId];

  if (order_status) {
    params.push(order_status);
    conditions.push(`o.order_status = $${params.length}`);
  }

  const whereSql = `WHERE ${conditions.join(' AND ')}`;
  const offset = (page - 1) * limit;

  const countRes = await query(
    `SELECT COUNT(*) AS total
     FROM orders o
     ${whereSql}`,
    params
  );
  const total = countRes.rows[0]?.total ?? 0;

  const listParams = [...params, limit, offset];
  const { rows } = await query(
    `SELECT
       o.*,
       (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS items_count
     FROM orders o
     ${whereSql}
     ORDER BY o.created_at DESC, o.id DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  return {
    items: rows,
    meta: buildMeta({ page, limit, total }),
  };
}

export async function getCustomerOrderDetail(customerId, orderId) {
  const { rows } = await query(
    `SELECT *
     FROM orders
     WHERE id = $1 AND customer_id = $2`,
    [orderId, customerId]
  );

  const order = rows[0];
  if (!order) {
    throw new AppError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan');
  }

  const [itemsRes, paymentsRes] = await Promise.all([
    query('SELECT * FROM order_items WHERE order_id = $1 ORDER BY id ASC', [orderId]),
    query('SELECT * FROM payments WHERE order_id = $1 ORDER BY paid_at ASC, id ASC', [orderId]),
  ]);

  return {
    ...order,
    items: itemsRes.rows,
    payments: paymentsRes.rows,
  };
}

export async function recordWaRedirect(customerId, orderId) {
  // Preserve the first redirect timestamp across repeat clicks.
  const { rows } = await query(
    `UPDATE orders
     SET wa_redirected_at = COALESCE(wa_redirected_at, NOW())
     WHERE id = $1 AND customer_id = $2
     RETURNING id, wa_message_template, wa_redirected_at`,
    [orderId, customerId]
  );

  const row = rows[0];
  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan');
  }

  return {
    wa_url: buildWaUrl(env.OWNER_WHATSAPP_NUMBER, row.wa_message_template || ''),
    wa_redirected_at: row.wa_redirected_at,
  };
}

export async function repeatCustomerOrder(customerId, sourceOrderId, user) {
  const { rows: orderRows } = await query(
    `SELECT *
     FROM orders
     WHERE id = $1 AND customer_id = $2`,
    [sourceOrderId, customerId]
  );

  const sourceOrder = orderRows[0];
  if (!sourceOrder) {
    throw new AppError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan');
  }

  const { rows: sourceItems } = await query(
    'SELECT * FROM order_items WHERE order_id = $1 ORDER BY id ASC',
    [sourceOrderId]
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

  return insertOrderWithItems({
    customerId,
    repeatedFromOrderId: sourceOrder.id,
    orderInput: {
      recipient_name: sourceOrder.recipient_name,
      recipient_phone: sourceOrder.recipient_phone,
      shipping_address: sourceOrder.shipping_address,
      shipping_province: sourceOrder.shipping_province,
      payment_scheme: sourceOrder.payment_scheme,
    },
    items: copiedItems,
    customer: user,
  });
}
