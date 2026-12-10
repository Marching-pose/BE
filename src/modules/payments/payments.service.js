import { query, withTransaction } from '../../db/pool.js';
import { AppError } from '../../utils/AppError.js';
import { roundMoney } from '../../utils/money.js';
import { buildMeta } from '../../utils/pagination.js';
import { computePaymentStatus } from '../orders/orderStatus.js';

function cleanOptionalText(value) {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = String(value).trim();
  return trimmed || null;
}

async function syncOrderPaymentTotals(client, orderId, finalTotal) {
  const sumRes = await client.query(
    'SELECT COALESCE(SUM(amount), 0) AS total_paid FROM payments WHERE order_id = $1',
    [orderId]
  );
  const nextPaidAmount = roundMoney(sumRes.rows[0]?.total_paid ?? 0);
  const nextPaymentStatus = computePaymentStatus(nextPaidAmount, finalTotal);

  const updateRes = await client.query(
    `UPDATE orders
     SET paid_amount = $1, payment_status = $2
     WHERE id = $3
     RETURNING id, order_code, final_total, paid_amount, payment_status, order_status`,
    [nextPaidAmount, nextPaymentStatus, orderId]
  );

  return updateRes.rows[0];
}

export async function recordOrderPayment(orderId, input, adminUser) {
  return withTransaction(async (client) => {
    const lockRes = await client.query(
      `SELECT id, order_code, final_total, paid_amount, payment_status, order_status
       FROM orders
       WHERE id = $1
       FOR UPDATE`,
      [orderId]
    );
    const order = lockRes.rows[0];

    if (!order) {
      throw new AppError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan');
    }

    if (order.order_status === 'dibatalkan') {
      throw new AppError(
        422,
        'BUSINESS_RULE_VIOLATION',
        'Pesanan yang dibatalkan tidak dapat menerima pembayaran',
        { reason: 'ORDER_CANCELLED' }
      );
    }

    if (order.final_total === null || roundMoney(order.final_total) <= 0) {
      throw new AppError(
        422,
        'BUSINESS_RULE_VIOLATION',
        'Harga final pesanan belum ditetapkan',
        { reason: 'FINAL_TOTAL_NOT_SET' }
      );
    }

    const remaining = roundMoney(roundMoney(order.final_total) - roundMoney(order.paid_amount));
    const amount = roundMoney(input.amount);

    if (amount > remaining) {
      throw new AppError(
        422,
        'BUSINESS_RULE_VIOLATION',
        'Nominal pembayaran melebihi sisa tagihan',
        { reason: 'OVERPAYMENT', details: { remaining } }
      );
    }

    const paidAt = input.paid_at
      ? new Date(input.paid_at).toISOString()
      : new Date().toISOString();

    const insertRes = await client.query(
      `INSERT INTO payments (
         order_id,
         amount,
         payment_type,
         method,
         paid_at,
         note,
         recorded_by_admin_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        orderId,
        amount,
        input.payment_type,
        input.method ?? null,
        paidAt,
        cleanOptionalText(input.note),
        adminUser.id,
      ]
    );

    const updatedOrder = await syncOrderPaymentTotals(client, orderId, order.final_total);

    return {
      payment: insertRes.rows[0],
      order: updatedOrder,
    };
  });
}

export async function listOrderPayments(orderId) {
  const { rows: orderRows } = await query(
    'SELECT id, final_total, paid_amount FROM orders WHERE id = $1',
    [orderId]
  );
  const order = orderRows[0];
  if (!order) {
    throw new AppError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan');
  }

  const { rows: payments } = await query(
    'SELECT * FROM payments WHERE order_id = $1 ORDER BY paid_at ASC, id ASC',
    [orderId]
  );

  const paidAmount = roundMoney(order.paid_amount);
  const remaining =
    order.final_total !== null
      ? Math.max(0, roundMoney(roundMoney(order.final_total) - paidAmount))
      : null;

  return {
    payments,
    summary: {
      final_total: order.final_total,
      paid_amount: paidAmount,
      remaining,
    },
  };
}

export async function deletePayment(paymentId) {
  return withTransaction(async (client) => {
    const paymentRes = await client.query(
      'SELECT id, order_id, amount FROM payments WHERE id = $1',
      [paymentId]
    );
    const payment = paymentRes.rows[0];
    if (!payment) {
      throw new AppError(404, 'NOT_FOUND', 'Data pembayaran tidak ditemukan');
    }

    const lockRes = await client.query(
      `SELECT id, order_code, final_total, paid_amount, payment_status, order_status
       FROM orders
       WHERE id = $1
       FOR UPDATE`,
      [payment.order_id]
    );
    const order = lockRes.rows[0];

    if (order.order_status === 'selesai' || order.order_status === 'dibatalkan') {
      throw new AppError(
        422,
        'BUSINESS_RULE_VIOLATION',
        'Pembayaran pada pesanan selesai atau dibatalkan tidak dapat dihapus',
        { reason: 'ORDER_LOCKED' }
      );
    }

    await client.query('DELETE FROM payments WHERE id = $1', [paymentId]);
    const updatedOrder = await syncOrderPaymentTotals(client, order.id, order.final_total);

    return { order: updatedOrder };
  });
}

export async function listAllPayments({ from, to, payment_type, page, limit }) {
  const conditions = [];
  const params = [];

  if (from) {
    params.push(from);
    conditions.push(`(p.paid_at AT TIME ZONE 'Asia/Jakarta')::date >= $${params.length}::date`);
  }

  if (to) {
    params.push(to);
    conditions.push(`(p.paid_at AT TIME ZONE 'Asia/Jakarta')::date <= $${params.length}::date`);
  }

  if (payment_type) {
    params.push(payment_type);
    conditions.push(`p.payment_type = $${params.length}`);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const offset = (page - 1) * limit;

  const countRes = await query(
    `SELECT COUNT(*) AS total
     FROM payments p
     ${whereSql}`,
    params
  );
  const total = countRes.rows[0]?.total ?? 0;

  const listParams = [...params, limit, offset];
  const { rows } = await query(
    `SELECT
       p.*,
       o.order_code,
       u.name AS customer_name
     FROM payments p
     JOIN orders o ON o.id = p.order_id
     JOIN users u ON u.id = o.customer_id
     ${whereSql}
     ORDER BY p.paid_at DESC, p.id DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  return {
    items: rows,
    meta: buildMeta({ page, limit, total }),
  };
}
