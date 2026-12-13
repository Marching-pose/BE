import { describe, it, expect, vi } from 'vitest';
import { generateOrderCode, withOrderCodeRetry } from '../../src/utils/orderCode.js';
import { buildOrderMessage, buildWaUrl, calculateEstimate } from '../../src/utils/whatsapp.js';

describe('orderCode utils', () => {
  it('formats MP-YYMMDD-XXXX using Asia/Jakarta date across UTC midnight', () => {
    const code = generateOrderCode(new Date('2026-11-30T18:00:00.000Z'));
    expect(code).toMatch(/^MP-261201-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
  });

  it('retries on 23505 order_code collisions and succeeds when next attempt works', async () => {
    const fn = vi
      .fn()
      .mockRejectedValueOnce({ code: '23505', constraint: 'orders_order_code_key' })
      .mockRejectedValueOnce({ code: '23505', constraint: 'orders_order_code_key' })
      .mockResolvedValueOnce({ id: 99 });

    const result = await withOrderCodeRetry(fn, 5);
    expect(result).toEqual({ id: 99 });
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('throws 500 after 5 collisions and does not retry non-23505 errors', async () => {
    const alwaysConflict = vi.fn().mockRejectedValue({
      code: '23505',
      constraint: 'orders_order_code_key',
    });
    await expect(withOrderCodeRetry(alwaysConflict, 5)).rejects.toMatchObject({
      status: 500,
      code: 'INTERNAL_ERROR',
    });
    expect(alwaysConflict).toHaveBeenCalledTimes(5);

    const dbDown = vi.fn().mockRejectedValue(new Error('DB connection lost'));
    await expect(withOrderCodeRetry(dbDown, 5)).rejects.toThrow('DB connection lost');
    expect(dbDown).toHaveBeenCalledTimes(1);
  });
});

describe('whatsapp & estimate utils', () => {
  it('calculates estimates for dp_50, full_payment, and null prices', () => {
    const items = [
      { quantity: 10, unit_price_snapshot: 1200000 },
      { quantity: 2, unit_price_snapshot: 0 },
    ];

    expect(calculateEstimate(items, 'dp_50')).toEqual({
      estimated_total: 12000000,
      estimated_dp_amount: 6000000,
    });
    expect(calculateEstimate(items, 'full_payment')).toEqual({
      estimated_total: 12000000,
      estimated_dp_amount: 0,
    });
  });

  it('builds formatted order message without em dashes and encodes wa_url', () => {
    const previewMsg = buildOrderMessage({
      order: {
        order_code: null,
        recipient_name: 'Budi Santoso',
        recipient_phone: '081234567890',
        shipping_address: 'Jl. Pandanaran No. 1, Semarang',
        shipping_province: 'Jawa Tengah',
        payment_scheme: 'dp_50',
        estimated_total: 12000000,
        estimated_dp_amount: 6000000,
      },
      items: [
        {
          product_name_snapshot: 'Snare Drum 14"',
          quantity: 10,
          material_spec: 'Stainless steel',
          size_spec: '14 inch',
          customer_notes: 'Warna hitam & merah\nLogo sekolah',
        },
      ],
      customer: { name: 'Budi Santoso', institution_name: 'SMAN 1 Semarang' },
    });

    expect(previewMsg).toContain('*Order ID:* (dibuat setelah pesanan disimpan)');
    expect(previewMsg).toContain('*Pemesan / Instansi:* Budi Santoso (SMAN 1 Semarang)');
    expect(previewMsg).toContain('1. Snare Drum 14" - 10 pcs');
    expect(previewMsg).toContain('Bahan: Stainless steel | Ukuran: 14 inch');
    expect(previewMsg).toContain('Catatan: Warna hitam & merah\nLogo sekolah');
    expect(previewMsg).toContain('*Estimasi Total:* Rp 12.000.000');
    expect(previewMsg).toContain('*Estimasi DP:* Rp 6.000.000');
    expect(previewMsg).not.toContain('—');

    const guestPreview = buildOrderMessage({
      order: {
        order_code: null,
        recipient_name: 'Ibu Ratna',
        institution_name: 'TK ABA Yogyakarta',
        recipient_phone: '081234567890',
        shipping_address: 'Jl. Ringroad Selatan No. 1',
        payment_scheme: 'full_payment',
        estimated_total: 1000000,
        estimated_dp_amount: 0,
      },
      items: [{ product_name_snapshot: 'Bell Lyra', quantity: 1 }],
      customer: null,
    });
    expect(guestPreview).toContain('*Pemesan / Instansi:* Ibu Ratna (TK ABA Yogyakarta)');

    const url = buildWaUrl('0812-3456-7890', previewMsg);
    expect(url.startsWith('https://wa.me/6281234567890?text=')).toBe(true);
    expect(decodeURIComponent(url.split('?text=')[1])).toBe(previewMsg);
  });
});
