import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const mockQuery = vi.fn();
const mockFetch = vi.fn();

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
  const originalSupabaseUrl = env.SUPABASE_URL;
  const originalStorageKey = env.supabaseStorageKey;
  const originalBucket = env.SUPABASE_STORAGE_BUCKET;

  beforeEach(() => {
    mockQuery.mockReset();
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
    env.SUPABASE_URL = 'https://demo.supabase.co';
    env.supabaseStorageKey = 'sb_secret_test_key';
    env.SUPABASE_STORAGE_BUCKET = 'marching-pose-media';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    env.SUPABASE_URL = originalSupabaseUrl;
    env.supabaseStorageKey = originalStorageKey;
    env.SUPABASE_STORAGE_BUCKET = originalBucket;
  });

  describe('Profile Avatar Upload to Supabase Storage & Province (Items 1 & 10)', () => {
    it('uploads PNG avatar via multipart/form-data to Supabase Storage and updates user avatar_url', async () => {
      const token = signToken(5, 'customer');
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
      });

      mockQuery
        .mockResolvedValueOnce({ rows: [customerUser] })
        .mockImplementationOnce(async (_sql, params) => ({
          rows: [{ ...customerUser, avatar_url: params[0] }],
        }));

      const res = await request(app)
        .post('/api/v1/auth/me/avatar')
        .set('Authorization', `Bearer ${token}`)
        .attach('avatar', PNG_1X1_BUFFER, { filename: 'avatar.png', contentType: 'image/png' });

      expect(res.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [uploadUrl, fetchOpts] = mockFetch.mock.calls[0];
      expect(uploadUrl).toMatch(
        /^https:\/\/demo\.supabase\.co\/storage\/v1\/object\/marching-pose-media\/avatars\/user-5-.*\.png$/
      );
      expect(fetchOpts.headers.apikey).toBe('sb_secret_test_key');
      expect(fetchOpts.headers.Authorization).toBeUndefined();
      expect(res.body.data.user.avatar_url).toMatch(
        /^https:\/\/demo\.supabase\.co\/storage\/v1\/object\/public\/marching-pose-media\/avatars\/user-5-.*\.png$/
      );
    });

    it('auto-creates public Supabase bucket on 404 Bucket not found and retries upload', async () => {
      const token = signToken(5, 'customer');
      mockFetch
        .mockResolvedValueOnce({
          ok: false,
          status: 404,
          text: async () => '{"error":"Bucket not found"}',
        })
        .mockResolvedValueOnce({ ok: true, status: 200 })
        .mockResolvedValueOnce({ ok: true, status: 200 });

      mockQuery
        .mockResolvedValueOnce({ rows: [customerUser] })
        .mockImplementationOnce(async (_sql, params) => ({
          rows: [{ ...customerUser, avatar_url: params[0] }],
        }));

      const res = await request(app)
        .post('/api/v1/auth/me/avatar')
        .set('Authorization', `Bearer ${token}`)
        .attach('avatar', PNG_1X1_BUFFER, { filename: 'avatar.png', contentType: 'image/png' });

      expect(res.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledTimes(3);
      expect(mockFetch.mock.calls[1][0]).toBe('https://demo.supabase.co/storage/v1/bucket');
      expect(res.body.data.user.avatar_url).toContain('/storage/v1/object/public/marching-pose-media/');
    });

    it('returns 503 when Supabase Storage is not configured and 400 on JSON or non-image file', async () => {
      const token = signToken(5, 'customer');

      mockQuery.mockResolvedValueOnce({ rows: [customerUser] });
      const jsonRes = await request(app)
        .post('/api/v1/auth/me/avatar')
        .set('Authorization', `Bearer ${token}`)
        .send({ avatar_url: 'https://example.test/a.png' });
      expect(jsonRes.status).toBe(400);
      expect(jsonRes.body.code).toBe('VALIDATION_ERROR');

      mockQuery.mockResolvedValueOnce({ rows: [customerUser] });
      const badFileRes = await request(app)
        .post('/api/v1/auth/me/avatar')
        .set('Authorization', `Bearer ${token}`)
        .attach('avatar', Buffer.from('not-an-image-bytes'), {
          filename: 'fake.png',
          contentType: 'image/png',
        });
      expect(badFileRes.status).toBe(400);
      expect(badFileRes.body.code).toBe('VALIDATION_ERROR');

      env.SUPABASE_URL = '';
      env.supabaseStorageKey = '';
      mockQuery.mockResolvedValueOnce({ rows: [customerUser] });
      const unconfiguredRes = await request(app)
        .post('/api/v1/auth/me/avatar')
        .set('Authorization', `Bearer ${token}`)
        .attach('avatar', PNG_1X1_BUFFER, { filename: 'avatar.png', contentType: 'image/png' });
      expect(unconfiguredRes.status).toBe(503);
      expect(unconfiguredRes.body.code).toBe('SERVICE_UNAVAILABLE');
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

  describe('Admin Product & Testimonial Image Upload (Items 3 & 4)', () => {
    it('uploads product image using legacy JWT service_role key with Bearer and apikey headers', async () => {
      const adminToken = signToken(1, 'admin');
      env.supabaseStorageKey = 'eyJhbGciOiJIUzI1NiJ9.legacy.jwt';
      mockFetch.mockResolvedValueOnce({ ok: true, status: 200 });

      let savedUrl = '';
      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ id: 1 }] })
        .mockImplementationOnce(async (_sql, params) => {
          savedUrl = params[0];
          return { rows: [] };
        })
        .mockImplementationOnce(async () => ({
          rows: [
            {
              id: 1,
              name: 'Snare Drum 14"',
              description: null,
              base_price: 1500000,
              default_material: 'Stainless steel',
              default_size_info: '14 inch',
              image_url: savedUrl,
              is_available: true,
              category_id: 1,
              category_name: 'Alat Musik',
              category_slug: 'alat-musik',
            },
          ],
        }));

      const res = await request(app)
        .post('/api/v1/admin/products/1/image')
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('image', PNG_1X1_BUFFER, { filename: 'snare.png', contentType: 'image/png' });

      expect(res.status).toBe(200);
      expect(mockFetch.mock.calls[0][1].headers.apikey).toBe('eyJhbGciOiJIUzI1NiJ9.legacy.jwt');
      expect(mockFetch.mock.calls[0][1].headers.Authorization).toBe(
        'Bearer eyJhbGciOiJIUzI1NiJ9.legacy.jwt'
      );
      expect(res.body.data.image_url).toMatch(
        /^https:\/\/demo\.supabase\.co\/storage\/v1\/object\/public\/marching-pose-media\/products\/product-1-.*\.png$/
      );
    });

    it('uploads testimonial image to Supabase Storage and returns updated testimonial', async () => {
      const adminToken = signToken(1, 'admin');
      mockFetch.mockResolvedValueOnce({ ok: true, status: 200 });

      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ id: 3 }] })
        .mockImplementationOnce(async (_sql, params) => ({
          rows: [{ id: 3, author_name: 'Ibu Sri', image_url: params[0] }],
        }));

      const res = await request(app)
        .post('/api/v1/admin/testimonials/3/image')
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('image', PNG_1X1_BUFFER, { filename: 'testi.png', contentType: 'image/png' });

      expect(res.status).toBe(200);
      expect(res.body.data.image_url).toMatch(
        /^https:\/\/demo\.supabase\.co\/storage\/v1\/object\/public\/marching-pose-media\/testimonials\/testimonial-3-.*\.png$/
      );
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
