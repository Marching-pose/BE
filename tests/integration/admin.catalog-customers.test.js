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

describe('Admin Customers & Catalog API', () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  describe('Role enforcement', () => {
    it('rejects guest (401) and customer (403) on /admin/customers, /admin/categories, /admin/products', async () => {
      const customerToken = signToken(5, 'customer');

      expect((await request(app).get('/api/v1/admin/customers')).status).toBe(401);
      expect((await request(app).post('/api/v1/admin/categories').send({ name: 'Test' })).status).toBe(
        401
      );
      expect(
        (await request(app).post('/api/v1/admin/products').send({ category_id: 1, name: 'Test' }))
          .status
      ).toBe(401);

      mockQuery.mockResolvedValue({ rows: [customerUser] });
      expect(
        (
          await request(app)
            .get('/api/v1/admin/customers')
            .set('Authorization', `Bearer ${customerToken}`)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post('/api/v1/admin/categories')
            .set('Authorization', `Bearer ${customerToken}`)
            .send({ name: 'Test' })
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post('/api/v1/admin/products')
            .set('Authorization', `Bearer ${customerToken}`)
            .send({ category_id: 1, name: 'Test' })
        ).status
      ).toBe(403);
    });
  });

  describe('/api/v1/admin/customers', () => {
    it('lists customers with literal search escaping and is_active filter', async () => {
      const adminToken = signToken(1, 'admin');
      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ total: 1 }] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 5,
              name: 'Budi',
              institution_name: 'SMAN 1',
              email: 'budi@example.test',
              phone_wa: '081234567891',
              address: null,
              is_active: true,
              created_at: '2026-12-01T00:00:00.000Z',
              orders_count: 3,
              total_spent: 15000000,
            },
          ],
        });

      const res = await request(app)
        .get('/api/v1/admin/customers')
        .query({ q: "100%';--", is_active: 'true' })
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0]).not.toHaveProperty('password_hash');
      expect(mockQuery.mock.calls[1][1]).toEqual([true, "%100\\%';--%"]);
    });

    it('creates customer without password returning temporary_password once, and rejects duplicate email', async () => {
      const adminToken = signToken(1, 'admin');
      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 20,
              name: 'Rina',
              institution_name: 'SMPN 2',
              email: 'rina@example.test',
              phone_wa: '081298765432',
              address: 'Solo',
              avatar_url: null,
              role: 'customer',
              is_active: true,
              created_at: '2026-12-10T00:00:00.000Z',
            },
          ],
        });

      const createRes = await request(app)
        .post('/api/v1/admin/customers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Rina',
          email: 'rina@example.test',
          phone_wa: '081298765432',
          institution_name: 'SMPN 2',
          address: 'Solo',
        });

      expect(createRes.status).toBe(201);
      expect(createRes.body.data.customer.role).toBe('customer');
      expect(createRes.body.data.customer).not.toHaveProperty('password_hash');
      expect(createRes.body.data.temporary_password).toMatch(/^(?=.*[A-Za-z])(?=.*\d).{8,}$/);

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ id: 20 }] });

      const dupRes = await request(app)
        .post('/api/v1/admin/customers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Rina',
          email: 'rina@example.test',
          phone_wa: '081298765432',
        });
      expect(dupRes.status).toBe(409);
    });

    it('creates customer with explicit password without temporary_password', async () => {
      const adminToken = signToken(1, 'admin');
      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({
          rows: [{ id: 21, name: 'Andi', email: 'andi@example.test', role: 'customer' }],
        });

      const res = await request(app)
        .post('/api/v1/admin/customers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Andi',
          email: 'andi@example.test',
          phone_wa: '081211112222',
          password: 'Password123',
        });

      expect(res.status).toBe(201);
      expect(res.body.data.temporary_password).toBeUndefined();
    });

    it('gets customer detail and updates/deactivates customer', async () => {
      const adminToken = signToken(1, 'admin');
      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({
          rows: [{ id: 5, name: 'Budi', orders_count: 2, total_spent: 10000000, last_order_at: null }],
        });

      const detailRes = await request(app)
        .get('/api/v1/admin/customers/5')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.orders_count).toBe(2);

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [] });
      const missingRes = await request(app)
        .get('/api/v1/admin/customers/999')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(missingRes.status).toBe(404);

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ id: 5 }] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({
          rows: [{ id: 5, name: 'Budi Baru', email: 'baru@example.test', is_active: false }],
        });

      const patchRes = await request(app)
        .patch('/api/v1/admin/customers/5')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Budi Baru', email: 'baru@example.test', is_active: false });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.is_active).toBe(false);
    });
  });

  describe('/api/v1/admin/categories', () => {
    it('creates category with auto-slug, updates, and blocks delete when category has products', async () => {
      const adminToken = signToken(1, 'admin');

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({
          rows: [{ id: 3, name: 'Kostum Mayoret', slug: 'kostum-mayoret', description: null }],
        });
      const createRes = await request(app)
        .post('/api/v1/admin/categories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Kostum Mayoret' });
      expect(createRes.status).toBe(201);
      expect(createRes.body.data.slug).toBe('kostum-mayoret');

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ id: 3 }] });
      const dupRes = await request(app)
        .post('/api/v1/admin/categories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Kostum Mayoret' });
      expect(dupRes.status).toBe(409);

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ id: 3, name: 'Kostum Mayoret', slug: 'kostum-mayoret' }] })
        .mockResolvedValueOnce({
          rows: [{ id: 3, name: 'Seragam Mayoret', slug: 'kostum-mayoret', description: null }],
        });
      const updateRes = await request(app)
        .put('/api/v1/admin/categories/3')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Seragam Mayoret' });
      expect(updateRes.status).toBe(200);

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ id: 3 }] })
        .mockResolvedValueOnce({ rows: [{ id: 99 }] });
      const conflictDel = await request(app)
        .delete('/api/v1/admin/categories/3')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(conflictDel.status).toBe(409);

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ id: 3 }] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] });
      const okDel = await request(app)
        .delete('/api/v1/admin/categories/3')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(okDel.status).toBe(200);
    });
  });

  describe('/api/v1/admin/products', () => {
    it('creates, updates, and blocks delete when product is referenced by order_items', async () => {
      const adminToken = signToken(1, 'admin');

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ id: 1 }] })
        .mockResolvedValueOnce({ rows: [{ id: 15 }] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 15,
              name: 'Tenor Drum',
              description: null,
              base_price: 1800000,
              default_material: 'Kayu',
              default_size_info: '12 inch',
              image_url: null,
              is_available: true,
              category_id: 1,
              category_name: 'Alat Musik',
              category_slug: 'alat-musik',
            },
          ],
        });
      const createRes = await request(app)
        .post('/api/v1/admin/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          category_id: 1,
          name: 'Tenor Drum',
          base_price: 1800000,
          default_material: 'Kayu',
          default_size_info: '12 inch',
        });
      expect(createRes.status).toBe(201);
      expect(createRes.body.data.category.name).toBe('Alat Musik');

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      const badPriceRes = await request(app)
        .post('/api/v1/admin/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ category_id: 1, name: 'Tenor Drum', base_price: -100 });
      expect(badPriceRes.status).toBe(400);

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ id: 15 }] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 15,
              name: 'Tenor Drum',
              description: null,
              base_price: 1900000,
              default_material: 'Kayu',
              default_size_info: '12 inch',
              image_url: null,
              is_available: false,
              category_id: 1,
              category_name: 'Alat Musik',
              category_slug: 'alat-musik',
            },
          ],
        });
      const updateRes = await request(app)
        .put('/api/v1/admin/products/15')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ base_price: 1900000, is_available: false });
      expect(updateRes.status).toBe(200);
      expect(updateRes.body.data.is_available).toBe(false);

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ id: 15 }] })
        .mockResolvedValueOnce({ rows: [{ id: 301 }] });
      const conflictDel = await request(app)
        .delete('/api/v1/admin/products/15')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(conflictDel.status).toBe(409);

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ id: 15 }] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] });
      const okDel = await request(app)
        .delete('/api/v1/admin/products/15')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(okDel.status).toBe(200);
    });
  });
});
