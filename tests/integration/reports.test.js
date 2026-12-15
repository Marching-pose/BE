import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const mockQuery = vi.fn();

vi.mock('../../src/db/pool.js', () => ({
  query: mockQuery,
  pool: { end: vi.fn() },
  withTransaction: vi.fn(),
}));

const { default: app } = await import('../../src/app.js');
const { env } = await import('../../src/config/env.js');

function signToken(sub, role) {
  return jwt.sign({ sub, role }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '1h',
  });
}

const adminUser = {
  id: 1,
  name: 'Owner',
  email: 'owner@example.test',
  phone_wa: '081234567890',
  role: 'admin',
  is_active: true,
};

const customerUser = {
  id: 5,
  name: 'Budi',
  email: 'budi@example.test',
  phone_wa: '081234567891',
  role: 'customer',
  is_active: true,
};

describe('Admin Reports, Dashboard & CSV Export API', () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  it('enforces admin role (guest 401, customer 403)', async () => {
    const customerToken = signToken(5, 'customer');

    expect((await request(app).get('/api/v1/admin/reports/sales/summary')).status).toBe(401);
    expect((await request(app).get('/api/v1/admin/dashboard')).status).toBe(401);

    mockQuery.mockResolvedValue({ rows: [customerUser] });
    expect(
      (
        await request(app)
          .get('/api/v1/admin/reports/sales/summary')
          .set('Authorization', `Bearer ${customerToken}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/admin/dashboard')
          .set('Authorization', `Bearer ${customerToken}`)
      ).status
    ).toBe(403);
  });

  describe('GET /api/v1/admin/reports/sales/summary', () => {
    it('returns summary metrics, orders_by_status, and average_order_value', async () => {
      const adminToken = signToken(1, 'admin');
      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ total_orders: 3, omzet: 10000000 }] })
        .mockResolvedValueOnce({ rows: [{ total_transactions: 2, pemasukan_diterima: 8000000 }] })
        .mockResolvedValueOnce({ rows: [{ piutang: 7000000 }] })
        .mockResolvedValueOnce({
          rows: [
            { order_status: 'menunggu_dp', count: 2 },
            { order_status: 'dalam_produksi', count: 1 },
            { order_status: 'dibatalkan', count: 1 },
          ],
        });

      const res = await request(app)
        .get('/api/v1/admin/reports/sales/summary?from=2026-12-01&to=2026-12-31')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({
        period: { from: '2026-12-01', to: '2026-12-31' },
        total_orders: 3,
        omzet: 10000000,
        total_transactions: 2,
        pemasukan_diterima: 8000000,
        piutang: 7000000,
        average_order_value: 3333333,
        orders_by_status: {
          menunggu_dp: 2,
          dalam_produksi: 1,
          siap_kirim: 0,
          selesai: 0,
          dibatalkan: 1,
        },
      });
    });

    it('returns zeroes for empty periods and 400 for >366 days or from > to', async () => {
      const adminToken = signToken(1, 'admin');

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ total_orders: 0, omzet: 0 }] })
        .mockResolvedValueOnce({ rows: [{ total_transactions: 0, pemasukan_diterima: 0 }] })
        .mockResolvedValueOnce({ rows: [{ piutang: 0 }] })
        .mockResolvedValueOnce({ rows: [] });

      const zeroRes = await request(app)
        .get('/api/v1/admin/reports/sales/summary?from=2025-01-01&to=2025-01-31')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(zeroRes.status).toBe(200);
      expect(zeroRes.body.data.average_order_value).toBe(0);

      mockQuery.mockResolvedValue({ rows: [adminUser] });
      const tooLongRes = await request(app)
        .get('/api/v1/admin/reports/sales/summary?from=2025-01-01&to=2026-01-02')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(tooLongRes.status).toBe(400);

      const invertedRes = await request(app)
        .get('/api/v1/admin/reports/sales/summary?from=2026-12-10&to=2026-12-01')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(invertedRes.status).toBe(400);
    });
  });

  describe('GET /trend, /top-products, /dashboard, and /export/orders.csv', () => {
    it('returns zero-filled monthly trend and rejects invalid interval', async () => {
      const adminToken = signToken(1, 'admin');
      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ period: '2026-11-01', orders: 5, omzet: 25000000 }] })
        .mockResolvedValueOnce({ rows: [{ period: '2026-12-01', pemasukan: 9000000 }] });

      const res = await request(app)
        .get('/api/v1/admin/reports/sales/trend?from=2026-10-01&to=2026-12-31&interval=month')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([
        { period: '2026-10-01', orders: 0, omzet: 0, pemasukan: 0 },
        { period: '2026-11-01', orders: 5, omzet: 25000000, pemasukan: 0 },
        { period: '2026-12-01', orders: 0, omzet: 0, pemasukan: 9000000 },
      ]);

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      const badInterval = await request(app)
        .get('/api/v1/admin/reports/sales/trend?interval=year')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(badInterval.status).toBe(400);
    });

    it('returns top products and enforces limit <= 20', async () => {
      const adminToken = signToken(1, 'admin');
      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({
          rows: [
            {
              product_name: 'Snare Drum 14"',
              category_name: 'Alat Musik',
              total_quantity: 30,
              order_count: 4,
              total_value: 45000000,
            },
          ],
        });

      const res = await request(app)
        .get('/api/v1/admin/reports/sales/top-products?from=2026-12-01&to=2026-12-31&by=value')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data[0].total_value).toBe(45000000);

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      const overLimit = await request(app)
        .get('/api/v1/admin/reports/sales/top-products?limit=21')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(overLimit.status).toBe(400);
    });

    it('returns dashboard summary with latest 5 orders', async () => {
      const adminToken = signToken(1, 'admin');
      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ order_status: 'selesai', count: 6 }] })
        .mockResolvedValueOnce({ rows: [{ total_orders: 9, omzet: 12400000 }] })
        .mockResolvedValueOnce({ rows: [{ pemasukan_diterima: 8000000 }] })
        .mockResolvedValueOnce({ rows: [{ receivable: 15600000 }] })
        .mockResolvedValueOnce({ rows: [{ id: 12, order_code: 'MP-261210-K7QX' }] });

      const res = await request(app)
        .get('/api/v1/admin/dashboard')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.this_month.omzet).toBe(12400000);
      expect(res.body.data.receivable).toBe(15600000);
      expect(res.body.data.latest_orders).toHaveLength(1);
    });

    it('exports masked CSV by default and unmasked CSV when mask=false', async () => {
      const adminToken = signToken(1, 'admin');
      const row = {
        order_code: 'MP-261210-K7QX',
        created_at: '2026-12-10T05:00:00.000Z',
        order_status: 'selesai',
        payment_status: 'paid',
        payment_scheme: 'dp_50',
        customer_name: 'Budi Santoso',
        institution_name: 'SMAN 1 Semarang',
        product_name: 'Snare Drum 14"',
        category_name: 'Alat Musik',
        quantity: 10,
        unit_price: 1500000,
        subtotal: 15000000,
        final_total: 15000000,
        paid_amount: 15000000,
      };

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [row] });

      const maskedRes = await request(app)
        .get('/api/v1/admin/reports/export/orders.csv?from=2026-12-01&to=2026-12-31')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(maskedRes.status).toBe(200);
      expect(maskedRes.headers['content-type']).toContain('text/csv');
      expect(maskedRes.text).toContain('CUST-');
      expect(maskedRes.text).toContain('INST-');
      expect(maskedRes.text).not.toContain('Budi Santoso');

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [row] });

      const unmaskedRes = await request(app)
        .get('/api/v1/admin/reports/export/orders.csv?from=2026-12-01&to=2026-12-31&mask=false')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(unmaskedRes.status).toBe(200);
      expect(unmaskedRes.text).toContain('Budi Santoso');
      expect(unmaskedRes.text).toContain('SMAN 1 Semarang');
    });

    it('supports ?period=all across sales summary, top-products, and CSV export', async () => {
      const adminToken = signToken(1, 'admin');

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({
          rows: [{ total_orders: 149, omzet: 333231000, min_date: '2025-01-03', max_date: '2026-07-11' }],
        })
        .mockResolvedValueOnce({ rows: [{ total_transactions: 149, pemasukan_diterima: 333231000 }] })
        .mockResolvedValueOnce({ rows: [{ piutang: 0 }] })
        .mockResolvedValueOnce({ rows: [{ order_status: 'selesai', count: 149 }] });

      const sumAllRes = await request(app)
        .get('/api/v1/admin/reports/sales/summary?period=all')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(sumAllRes.status).toBe(200);
      expect(sumAllRes.body.data).toMatchObject({
        period: { from: '2025-01-03', to: '2026-07-11', all_time: true },
        total_orders: 149,
        omzet: 333231000,
        pemasukan_diterima: 333231000,
        piutang: 0,
      });

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({
          rows: [
            {
              product_name: 'Kepala Macan (Maskot Bass Drum)',
              category_name: 'Kostum & Atribut Tim',
              total_quantity: 20,
              order_count: 15,
              total_value: 60000000,
            },
          ],
        });

      const topAllRes = await request(app)
        .get('/api/v1/admin/reports/sales/top-products?period=all&limit=20&by=value')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(topAllRes.status).toBe(200);
      expect(topAllRes.body.data[0].total_value).toBe(60000000);
      expect(mockQuery.mock.calls[6][1]).toEqual([20]);

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({
          rows: [
            {
              order_code: 'MP-2025-001',
              created_at: '2025-01-03T05:00:00.000Z',
              order_status: 'selesai',
              payment_status: 'paid',
              payment_scheme: 'full_payment',
              customer_name: 'Siti Aminah',
              institution_name: 'TK ABA Karangkajen',
              product_name: 'Baju Seragam Drumband',
              category_name: 'Kostum & Atribut Tim',
              quantity: 17,
              unit_price: 168000,
              subtotal: 2856000,
              final_total: 2856000,
              paid_amount: 2856000,
            },
          ],
        });

      const csvAllRes = await request(app)
        .get('/api/v1/admin/reports/export/orders.csv?period=all&mask=false')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(csvAllRes.status).toBe(200);
      expect(csvAllRes.headers['content-disposition']).toContain('filename="orders-all.csv"');
      expect(csvAllRes.text).toContain('MP-2025-001');
    });
  });
});
