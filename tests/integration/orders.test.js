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

const customerRow = {
  id: 5,
  name: 'Budi Santoso',
  institution_name: 'SMAN 1 Semarang',
  email: 'budi@example.test',
  phone_wa: '081234567890',
  address: 'Jl. Pandanaran No. 1',
  avatar_url: null,
  role: 'customer',
  is_active: true,
};

const validOrderBody = {
  recipient_name: 'Budi Santoso',
  recipient_phone: '081234567890',
  shipping_address: 'Jl. Pandanaran No. 1, Semarang',
  shipping_province: 'Jawa Tengah',
  payment_scheme: 'dp_50',
  items: [
    {
      product_id: 1,
      quantity: 10,
      customer_notes: 'Warna hitam',
    },
  ],
};

describe('WhatsApp Preview & Customer Orders API', () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockWithTransaction.mockReset();
  });

  describe('POST /api/v1/whatsapp/preview', () => {
    it('computes estimate and wa_url without saving to DB', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [
          {
            id: 1,
            name: 'Snare Drum 14"',
            base_price: 1200000,
            default_material: 'Stainless steel',
            default_size_info: '14 inch',
            is_available: true,
            category_name: 'Alat Musik',
          },
        ],
      });

      const res = await request(app).post('/api/v1/whatsapp/preview').send(validOrderBody);

      expect(res.status).toBe(200);
      expect(res.body.data.estimated_total).toBe(12000000);
      expect(res.body.data.estimated_dp_amount).toBe(6000000);
      expect(res.body.data.message).toContain('(dibuat setelah pesanan disimpan)');
      expect(res.body.data.wa_url).toContain('https://wa.me/6281234567890?text=');
      expect(mockWithTransaction).not.toHaveBeenCalled();
    });

    it('returns 422 PRODUCT_UNAVAILABLE when product is missing or unavailable', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ id: 1, is_available: false }],
      });

      const res = await request(app).post('/api/v1/whatsapp/preview').send(validOrderBody);
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('BUSINESS_RULE_VIOLATION');
      expect(res.body.reason).toBe('PRODUCT_UNAVAILABLE');
    });
  });

  describe('POST /api/v1/orders', () => {
    it('creates order with defaults, dp_50 estimate, shipping_province, and wa_message_template', async () => {
      const token = signToken(5, 'customer');
      const clientQuery = vi
        .fn()
        .mockResolvedValueOnce({
          rows: [
            {
              id: 12,
              order_code: 'MP-261210-K7QX',
              customer_id: 5,
              recipient_name: 'Budi Santoso',
              recipient_phone: '081234567890',
              shipping_address: 'Jl. Pandanaran No. 1, Semarang',
              shipping_province: 'Jawa Tengah',
              payment_scheme: 'dp_50',
              estimated_total: 12000000,
              estimated_dp_amount: 6000000,
              final_total: null,
              paid_amount: 0,
              payment_status: 'unpaid',
              order_status: 'menunggu_dp',
              wa_redirected_at: null,
              repeated_from_order_id: null,
              created_at: '2026-12-10T05:00:00.000Z',
            },
          ],
        })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 31,
              order_id: 12,
              product_id: 1,
              product_name_snapshot: 'Snare Drum 14"',
              category_name_snapshot: 'Alat Musik',
              quantity: 10,
              material_spec: 'Stainless steel',
              size_spec: '14 inch',
              customer_notes: 'Warna hitam',
              unit_price_snapshot: 1200000,
              subtotal_snapshot: 12000000,
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] });

      mockQuery
        .mockResolvedValueOnce({ rows: [customerRow] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 1,
              name: 'Snare Drum 14"',
              base_price: 1200000,
              default_material: 'Stainless steel',
              default_size_info: '14 inch',
              is_available: true,
              category_name: 'Alat Musik',
            },
          ],
        });
      mockWithTransaction.mockImplementationOnce(async (fn) => fn({ query: clientQuery }));

      const res = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${token}`)
        .send(validOrderBody);

      expect(res.status).toBe(201);
      expect(res.body.data.order.estimated_total).toBe(12000000);
      expect(res.body.data.order.estimated_dp_amount).toBe(6000000);
      expect(res.body.data.order.items[0].material_spec).toBe('Stainless steel');
      expect(res.body.data.wa_message).toContain('SMAN 1 Semarang');
      expect(res.body.data.wa_url).toContain('https://wa.me/6281234567890?text=');
      expect(clientQuery.mock.calls[0][1][6]).toBe('Jawa Tengah');
      expect(clientQuery.mock.calls[0][1][10]).toContain('Snare Drum 14"');
    });

    it('sets estimated_dp_amount to 0 when payment_scheme is full_payment', async () => {
      const token = signToken(5, 'customer');
      const clientQuery = vi
        .fn()
        .mockResolvedValueOnce({
          rows: [
            {
              id: 13,
              order_code: 'MP-261210-A1B2',
              payment_scheme: 'full_payment',
              estimated_total: 12000000,
              estimated_dp_amount: 0,
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [{ id: 32 }] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] });

      mockQuery
        .mockResolvedValueOnce({ rows: [customerRow] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 1,
              name: 'Snare Drum 14"',
              base_price: 1200000,
              default_material: 'Stainless steel',
              default_size_info: '14 inch',
              is_available: true,
              category_name: 'Alat Musik',
            },
          ],
        });
      mockWithTransaction.mockImplementationOnce(async (fn) => fn({ query: clientQuery }));

      const res = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${token}`)
        .send({ ...validOrderBody, payment_scheme: 'full_payment' });

      expect(res.status).toBe(201);
      expect(res.body.data.order.estimated_dp_amount).toBe(0);
    });

    it('propagates transaction error when inserting 2nd item fails', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const token = signToken(5, 'customer');
      const clientQuery = vi
        .fn()
        .mockResolvedValueOnce({ rows: [{ id: 14 }] })
        .mockResolvedValueOnce({ rows: [{ id: 33 }] })
        .mockRejectedValueOnce(new Error('Simulated item 2 failure'));

      mockQuery
        .mockResolvedValueOnce({ rows: [customerRow] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 1,
              name: 'Snare Drum',
              base_price: 1000000,
              is_available: true,
              category_name: 'Alat Musik',
            },
            {
              id: 2,
              name: 'Bass Drum',
              base_price: 2000000,
              is_available: true,
              category_name: 'Alat Musik',
            },
          ],
        });
      mockWithTransaction.mockImplementationOnce(async (fn) => fn({ query: clientQuery }));

      const res = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ...validOrderBody,
          items: [
            { product_id: 1, quantity: 1 },
            { product_id: 2, quantity: 1 },
          ],
        });

      expect(res.status).toBe(500);
      expect(res.body.code).toBe('INTERNAL_ERROR');
      consoleSpy.mockRestore();
    });

    it('validates items and enforces guest 401 and admin 403 access control', async () => {
      const guestRes = await request(app).post('/api/v1/orders').send(validOrderBody);
      expect(guestRes.status).toBe(401);

      const adminToken = signToken(1, 'admin');
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, role: 'admin', is_active: true }] });
      const adminRes = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(validOrderBody);
      expect(adminRes.status).toBe(403);

      const customerToken = signToken(5, 'customer');
      mockQuery.mockResolvedValue({ rows: [customerRow] });
      const badItemsRes = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ ...validOrderBody, items: [] });
      expect(badItemsRes.status).toBe(400);
      expect(badItemsRes.body.code).toBe('VALIDATION_ERROR');

      const tooManyItems = Array.from({ length: 21 }, (_, idx) => ({
        product_id: idx + 1,
        quantity: 1,
      }));
      const overLimitRes = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ ...validOrderBody, items: tooManyItems });
      expect(overLimitRes.status).toBe(400);
    });
  });

  describe('Customer order history, summary, detail, wa-redirect, and repeat', () => {
    it('GET /api/v1/orders returns customer orders with items_count, items summary, and meta', async () => {
      const token = signToken(5, 'customer');
      mockQuery
        .mockResolvedValueOnce({ rows: [customerRow] })
        .mockResolvedValueOnce({ rows: [{ total: 1 }] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 12,
              order_code: 'MP-261210-K7QX',
              items_count: 2,
              items: [{ id: 31, product_name_snapshot: 'Snare Drum 14"', quantity: 10 }],
            },
          ],
        });

      const res = await request(app)
        .get('/api/v1/orders')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data[0].items_count).toBe(2);
      expect(res.body.data[0].items).toHaveLength(1);
      expect(res.body.meta.total).toBe(1);
    });

    it('GET /api/v1/orders/summary returns aggregate customer stats', async () => {
      const token = signToken(5, 'customer');
      mockQuery.mockResolvedValueOnce({ rows: [customerRow] }).mockResolvedValueOnce({
        rows: [
          {
            total_orders: 5,
            active_orders: 2,
            completed_orders: 2,
            cancelled_orders: 1,
            menunggu_dp_count: 1,
            dalam_produksi_count: 1,
            siap_kirim_count: 0,
            total_spent: 15000000,
            total_paid: 10000000,
            unpaid_balance: 5000000,
          },
        ],
      });

      const res = await request(app)
        .get('/api/v1/orders/summary')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({
        total_orders: 5,
        active_orders: 2,
        completed_orders: 2,
        cancelled_orders: 1,
        orders_by_status: {
          menunggu_dp: 1,
          dalam_produksi: 1,
          siap_kirim: 0,
          selesai: 2,
          dibatalkan: 1,
        },
        total_spent: 15000000,
        total_paid: 10000000,
        unpaid_balance: 5000000,
      });
    });

    it('GET /api/v1/orders/:id returns own order detail with status_logs and 404 for another customer order', async () => {
      const token = signToken(5, 'customer');
      mockQuery
        .mockResolvedValueOnce({ rows: [customerRow] })
        .mockResolvedValueOnce({ rows: [{ id: 12, customer_id: 5 }] })
        .mockResolvedValueOnce({ rows: [{ id: 31, product_name_snapshot: 'Snare' }] })
        .mockResolvedValueOnce({ rows: [{ id: 7, amount: 500000 }] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 1,
              from_status: null,
              to_status: 'menunggu_dp',
              note: 'Pesanan dibuat oleh pelanggan',
              created_at: '2026-12-10T05:00:00.000Z',
            },
          ],
        });

      const okRes = await request(app)
        .get('/api/v1/orders/12')
        .set('Authorization', `Bearer ${token}`);
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.items).toHaveLength(1);
      expect(okRes.body.data.payments).toHaveLength(1);
      expect(okRes.body.data.status_logs).toHaveLength(1);

      mockQuery
        .mockResolvedValueOnce({ rows: [customerRow] })
        .mockResolvedValueOnce({ rows: [] });
      const otherRes = await request(app)
        .get('/api/v1/orders/999')
        .set('Authorization', `Bearer ${token}`);
      expect(otherRes.status).toBe(404);
    });

    it('POST /api/v1/orders/:id/wa-redirect updates timestamp idempotently and returns 404 if not owner', async () => {
      const token = signToken(5, 'customer');
      mockQuery
        .mockResolvedValueOnce({ rows: [customerRow] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 12,
              wa_message_template: 'Halo Marching Pose',
              wa_redirected_at: '2026-12-10T05:10:00.000Z',
            },
          ],
        });

      const okRes = await request(app)
        .post('/api/v1/orders/12/wa-redirect')
        .set('Authorization', `Bearer ${token}`);
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.wa_redirected_at).toBe('2026-12-10T05:10:00.000Z');
      expect(okRes.body.data.wa_url).toContain('Halo%20Marching%20Pose');

      mockQuery
        .mockResolvedValueOnce({ rows: [customerRow] })
        .mockResolvedValueOnce({ rows: [] });
      const missingRes = await request(app)
        .post('/api/v1/orders/888/wa-redirect')
        .set('Authorization', `Bearer ${token}`);
      expect(missingRes.status).toBe(404);
    });

    it('POST /api/v1/orders/:id/repeat copies items into a new order with final_total=null', async () => {
      const token = signToken(5, 'customer');
      const clientQuery = vi
        .fn()
        .mockResolvedValueOnce({
          rows: [
            {
              id: 20,
              order_code: 'MP-261210-RPT1',
              repeated_from_order_id: 12,
              final_total: null,
              order_status: 'menunggu_dp',
              estimated_total: 5000000,
              estimated_dp_amount: 2500000,
            },
          ],
        })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 40,
              order_id: 20,
              product_id: 1,
              product_name_snapshot: 'Snare Drum 14"',
              quantity: 5,
              unit_price_snapshot: 1000000,
              subtotal_snapshot: 5000000,
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] });

      mockQuery
        .mockResolvedValueOnce({ rows: [customerRow] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 12,
              customer_id: 5,
              recipient_name: 'Budi',
              recipient_phone: '081234567890',
              shipping_address: 'Jl. Merdeka 10, Semarang',
              shipping_province: 'Jawa Tengah',
              payment_scheme: 'dp_50',
            },
          ],
        })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 31,
              product_id: 1,
              product_name_snapshot: 'Snare Drum 14"',
              category_name_snapshot: 'Alat Musik',
              quantity: 5,
              material_spec: 'Stainless',
              size_spec: '14 inch',
              customer_notes: 'Sama seperti kemarin',
              unit_price_snapshot: 1000000,
            },
          ],
        });
      mockWithTransaction.mockImplementationOnce(async (fn) => fn({ query: clientQuery }));

      const res = await request(app)
        .post('/api/v1/orders/12/repeat')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(201);
      expect(res.body.data.order.repeated_from_order_id).toBe(12);
      expect(res.body.data.order.final_total).toBeNull();
      expect(res.body.data.order.order_status).toBe('menunggu_dp');

      mockQuery
        .mockResolvedValueOnce({ rows: [customerRow] })
        .mockResolvedValueOnce({ rows: [] });
      const otherRes = await request(app)
        .post('/api/v1/orders/999/repeat')
        .set('Authorization', `Bearer ${token}`);
      expect(otherRes.status).toBe(404);
    });
  });
});
