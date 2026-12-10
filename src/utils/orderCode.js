import crypto from 'node:crypto';
import { AppError } from './AppError.js';

const CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function formatJakartaYYMMDD(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: '2-digit',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${byType.year}${byType.month}${byType.day}`;
}

export function generateOrderCode(date = new Date()) {
  const yymmdd = formatJakartaYYMMDD(date);
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += CHARSET[crypto.randomInt(0, CHARSET.length)];
  }
  return `MP-${yymmdd}-${suffix}`;
}

export async function withOrderCodeRetry(fn, maxAttempts = 5) {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const code = generateOrderCode();
    try {
      return await fn(code);
    } catch (err) {
      const isOrderCodeConflict =
        err?.code === '23505' && (!err.constraint || err.constraint.includes('order_code'));
      if (!isOrderCodeConflict) {
        throw err;
      }
      if (attempt === maxAttempts) {
        throw new AppError(500, 'INTERNAL_ERROR', 'Gagal membuat kode pesanan unik');
      }
    }
  }
  throw new AppError(500, 'INTERNAL_ERROR', 'Gagal membuat kode pesanan unik');
}
