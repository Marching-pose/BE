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
  name: 'Budi',
  email: 'budi@example.test',
  phone_wa: '081234567891',
  role: 'customer',
  is_active: true,
};

describe('Admin Payments API', () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockWithTransaction.mockReset();
  });

  it('enforces admin role (guest 401, customer 403)', async () => {
    const customerToken = signToken(5, 'customer');

    expect((await request(app).get('/api/v1/admin/payments')).status).toBe(401);

    mockQuery.mockResolvedValueOnce({ rows: [customerUser] });
    expect(
      (
        await request(app)
          .get('/api/v1/admin/payments')
          .set('Authorization', `Bearer ${customerToken}`)
      ).status
    ).toBe(403);
  });

  describe('POST /api/v1/admin/orders/:id/payments', () => {
    it('records DP then pelunasan with FOR UPDATE lock and updates payment_status atomically', async () => {
      const adminToken = signToken(1, 'admin');

      const dpClientQuery = vi
        .fn()
        .mockResolvedValueOnce({
          rows: [
            {
              id: 12,
              order_code: 'MP-261210-K7QX',
              final_total: 10000000,
              paid_amount: 0,
              payment_status: 'unpaid',
              order_status: 'menunggu_dp',
            },
          ],
        })
        .mockResolvedValueOnce({
          rows: [{ id: 101, order_id: 12, amount: 5000000, payment_type: 'dp' }],
        })
        .mockResolvedValueOnce({ rows: [{ total_paid: 5000000 }] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 12,
              order_code: 'MP-261210-K7QX',
              final_total: 10000000,
              paid_amount: 5000000,
              payment_status: 'dp_paid',
              order_status: 'menunggu_dp',
            },
          ],
        });

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      mockWithTransaction.mockImplementationOnce(async (fn) => fn({ query: dpClientQuery }));

      const dpRes = await request(app)
        .post('/api/v1/admin/orders/12/payments')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: 5000000, payment_type: 'dp', method: 'transfer' });

      expect(dpRes.status).toBe(201);
      expect(dpClientQuery.mock.calls[0][0]).toContain('FOR UPDATE');
      expect(dpRes.body.data.order.payment_status).toBe('dp_paid');
      expect(dpRes.body.data.order.paid_amount).toBe(5000000);

      const fullClientQuery = vi
        .fn()
        .mockResolvedValueOnce({
          rows: [
            {
              id: 12,
              order_code: 'MP-261210-K7QX',
              final_total: 10000000,
              paid_amount: 5000000,
              payment_status: 'dp_paid',
              order_status: 'dalam_produksi',
            },
          ],
        })
        .mockResolvedValueOnce({
          rows: [{ id: 102, order_id: 12, amount: 5000000, payment_type: 'pelunasan' }],
        })
        .mockResolvedValueOnce({ rows: [{ total_paid: 10000000 }] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 12,
              order_code: 'MP-261210-K7QX',
              final_total: 10000000,
              paid_amount: 10000000,
              payment_status: 'paid',
              order_status: 'dalam_produksi',
            },
          ],
        });

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      mockWithTransaction.mockImplementationOnce(async (fn) => fn({ query: fullClientQuery }));

      const fullRes = await request(app)
        .post('/api/v1/admin/orders/12/payments')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: 5000000, payment_type: 'pelunasan', method: 'qris' });

      expect(fullRes.status).toBe(201);
      expect(fullRes.body.data.order.payment_status).toBe('paid');
      expect(fullRes.body.data.order.paid_amount).toBe(10000000);
    });

    it('returns 422 for FINAL_TOTAL_NOT_SET, ORDER_CANCELLED, and OVERPAYMENT with remaining', async () => {
      const adminToken = signToken(1, 'admin');

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      mockWithTransaction.mockImplementationOnce(async (fn) =>
        fn({
          query: vi.fn().mockResolvedValueOnce({
            rows: [{ id: 12, final_total: null, paid_amount: 0, order_status: 'menunggu_dp' }],
          }),
        })
      );
      const noFinalRes = await request(app)
        .post('/api/v1/admin/orders/12/payments')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: 100000, payment_type: 'dp' });
      expect(noFinalRes.status).toBe(422);
      expect(noFinalRes.body.reason).toBe('FINAL_TOTAL_NOT_SET');

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      mockWithTransaction.mockImplementationOnce(async (fn) =>
        fn({
          query: vi.fn().mockResolvedValueOnce({
            rows: [{ id: 12, final_total: 5000000, paid_amount: 0, order_status: 'dibatalkan' }],
          }),
        })
      );
      const cancelledRes = await request(app)
        .post('/api/v1/admin/orders/12/payments')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: 100000, payment_type: 'dp' });
      expect(cancelledRes.status).toBe(422);
      expect(cancelledRes.body.reason).toBe('ORDER_CANCELLED');

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      mockWithTransaction.mockImplementationOnce(async (fn) =>
        fn({
          query: vi.fn().mockResolvedValueOnce({
            rows: [
              { id: 12, final_total: 5000000, paid_amount: 3000000, order_status: 'dalam_produksi' },
            ],
          }),
        })
      );
      const overpayRes = await request(app)
        .post('/api/v1/admin/orders/12/payments')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: 2500000, payment_type: 'pelunasan' });
      expect(overpayRes.status).toBe(422);
      expect(overpayRes.body.reason).toBe('OVERPAYMENT');
      expect(overpayRes.body.remaining).toBe(2000000);
    });

    it('returns 404 when order is missing and 400 on invalid amount or future paid_at', async () => {
      const adminToken = signToken(1, 'admin');

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      mockWithTransaction.mockImplementationOnce(async (fn) =>
        fn({ query: vi.fn().mockResolvedValueOnce({ rows: [] }) })
      );
      const missingRes = await request(app)
        .post('/api/v1/admin/orders/999/payments')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: 100000, payment_type: 'dp' });
      expect(missingRes.status).toBe(404);

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      const futureDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const invalidRes = await request(app)
        .post('/api/v1/admin/orders/12/payments')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: -50, payment_type: 'dp', paid_at: futureDate });
      expect(invalidRes.status).toBe(400);
      expect(invalidRes.body.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /admin/orders/:id/payments, DELETE /admin/payments/:id, GET /admin/payments', () => {
    it('lists payments and remaining summary for an order', async () => {
      const adminToken = signToken(1, 'admin');
      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ id: 12, final_total: 10000000, paid_amount: 4000000 }] })
        .mockResolvedValueOnce({ rows: [{ id: 101, amount: 4000000, payment_type: 'dp' }] });

      const res = await request(app)
        .get('/api/v1/admin/orders/12/payments')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.payments).toHaveLength(1);
      expect(res.body.data.summary).toEqual({
        final_total: 10000000,
        paid_amount: 4000000,
        remaining: 6000000,
      });
    });

    it('deletes payment and recalculates order totals, and blocks delete on completed order', async () => {
      const adminToken = signToken(1, 'admin');

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      mockWithTransaction.mockImplementationOnce(async (fn) =>
        fn({
          query: vi
            .fn()
            .mockResolvedValueOnce({ rows: [{ id: 101, order_id: 12, amount: 4000000 }] })
            .mockResolvedValueOnce({
              rows: [
                {
                  id: 12,
                  order_code: 'MP-261210-K7QX',
                  final_total: 10000000,
                  paid_amount: 4000000,
                  order_status: 'menunggu_dp',
                },
              ],
            })
            .mockResolvedValueOnce({ rows: [] })
            .mockResolvedValueOnce({ rows: [{ total_paid: 0 }] })
            .mockResolvedValueOnce({
              rows: [
                {
                  id: 12,
                  order_code: 'MP-261210-K7QX',
                  final_total: 10000000,
                  paid_amount: 0,
                  payment_status: 'unpaid',
                  order_status: 'menunggu_dp',
                },
              ],
            }),
        })
      );

      const delRes = await request(app)
        .delete('/api/v1/admin/payments/101')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(delRes.status).toBe(200);
      expect(delRes.body.data.order.paid_amount).toBe(0);
      expect(delRes.body.data.order.payment_status).toBe('unpaid');

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      mockWithTransaction.mockImplementationOnce(async (fn) =>
        fn({
          query: vi
            .fn()
            .mockResolvedValueOnce({ rows: [{ id: 102, order_id: 12, amount: 4000000 }] })
            .mockResolvedValueOnce({
              rows: [{ id: 12, order_status: 'selesai' }],
            }),
        })
      );
      const lockedRes = await request(app)
        .delete('/api/v1/admin/payments/102')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(lockedRes.status).toBe(422);
      expect(lockedRes.body.reason).toBe('ORDER_LOCKED');
    });

    it('lists paginated payments with order_code and customer_name', async () => {
      const adminToken = signToken(1, 'admin');
      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ total: 1 }] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 101,
              order_id: 12,
              order_code: 'MP-261210-K7QX',
              customer_name: 'Budi Santoso',
              amount: 5000000,
              payment_type: 'dp',
            },
          ],
        });

      const res = await request(app)
        .get('/api/v1/admin/payments?from=2026-12-01&to=2026-12-31&payment_type=dp')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data[0].order_code).toBe('MP-261210-K7QX');
      expect(res.body.data[0].customer_name).toBe('Budi Santoso');
      expect(res.body.meta.total).toBe(1);
    });
  });
});
