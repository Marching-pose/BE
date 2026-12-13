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

describe('Public Catalog, Store Info & Testimonials API', () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  it('GET /api/v1/categories returns ordered categories', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        { id: 2, name: 'Aksesoris', slug: 'aksesoris', description: null },
        { id: 1, name: 'Alat Musik', slug: 'alat-musik', description: 'Peralatan drumband' },
      ],
    });

    const res = await request(app).get('/api/v1/categories');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0].slug).toBe('aksesoris');
  });

  describe('GET /api/v1/products', () => {
    it('returns paginated products with nested category and nullable price/image', async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [{ total: 1 }] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 1,
              name: 'Snare Drum 14"',
              description: 'Drum standar lomba',
              base_price: null,
              default_material: 'Stainless steel',
              default_size_info: '14 inch',
              image_url: null,
              is_available: true,
              category_id: 1,
              category_name: 'Alat Musik',
              category_slug: 'alat-musik',
            },
          ],
        });

      const res = await request(app).get('/api/v1/products?sort=price_desc');

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([
        {
          id: 1,
          name: 'Snare Drum 14"',
          description: 'Drum standar lomba',
          base_price: null,
          default_material: 'Stainless steel',
          default_size_info: '14 inch',
          image_url: null,
          is_available: true,
          category: {
            id: 1,
            name: 'Alat Musik',
            slug: 'alat-musik',
          },
        },
      ]);
      expect(res.body.meta).toEqual({
        page: 1,
        limit: 10,
        total: 1,
        total_pages: 1,
      });
    });

    it('returns empty list when category slug matches no products', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ total: 0 }] }).mockResolvedValueOnce({ rows: [] });

      const res = await request(app).get('/api/v1/products?category=tidak-ada');

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.meta.total).toBe(0);
    });

    it('escapes wildcard characters in q before querying', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ total: 0 }] }).mockResolvedValueOnce({ rows: [] });

      const res = await request(app).get('/api/v1/products').query({ q: '100%_promo' });

      expect(res.status).toBe(200);
      expect(mockQuery.mock.calls[0][1]).toEqual(['%100\\%\\_promo%']);
    });

    it('returns 400 VALIDATION_ERROR when limit exceeds 100', async () => {
      const res = await request(app).get('/api/v1/products?limit=1000');

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    it('forbids available=all for guest/customer and allows it for admin', async () => {
      const guestRes = await request(app).get('/api/v1/products?available=all');
      expect(guestRes.status).toBe(403);
      expect(guestRes.body.code).toBe('FORBIDDEN');

      const customerToken = signToken(5, 'customer');
      mockQuery.mockResolvedValueOnce({
        rows: [{ id: 5, role: 'customer', is_active: true }],
      });
      const customerRes = await request(app)
        .get('/api/v1/products?available=all')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(customerRes.status).toBe(403);

      const adminToken = signToken(1, 'admin');
      mockQuery
        .mockResolvedValueOnce({ rows: [{ id: 1, role: 'admin', is_active: true }] })
        .mockResolvedValueOnce({ rows: [{ total: 0 }] })
        .mockResolvedValueOnce({ rows: [] });

      const adminRes = await request(app)
        .get('/api/v1/products?available=all')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminRes.status).toBe(200);
    });
  });

  describe('GET /api/v1/products/:id', () => {
    it('returns product detail, 404 when missing, and 400 when id is non-numeric', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [
          {
            id: 3,
            name: 'Bass Drum 24"',
            description: null,
            base_price: 2500000,
            default_material: 'Kayu lapis',
            default_size_info: '24 inch',
            image_url: 'https://example.test/bass.jpg',
            is_available: true,
            category_id: 1,
            category_name: 'Alat Musik',
            category_slug: 'alat-musik',
          },
        ],
      });

      const okRes = await request(app).get('/api/v1/products/3');
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.id).toBe(3);
      expect(okRes.body.data.category.slug).toBe('alat-musik');

      mockQuery.mockResolvedValueOnce({ rows: [] });
      const notFoundRes = await request(app).get('/api/v1/products/999');
      expect(notFoundRes.status).toBe(404);
      expect(notFoundRes.body.code).toBe('NOT_FOUND');

      const badIdRes = await request(app).get('/api/v1/products/bukan-angka');
      expect(badIdRes.status).toBe(400);
      expect(badIdRes.body.code).toBe('VALIDATION_ERROR');
    });
  });

  it('GET /api/v1/store-info returns the 12 contract fields without [TODO placeholders', async () => {
    const res = await request(app).get('/api/v1/store-info');

    expect(res.status).toBe(200);
    expect(Object.keys(res.body.data).sort()).toEqual([
      'address',
      'description',
      'email',
      'latitude',
      'longitude',
      'maps_url',
      'name',
      'operating_hours',
      'order_flow',
      'payment_info',
      'tagline',
      'whatsapp_number',
    ]);
    expect(res.body.data.whatsapp_number).toBe('6281234567890');
    expect(JSON.stringify(res.body.data)).not.toContain('[TODO');
  });

  it('GET /api/v1/testimonials applies default limit=6 and returns extended metadata', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({
      rows: [
        {
          id: 1,
          author_name: 'Pembina',
          author_role: 'Kepala Sekolah',
          institution_name: 'SMAN 1',
          rating: 5,
          content: 'Pelayanan baik',
          image_url: '/testimonials/testi-1.jpg',
          event_date: 'Agustus 2024',
          created_at: '2026-12-01T00:00:00.000Z',
        },
      ],
    });

    const defaultRes = await request(app).get('/api/v1/testimonials');
    expect(defaultRes.status).toBe(200);
    expect(mockQuery.mock.calls[0][1]).toEqual([6]);

    const customRes = await request(app).get('/api/v1/testimonials?limit=3');
    expect(customRes.status).toBe(200);
    expect(customRes.body.data).toHaveLength(1);
    expect(mockQuery.mock.calls[1][1]).toEqual([3]);
  });
});
