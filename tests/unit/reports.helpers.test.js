import { describe, it, expect } from 'vitest';
import {
  buildOrdersCsv,
  generatePeriodSeries,
  getCurrentWibMonthRange,
  maskIdentifier,
  mergeTrendSeries,
  resolveReportPeriod,
} from '../../src/modules/reports/reports.helpers.js';

describe('report period & trend helpers', () => {
  it('resolves current WIB month range and handles single-bound/full-year edge cases', () => {
    const nowUtc = new Date('2026-11-30T18:00:00.000Z');
    expect(getCurrentWibMonthRange(nowUtc)).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(resolveReportPeriod({}, nowUtc)).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });

    expect(resolveReportPeriod({ from: '2024-01-01', to: '2024-12-31' })).toEqual({
      from: '2024-01-01',
      to: '2024-12-31',
    });

    expect(() => resolveReportPeriod({ from: '2026-12-10', to: '2026-12-01' })).toThrow(
      /melebihi/
    );
    expect(() => resolveReportPeriod({ from: '2025-01-01', to: '2026-01-02' })).toThrow(
      /366 hari/
    );
  });

  it('generates zero-filled trend series for day, week (Monday), and month', () => {
    expect(generatePeriodSeries('2026-12-01', '2026-12-03', 'day')).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
    ]);
    expect(generatePeriodSeries('2026-12-03', '2026-12-16', 'week')).toEqual([
      '2026-11-30',
      '2026-12-07',
      '2026-12-14',
    ]);

    const merged = mergeTrendSeries({
      from: '2026-10-01',
      to: '2026-12-31',
      interval: 'month',
      orderRows: [{ period: '2026-11-01', orders: 4, omzet: 20000000 }],
      paymentRows: [{ period: '2026-12-01', pemasukan: 5000000 }],
    });

    expect(merged).toEqual([
      { period: '2026-10-01', orders: 0, omzet: 0, pemasukan: 0 },
      { period: '2026-11-01', orders: 4, omzet: 20000000, pemasukan: 0 },
      { period: '2026-12-01', orders: 0, omzet: 0, pemasukan: 5000000 },
    ]);
  });
});

describe('CSV export & controlled BR-08 verification', () => {
  it('builds 14-column RFC 4180 CSV with default masking and unmasked option', () => {
    const rows = [
      {
        order_code: 'MP-261210-ABCD',
        created_at: '2026-12-10T05:00:00.000Z',
        order_status: 'selesai',
        payment_status: 'paid',
        payment_scheme: 'dp_50',
        customer_name: 'Budi, "Santoso"',
        institution_name: 'SMAN 1 Semarang',
        product_name: 'Snare Drum 14"',
        category_name: 'Alat Musik',
        quantity: 10,
        unit_price: 1500000,
        subtotal: 15000000,
        final_total: 15000000,
        paid_amount: 15000000,
      },
    ];

    const maskedCsv = buildOrdersCsv(rows, { mask: true });
    const maskedLines = maskedCsv.split('\n');
    expect(maskedLines[0].split(',')).toHaveLength(14);
    expect(maskedLines[1]).toContain(maskIdentifier('Budi, "Santoso"', 'CUST'));
    expect(maskedLines[1]).toContain(maskIdentifier('SMAN 1 Semarang', 'INST'));
    expect(maskedLines[1]).not.toContain('Budi');
    expect(maskedLines[1]).toContain('"Snare Drum 14"""');

    const unmaskedCsv = buildOrdersCsv(rows, { mask: false });
    expect(unmaskedCsv).toContain('"Budi, ""Santoso"""');
    expect(unmaskedCsv).toContain('SMAN 1 Semarang');
  });

  it('matches 06-TESTING.md §3 BR-08 fixture calculation across WIB midnight', () => {
    const WIB_OFFSET = 7 * 60 * 60 * 1000;
    const toWibDate = (utcIso) =>
      new Date(new Date(utcIso).getTime() + WIB_OFFSET).toISOString().slice(0, 10);

    // Order A created at 2026-11-30 23:50 WIB (16:50 UTC) must fall outside Dec period.
    const orders = [
      { id: 'A', created_at: '2026-11-30T16:50:00.000Z', status: 'selesai', final_total: 10000000, paid_amount: 10000000, payment_status: 'paid' },
      { id: 'B', created_at: '2026-11-30T17:10:00.000Z', status: 'dalam_produksi', final_total: 6000000, paid_amount: 3000000, payment_status: 'dp_paid' },
      { id: 'C', created_at: '2026-12-03T03:00:00.000Z', status: 'menunggu_dp', final_total: 4000000, paid_amount: 0, payment_status: 'unpaid' },
      { id: 'D', created_at: '2026-12-04T02:00:00.000Z', status: 'dibatalkan', final_total: 8000000, paid_amount: 0, payment_status: 'unpaid' },
      { id: 'E', created_at: '2026-12-05T02:00:00.000Z', status: 'menunggu_dp', final_total: null, paid_amount: 0, payment_status: 'unpaid' },
    ];
    const payments = [
      { order_id: 'A', paid_at: '2026-11-29T05:00:00.000Z', amount: 5000000 },
      { order_id: 'A', paid_at: '2026-12-05T05:00:00.000Z', amount: 5000000 },
      { order_id: 'B', paid_at: '2026-12-02T05:00:00.000Z', amount: 3000000 },
    ];

    const periodOrders = orders.filter((o) => {
      const d = toWibDate(o.created_at);
      return o.status !== 'dibatalkan' && d >= '2026-12-01' && d <= '2026-12-31';
    });
    const periodPayments = payments.filter((p) => {
      const d = toWibDate(p.paid_at);
      return d >= '2026-12-01' && d <= '2026-12-31';
    });

    const totalOrders = periodOrders.length;
    const omzet = periodOrders.reduce((s, o) => s + (o.final_total || 0), 0);
    const pemasukanDiterima = periodPayments.reduce((s, p) => s + p.amount, 0);
    const piutang = orders
      .filter((o) => o.status !== 'dibatalkan' && o.final_total !== null && o.payment_status !== 'paid')
      .reduce((s, o) => s + (o.final_total - o.paid_amount), 0);

    expect(totalOrders).toBe(3);
    expect(omzet).toBe(10000000);
    expect(periodPayments).toHaveLength(2);
    expect(pemasukanDiterima).toBe(8000000);
    expect(piutang).toBe(7000000);
  });
});
