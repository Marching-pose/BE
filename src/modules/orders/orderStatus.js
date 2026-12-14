import { roundMoney } from '../../utils/money.js';

export const ORDER_STATUSES = [
  'menunggu_dp',
  'dalam_produksi',
  'siap_kirim',
  'selesai',
  'dibatalkan',
];

export const ALLOWED_TRANSITIONS = {
  menunggu_dp: ['dalam_produksi', 'dibatalkan'],
  dalam_produksi: ['siap_kirim', 'dibatalkan'],
  siap_kirim: ['selesai', 'dibatalkan'],
  selesai: [],
  dibatalkan: [],
};

export function canTransition(from, to) {
  return Boolean(ALLOWED_TRANSITIONS[from]?.includes(to));
}

export function computePaymentStatus(paidAmount, finalTotal) {
  const paid = roundMoney(paidAmount);
  if (paid <= 0) {
    return 'unpaid';
  }
  if (finalTotal !== null && finalTotal !== undefined && paid >= roundMoney(finalTotal)) {
    return 'paid';
  }
  return 'dp_paid';
}

export async function recordOrderStatusLog(
  dbClient,
  { orderId, fromStatus = null, toStatus, note = null, changedByUserId = null, createdAt = null }
) {
  if (createdAt) {
    await dbClient.query(
      `INSERT INTO order_status_logs (
         order_id,
         from_status,
         to_status,
         note,
         changed_by_user_id,
         created_at
       )
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [orderId, fromStatus, toStatus, note, changedByUserId, createdAt]
    );
    return;
  }

  await dbClient.query(
    `INSERT INTO order_status_logs (
       order_id,
       from_status,
       to_status,
       note,
       changed_by_user_id
     )
     VALUES ($1, $2, $3, $4, $5)`,
    [orderId, fromStatus, toStatus, note, changedByUserId]
  );
}
