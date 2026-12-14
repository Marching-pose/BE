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

function signToken(sub, role, options = {}) {
  return jwt.sign({ sub, role }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '1h',
    ...options,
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

describe('Security Hardening & Access Control Matrix', () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  it('rejects guest requests with 401 across all protected routes', async () => {
    const protectedEndpoints = [
      ['get', '/api/v1/auth/me'],
      ['post', '/api/v1/auth/me/avatar'],
      ['post', '/api/v1/auth/logout'],
      ['get', '/api/v1/orders'],
      ['get', '/api/v1/orders/summary'],
      ['get', '/api/v1/admin/customers'],
      ['get', '/api/v1/admin/customers/import/template'],
      ['post', '/api/v1/admin/customers/import'],
      ['get', '/api/v1/admin/orders'],
      ['get', '/api/v1/admin/notifications'],
      ['get', '/api/v1/admin/testimonials'],
      ['post', '/api/v1/admin/testimonials/1/image'],
      ['get', '/api/v1/admin/payments'],
      ['get', '/api/v1/admin/reports/sales/summary'],
      ['get', '/api/v1/admin/dashboard'],
      ['get', '/api/v1/admin/chatbot/logs'],
      ['post', '/api/v1/chatbot/owner'],
    ];

    for (const [method, url] of protectedEndpoints) {
      const res = await request(app)[method](url).send({});
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('UNAUTHORIZED');
    }
  });

  it('rejects customer with 403 on all admin routes and admin with 403 on customer /orders routes', async () => {
    const customerToken = signToken(5, 'customer');
    mockQuery.mockResolvedValue({ rows: [customerUser] });

    const adminEndpoints = [
      ['get', '/api/v1/admin/customers'],
      ['get', '/api/v1/admin/customers/import/template'],
      ['post', '/api/v1/admin/customers/import'],
      ['post', '/api/v1/admin/categories'],
      ['post', '/api/v1/admin/products'],
      ['get', '/api/v1/admin/orders'],
      ['get', '/api/v1/admin/notifications'],
      ['get', '/api/v1/admin/testimonials'],
      ['post', '/api/v1/admin/testimonials/1/image'],
      ['get', '/api/v1/admin/payments'],
      ['get', '/api/v1/admin/reports/sales/summary'],
      ['get', '/api/v1/admin/dashboard'],
      ['get', '/api/v1/admin/chatbot/logs'],
      ['post', '/api/v1/chatbot/owner'],
    ];

    for (const [method, url] of adminEndpoints) {
      const client = request(app);
      const res = await client[method](url)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({});
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    }

    mockQuery.mockReset();
    const adminToken = signToken(1, 'admin');
    mockQuery.mockResolvedValue({ rows: [adminUser] });

    const customerOrderEndpoints = [
      ['get', '/api/v1/orders'],
      ['get', '/api/v1/orders/summary'],
      ['post', '/api/v1/orders'],
      ['get', '/api/v1/orders/1'],
      ['post', '/api/v1/orders/1/wa-redirect'],
      ['post', '/api/v1/orders/1/repeat'],
    ];

    for (const [method, url] of customerOrderEndpoints) {
      const client = request(app);
      const res = await client[method](url)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    }
  });

  it('rejects tampered signature, expired token, and inactive user with 401', async () => {
    const tampered = jwt.sign({ sub: 5, role: 'customer' }, 'wrong-secret-key-at-least-32-chars!!', {
      algorithm: 'HS256',
    });
    expect(
      (await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${tampered}`)).status
    ).toBe(401);

    const expired = signToken(5, 'customer', { expiresIn: '-5s' });
    expect(
      (await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${expired}`)).status
    ).toBe(401);

    const validToken = signToken(5, 'customer');
    mockQuery.mockResolvedValueOnce({ rows: [{ ...customerUser, is_active: false }] });
    expect(
      (await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${validToken}`)).status
    ).toBe(401);
  });

  it('passes SQL injection payloads on q strictly as escaped query parameters', async () => {
    const adminToken = signToken(1, 'admin');
    const payloads = ["' OR 1=1 --", '100%_test; DROP TABLE users;--'];

    for (const q of payloads) {
      mockQuery.mockReset();
      mockQuery.mockResolvedValueOnce({ rows: [{ total: 0 }] }).mockResolvedValueOnce({ rows: [] });
      const prodRes = await request(app).get('/api/v1/products').query({ q });
      expect(prodRes.status).toBe(200);
      expect(mockQuery.mock.calls[0][0]).not.toContain('DROP TABLE');
      expect(mockQuery.mock.calls[0][0]).not.toContain('OR 1=1');
      expect(mockQuery.mock.calls[0][1][0]).toContain(q.replace(/[\\%_]/g, '\\$&'));

      mockQuery.mockReset();
      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ total: 0 }] })
        .mockResolvedValueOnce({ rows: [] });
      const custRes = await request(app)
        .get('/api/v1/admin/customers')
        .set('Authorization', `Bearer ${adminToken}`)
        .query({ q });
      expect(custRes.status).toBe(200);
      expect(mockQuery.mock.calls[1][0]).not.toContain('DROP TABLE');

      mockQuery.mockReset();
      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ total: 0 }] })
        .mockResolvedValueOnce({ rows: [] });
      const ordRes = await request(app)
        .get('/api/v1/admin/orders')
        .set('Authorization', `Bearer ${adminToken}`)
        .query({ q });
      expect(ordRes.status).toBe(200);
      expect(mockQuery.mock.calls[1][0]).not.toContain('DROP TABLE');
    }
  });

  it('enforces 100kb payload limit, helmet headers, and CORS allowlist without leaking stack', async () => {
    const bigRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'a@b.com', password: 'a'.repeat(110 * 1024) });
    expect(bigRes.status).toBe(413);
    expect(bigRes.body.code).toBe('PAYLOAD_TOO_LARGE');
    expect(JSON.stringify(bigRes.body)).not.toContain('node_modules');

    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });
    const allowed = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:5173');
    expect(allowed.headers['x-content-type-options']).toBe('nosniff');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });
    const blocked = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://attacker.example.com');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });
});
