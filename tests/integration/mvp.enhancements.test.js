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

const PNG_1X1_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

const customerUser = {
  id: 5,
  name: 'Budi Santoso',
  institution_name: 'SMAN 1 Semarang',
  email: 'budi@example.test',
  phone_wa: '081234567890',
  address: 'Jl. Pandanaran No. 1',
  province: 'Jawa Tengah',
  avatar_url: null,
  role: 'customer',
  is_active: true,
};

const adminUser = {
  id: 1,
  name: 'Owner',
  email: 'owner@example.test',
  phone_wa: '081234567890',
  province: 'D.I. Yogyakarta',
  role: 'admin',
  is_active: true,
};

describe('FE MVP Gap Enhancements', () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  describe('Profile Avatar Upload & Province (Items 1 & 10)', () => {
    it('uploads PNG avatar via multipart/form-data and updates user avatar_url', async () => {
      const token = signToken(5, 'customer');
      mockQuery
        .mockResolvedValueOnce({ rows: [customerUser] })
        .mockResolvedValueOnce({
          rows: [
            {
              ...customerUser,
              avatar_url: `data:image/png;base64,${PNG_1X1_BUFFER.toString('base64')}`,
            },
          ],
        });

      const res = await request(app)
        .post('/api/v1/auth/me/avatar')
        .set('Authorization', `Bearer ${token}`)
        .attach('avatar', PNG_1X1_BUFFER, { filename: 'avatar.png', contentType: 'image/png' });

      expect(res.status).toBe(200);
      expect(res.body.data.user.avatar_url).toMatch(/^data:image\/png;base64,/);
    });

    it('uploads avatar via JSON image_base64 and rejects invalid image bytes', async () => {
      const token = signToken(5, 'customer');
      mockQuery
        .mockResolvedValueOnce({ rows: [customerUser] })
        .mockResolvedValueOnce({
          rows: [
            {
              ...customerUser,
              avatar_url: `data:image/png;base64,${PNG_1X1_BUFFER.toString('base64')}`,
            },
          ],
        });

      const okRes = await request(app)
        .post('/api/v1/auth/me/avatar')
        .set('Authorization', `Bearer ${token}`)
        .send({
          image_base64: `data:image/png;base64,${PNG_1X1_BUFFER.toString('base64')}`,
        });

      expect(okRes.status).toBe(200);
      expect(okRes.body.data.user.avatar_url).toMatch(/^data:image\/png;base64,/);

      mockQuery.mockResolvedValueOnce({ rows: [customerUser] });
      const badRes = await request(app)
        .post('/api/v1/auth/me/avatar')
        .set('Authorization', `Bearer ${token}`)
        .send({
          image_base64: Buffer.from('not-an-image').toString('base64'),
        });
      expect(badRes.status).toBe(400);
      expect(badRes.body.code).toBe('VALIDATION_ERROR');
    });

    it('updates province on PATCH /api/v1/auth/me', async () => {
      const token = signToken(5, 'customer');
      mockQuery
        .mockResolvedValueOnce({ rows: [customerUser] })
        .mockResolvedValueOnce({
          rows: [{ ...customerUser, province: 'D.I. Yogyakarta' }],
        });

      const res = await request(app)
        .patch('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ province: 'D.I. Yogyakarta' });

      expect(res.status).toBe(200);
      expect(res.body.data.user.province).toBe('D.I. Yogyakarta');
    });
  });

  describe('Admin Product Image Upload (Item 3)', () => {
    it('uploads product image via multipart/form-data and returns updated product', async () => {
      const adminToken = signToken(1, 'admin');
      const dataUri = `data:image/png;base64,${PNG_1X1_BUFFER.toString('base64')}`;

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ id: 1 }] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 1,
              name: 'Snare Drum 14"',
              description: null,
              base_price: 1500000,
              default_material: 'Stainless steel',
              default_size_info: '14 inch',
              image_url: dataUri,
              is_available: true,
              category_id: 1,
              category_name: 'Alat Musik',
              category_slug: 'alat-musik',
            },
          ],
        });

      const res = await request(app)
        .post('/api/v1/admin/products/1/image')
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('image', PNG_1X1_BUFFER, { filename: 'snare.png', contentType: 'image/png' });

      expect(res.status).toBe(200);
      expect(res.body.data.image_url).toBe(dataUri);
    });
  });

  describe('Admin Testimonials CRUD (Item 4)', () => {
    it('lists, creates, updates, and deletes testimonials', async () => {
      const adminToken = signToken(1, 'admin');

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ total: 1 }] })
        .mockResolvedValueOnce({
          rows: [{ id: 1, author_name: 'Ibu Sri', rating: 5, is_published: true }],
        });
      const listRes = await request(app)
        .get('/api/v1/admin/testimonials')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data).toHaveLength(1);

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 2,
              author_name: 'Bpk. Fauzi',
              author_role: 'Pelatih',
              institution_name: 'SDN 1',
              rating: 5,
              content: 'Alat drumband ringan dan suaranya mantap!',
              image_url: '/testimonials/testi.jpg',
              event_date: 'Januari 2025',
              is_published: true,
            },
          ],
        });
      const createRes = await request(app)
        .post('/api/v1/admin/testimonials')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          author_name: 'Bpk. Fauzi',
          author_role: 'Pelatih',
          institution_name: 'SDN 1',
          rating: 5,
          content: 'Alat drumband ringan dan suaranya mantap!',
          image_url: '/testimonials/testi.jpg',
          event_date: 'Januari 2025',
        });
      expect(createRes.status).toBe(201);
      expect(createRes.body.data.author_role).toBe('Pelatih');

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ id: 2 }] })
        .mockResolvedValueOnce({ rows: [{ id: 2, is_published: false }] });
      const patchRes = await request(app)
        .patch('/api/v1/admin/testimonials/2')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ is_published: false });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.is_published).toBe(false);

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ id: 2 }] });
      const delRes = await request(app)
        .delete('/api/v1/admin/testimonials/2')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(delRes.status).toBe(200);
    });
  });

  describe('Admin Notifications (Item 5)', () => {
    it('lists notifications with unread_count and marks single/all notifications read', async () => {
      const adminToken = signToken(1, 'admin');

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ total: 2 }] })
        .mockResolvedValueOnce({ rows: [{ unread_count: 1 }] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 10,
              order_id: 12,
              type: 'new_order',
              title: 'Pesanan Baru MP-261210-K7QX',
              message: 'Pesanan masuk menunggu DP',
              is_read: false,
            },
          ],
        });

      const listRes = await request(app)
        .get('/api/v1/admin/notifications')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.meta.unread_count).toBe(1);
      expect(listRes.body.data[0].is_read).toBe(false);

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({
          rows: [{ id: 10, is_read: true, read_at: '2026-12-13T10:00:00.000Z' }],
        });
      const readOneRes = await request(app)
        .patch('/api/v1/admin/notifications/10/read')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(readOneRes.status).toBe(200);
      expect(readOneRes.body.data.is_read).toBe(true);

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ id: 11 }, { id: 12 }] });
      const readAllRes = await request(app)
        .patch('/api/v1/admin/notifications/read-all')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(readAllRes.status).toBe(200);
      expect(readAllRes.body.data.updated_count).toBe(2);
    });
  });
});
