import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const mockQuery = vi.fn();
const mockWithTransaction = vi.fn();

vi.mock('../../src/db/pool.js', () => ({
  query: mockQuery,
  pool: { end: vi.fn() },
  withTransaction: mockWithTransaction,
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
  name: 'Budi Santoso',
  institution_name: 'SMAN 1 Semarang',
  email: 'budi@example.test',
  phone_wa: '081234567891',
  address: 'Jl. Pandanaran No. 1, Semarang',
  role: 'customer',
  is_active: true,
};

describe('Admin Orders & Status API', () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockWithTransaction.mockReset();
  });

  it('enforces admin role (guest 401, customer 403)', async () => {
    const customerToken = signToken(5, 'customer');

    expect((await request(app).get('/api/v1/admin/orders')).status).toBe(401);

    mockQuery.mockResolvedValueOnce({ rows: [customerUser] });
    expect(
      (
        await request(app)
          .get('/api/v1/admin/orders')
          .set('Authorization', `Bearer ${customerToken}`)
      ).status
    ).toBe(403);
  });

  describe('GET /api/v1/admin/orders & GET /api/v1/admin/orders/:id', () => {
    it('searches with escaped wildcards, filters by status/date, and handles empty results', async () => {
      const adminToken = signToken(1, 'admin');
      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ total: 1 }] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 12,
              order_code: 'MP-261210-K7QX',
              customer_id: 5,
              customer_name: 'Budi Santoso',
              customer_institution_name: 'SMAN 1 Semarang',
              customer_phone_wa: '081234567891',
              items_count: 2,
            },
          ],
        });

      const res = await request(app)
        .get('/api/v1/admin/orders')
        .query({ q: '100%_SMAN', order_status: 'menunggu_dp', from: '2026-12-01', to: '2026-12-31' })
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data[0].customer).toEqual({
        id: 5,
        name: 'Budi Santoso',
        institution_name: 'SMAN 1 Semarang',
        phone_wa: '081234567891',
      });
      expect(mockQuery.mock.calls[1][1]).toEqual([
        '%100\\%\\_SMAN%',
        'menunggu_dp',
        '2026-12-01',
        '2026-12-31',
      ]);

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      const badRange = await request(app)
        .get('/api/v1/admin/orders?from=2026-12-10&to=2026-12-01')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(badRange.status).toBe(400);
    });

    it('returns detail with customer, items, payments, or 404 when missing', async () => {
      const adminToken = signToken(1, 'admin');
      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 12,
              order_code: 'MP-261210-K7QX',
              customer_id: 5,
              customer_name: 'Budi',
              customer_institution_name: 'SMAN 1',
              customer_email: 'budi@example.test',
              customer_phone_wa: '081234567891',
              customer_address: 'Semarang',
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [{ id: 31 }] })
        .mockResolvedValueOnce({ rows: [{ id: 7 }] })
        .mockResolvedValueOnce({
          rows: [{ id: 1, from_status: null, to_status: 'menunggu_dp', note: 'Pesanan dibuat' }],
        });

      const okRes = await request(app)
        .get('/api/v1/admin/orders/12')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.customer.email).toBe('budi@example.test');
      expect(okRes.body.data.items).toHaveLength(1);
      expect(okRes.body.data.payments).toHaveLength(1);
      expect(okRes.body.data.status_logs).toHaveLength(1);

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [] });
      const missingRes = await request(app)
        .get('/api/v1/admin/orders/999')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(missingRes.status).toBe(404);
    });
  });

  describe('POST /api/v1/admin/orders', () => {
    it('creates order with catalog & custom items, profile defaults, final_total override, and confirmed_by_admin_id', async () => {
      const adminToken = signToken(1, 'admin');
      const clientQuery = vi
        .fn()
        .mockResolvedValueOnce({
          rows: [
            {
              id: 15,
              order_code: 'MP-261210-ADM1',
              customer_id: 5,
              final_total: 9500000,
              estimated_total: 9500000,
              estimated_dp_amount: 4750000,
              confirmed_by_admin_id: 1,
              order_status: 'menunggu_dp',
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [{ id: 41 }] })
        .mockResolvedValueOnce({ rows: [{ id: 42 }] })
        .mockResolvedValueOnce({ rows: [] });

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [customerUser] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 1,
              name: 'Snare Drum 14"',
              default_material: 'Stainless steel',
              default_size_info: '14 inch',
              category_name: 'Alat Musik',
            },
          ],
        });
      mockWithTransaction.mockImplementationOnce(async (fn) => fn({ query: clientQuery }));

      const res = await request(app)
        .post('/api/v1/admin/orders')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          customer_id: 5,
          payment_scheme: 'dp_50',
          final_total: 9500000,
          items: [
            { product_id: 1, quantity: 5, unit_price: 1500000 },
            { product_name: 'Seragam Custom Mayoret', quantity: 2, unit_price: 1250000 },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.data.confirmed_by_admin_id).toBe(1);
      expect(res.body.data.final_total).toBe(9500000);
      expect(res.body.data.items).toHaveLength(2);
    });

    it('rejects inactive customer (422 CUSTOMER_INACTIVE) and non-customer (404)', async () => {
      const adminToken = signToken(1, 'admin');

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ ...customerUser, is_active: false }] });
      const inactiveRes = await request(app)
        .post('/api/v1/admin/orders')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          customer_id: 5,
          payment_scheme: 'dp_50',
          items: [{ product_name: 'Custom', quantity: 1, unit_price: 100000 }],
        });
      expect(inactiveRes.status).toBe(422);
      expect(inactiveRes.body.reason).toBe('CUSTOMER_INACTIVE');

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ id: 1, role: 'admin', is_active: true }] });
      const nonCustRes = await request(app)
        .post('/api/v1/admin/orders')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          customer_id: 1,
          payment_scheme: 'dp_50',
          items: [{ product_name: 'Custom', quantity: 1, unit_price: 100000 }],
        });
      expect(nonCustRes.status).toBe(404);
    });
  });

  describe('PATCH /api/v1/admin/orders/:id', () => {
    it('replaces items, recalculates final_total and payment_status, and sets confirmed_by_admin_id', async () => {
      const adminToken = signToken(1, 'admin');
      const clientQuery = vi
        .fn()
        .mockResolvedValueOnce({
          rows: [
            {
              id: 12,
              order_status: 'menunggu_dp',
              paid_amount: 3000000,
              final_total: null,
            },
          ],
        })
        .mockResolvedValueOnce({
          rows: [{ id: 1, name: 'Snare Drum', category_name: 'Alat Musik' }],
        })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 12,
              order_status: 'menunggu_dp',
              paid_amount: 3000000,
              final_total: 3000000,
              payment_status: 'paid',
              confirmed_by_admin_id: 1,
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ id: 51 }] })
        .mockResolvedValueOnce({ rows: [{ id: 51, subtotal_snapshot: 3000000 }] })
        .mockResolvedValueOnce({ rows: [{ id: 7, amount: 3000000 }] });

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      mockWithTransaction.mockImplementationOnce(async (fn) => fn({ query: clientQuery }));

      const res = await request(app)
        .patch('/api/v1/admin/orders/12')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          items: [{ product_id: 1, quantity: 3, unit_price: 1000000 }],
        });

      expect(res.status).toBe(200);
      expect(res.body.data.final_total).toBe(3000000);
      expect(res.body.data.payment_status).toBe('paid');
      expect(res.body.data.confirmed_by_admin_id).toBe(1);
    });

    it('rejects locked orders (ORDER_LOCKED) and final_total below paid_amount (FINAL_TOTAL_BELOW_PAID)', async () => {
      const adminToken = signToken(1, 'admin');

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      mockWithTransaction.mockImplementationOnce(async (fn) =>
        fn({
          query: vi.fn().mockResolvedValueOnce({
            rows: [{ id: 12, order_status: 'selesai', paid_amount: 1000000 }],
          }),
        })
      );
      const lockedRes = await request(app)
        .patch('/api/v1/admin/orders/12')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ admin_notes: 'Coba ubah' });
      expect(lockedRes.status).toBe(422);
      expect(lockedRes.body.reason).toBe('ORDER_LOCKED');

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      mockWithTransaction.mockImplementationOnce(async (fn) =>
        fn({
          query: vi.fn().mockResolvedValueOnce({
            rows: [{ id: 12, order_status: 'siap_kirim', paid_amount: 1000000 }],
          }),
        })
      );
      const siapKirimItemsRes = await request(app)
        .patch('/api/v1/admin/orders/12')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          items: [{ product_name: 'Custom', quantity: 1, unit_price: 2000000 }],
        });
      expect(siapKirimItemsRes.status).toBe(422);
      expect(siapKirimItemsRes.body.reason).toBe('ORDER_LOCKED');

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      mockWithTransaction.mockImplementationOnce(async (fn) =>
        fn({
          query: vi.fn().mockResolvedValueOnce({
            rows: [{ id: 12, order_status: 'dalam_produksi', paid_amount: 5000000 }],
          }),
        })
      );
      const belowPaidRes = await request(app)
        .patch('/api/v1/admin/orders/12')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ final_total: 4000000 });
      expect(belowPaidRes.status).toBe(422);
      expect(belowPaidRes.body.reason).toBe('FINAL_TOTAL_BELOW_PAID');
    });
  });

  describe('PATCH /api/v1/admin/orders/:id/status & POST /api/v1/admin/orders/:id/repeat', () => {
    it('transitions siap_kirim -> selesai with completed_at and note, and rejects invalid/unpaid transitions', async () => {
      const adminToken = signToken(1, 'admin');

      const finishClientQuery = vi
        .fn()
        .mockResolvedValueOnce({
          rows: [{ id: 12, order_status: 'siap_kirim', paid_amount: 5000000, admin_notes: null }],
        })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 12,
              order_status: 'selesai',
              completed_at: '2026-12-10T06:00:00.000Z',
              admin_notes: '[2026-12-10 13:00 WIB | selesai] Sudah diterima',
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [] });

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      mockWithTransaction.mockImplementationOnce(async (fn) => fn({ query: finishClientQuery }));
      const finishRes = await request(app)
        .patch('/api/v1/admin/orders/12/status')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ order_status: 'selesai', note: 'Sudah diterima' });
      expect(finishRes.status).toBe(200);
      expect(finishRes.body.data.completed_at).toBeTruthy();

      const [updateSql, updateParams] = finishClientQuery.mock.calls[1];
      expect(updateSql).not.toContain('CASE WHEN $1');
      expect(updateSql).toContain('CASE WHEN $3');
      expect(updateSql).toContain('WHERE id = $4');
      expect(updateParams).toEqual([
        'selesai',
        expect.stringContaining('Sudah diterima'),
        true,
        12,
      ]);

      const prodClientQuery = vi
        .fn()
        .mockResolvedValueOnce({
          rows: [{ id: 12, order_status: 'menunggu_dp', paid_amount: 5000000, admin_notes: null }],
        })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 12,
              order_status: 'dalam_produksi',
              completed_at: null,
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [] });

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      mockWithTransaction.mockImplementationOnce(async (fn) => fn({ query: prodClientQuery }));
      const prodRes = await request(app)
        .patch('/api/v1/admin/orders/12/status')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ order_status: 'dalam_produksi' });
      expect(prodRes.status).toBe(200);
      expect(prodClientQuery.mock.calls[1][1]).toEqual(['dalam_produksi', null, false, 12]);
      expect(prodClientQuery.mock.calls[2][0]).toContain('INSERT INTO order_status_logs');

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      mockWithTransaction.mockImplementationOnce(async (fn) =>
        fn({
          query: vi.fn().mockResolvedValueOnce({
            rows: [{ id: 12, order_status: 'menunggu_dp', paid_amount: 0 }],
          }),
        })
      );
      const unpaidProdRes = await request(app)
        .patch('/api/v1/admin/orders/12/status')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ order_status: 'dalam_produksi' });
      expect(unpaidProdRes.status).toBe(422);
      expect(unpaidProdRes.body.reason).toBe('PAYMENT_REQUIRED');

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      mockWithTransaction.mockImplementationOnce(async (fn) =>
        fn({
          query: vi.fn().mockResolvedValueOnce({
            rows: [{ id: 12, order_status: 'menunggu_dp', paid_amount: 1000000 }],
          }),
        })
      );
      const jumpRes = await request(app)
        .patch('/api/v1/admin/orders/12/status')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ order_status: 'selesai' });
      expect(jumpRes.status).toBe(422);
      expect(jumpRes.body.reason).toBe('INVALID_STATUS_TRANSITION');
    });

    it('POST /api/v1/admin/orders/:id/repeat creates repeat order preserving customer_id', async () => {
      const adminToken = signToken(1, 'admin');
      const clientQuery = vi
        .fn()
        .mockResolvedValueOnce({
          rows: [
            {
              id: 25,
              order_code: 'MP-261210-ADM2',
              customer_id: 5,
              repeated_from_order_id: 12,
              final_total: null,
              order_status: 'menunggu_dp',
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [{ id: 60 }] })
        .mockResolvedValueOnce({ rows: [] });

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 12,
              customer_id: 5,
              recipient_name: 'Budi',
              recipient_phone: '081234567891',
              shipping_address: 'Jl. Pandanaran No. 1, Semarang',
              shipping_province: 'Jawa Tengah',
              payment_scheme: 'dp_50',
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [customerUser] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 31,
              product_id: 1,
              product_name_snapshot: 'Snare Drum',
              category_name_snapshot: 'Alat Musik',
              quantity: 2,
              unit_price_snapshot: 1500000,
            },
          ],
        });
      mockWithTransaction.mockImplementationOnce(async (fn) => fn({ query: clientQuery }));

      const res = await request(app)
        .post('/api/v1/admin/orders/12/repeat')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(201);
      expect(res.body.data.order.customer_id).toBe(5);
      expect(res.body.data.order.repeated_from_order_id).toBe(12);
    });
  });
});
