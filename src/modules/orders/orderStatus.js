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
