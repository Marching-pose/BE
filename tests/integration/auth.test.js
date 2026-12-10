import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const mockQuery = vi.fn();

vi.mock('../../src/db/pool.js', () => ({
  query: mockQuery,
  pool: { end: vi.fn() },
  withTransaction: vi.fn(),
}));

const { default: app } = await import('../../src/app.js');
const { env } = await import('../../src/config/env.js');
const { createRateLimiter } = await import('../../src/middlewares/rateLimit.js');

function signTestToken(payload, options = {}) {
  return jwt.sign(payload, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '1h',
    ...options,
  });
}

describe('Auth API (/api/v1/auth)', () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  describe('POST /api/v1/auth/register', () => {
    it('registers a customer even if role admin is sent and never exposes password_hash', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({
        rows: [
          {
            id: 10,
            name: 'Siti Aminah',
            email: 'siti@example.test',
            phone_wa: '081234567890',
            institution_name: 'SMAN 1 Yogyakarta',
            address: 'Jl. Malioboro 1',
            role: 'customer',
            avatar_url: null,
          },
        ],
      });

      const res = await request(app).post('/api/v1/auth/register').send({
        name: 'Siti Aminah',
        email: 'Siti@Example.Test',
        password: 'Password123',
        phone_wa: '081234567890',
        institution_name: 'SMAN 1 Yogyakarta',
        address: 'Jl. Malioboro 1',
        role: 'admin',
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.role).toBe('customer');
      expect(res.body.data.user.email).toBe('siti@example.test');
      expect(res.body.data.user).not.toHaveProperty('password_hash');
      expect(res.body.data.token).toBeTruthy();
      expect(res.body.data.expires_in).toBe(86400);
    });

    it('returns 409 CONFLICT when email is already registered', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 10 }] });

      const res = await request(app).post('/api/v1/auth/register').send({
        name: 'Siti Aminah',
        email: 'siti@example.test',
        password: 'Password123',
        phone_wa: '081234567890',
      });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('CONFLICT');
    });

    it('returns 400 VALIDATION_ERROR for invalid fields or empty body', async () => {
      const emptyRes = await request(app).post('/api/v1/auth/register').send({});
      expect(emptyRes.status).toBe(400);
      expect(emptyRes.body.code).toBe('VALIDATION_ERROR');
      expect(emptyRes.body.errors.length).toBeGreaterThanOrEqual(4);

      const badRes = await request(app).post('/api/v1/auth/register').send({
        name: 'A',
        email: 'bukan-email',
        password: 'short',
        phone_wa: '021555',
      });
      expect(badRes.status).toBe(400);
      const fields = badRes.body.errors.map((e) => e.field);
      expect(fields).toEqual(expect.arrayContaining(['name', 'email', 'password', 'phone_wa']));
    });
  });

  describe('POST /api/v1/auth/login', () => {
    it('logs in valid customer and admin accounts', async () => {
      const hash = await bcrypt.hash('Password123', 4);
      mockQuery.mockResolvedValueOnce({
        rows: [
          {
            id: 2,
            name: 'Owner',
            email: 'owner@example.test',
            password_hash: hash,
            phone_wa: '081299998888',
            institution_name: 'Marching Pose',
            address: null,
            role: 'admin',
            avatar_url: null,
            is_active: true,
          },
        ],
      });

      const res = await request(app).post('/api/v1/auth/login').send({
        email: 'owner@example.test',
        password: 'Password123',
      });

      expect(res.status).toBe(200);
      expect(res.body.data.user.role).toBe('admin');
      expect(res.body.data.user).not.toHaveProperty('password_hash');
      expect(res.body.data.token).toBeTruthy();
    });

    it('returns 401 generic error for wrong password, missing email, or inactive user', async () => {
      const hash = await bcrypt.hash('Password123', 4);

      mockQuery.mockResolvedValueOnce({
        rows: [
          {
            id: 1,
            email: 'user@example.test',
            password_hash: hash,
            role: 'customer',
            is_active: true,
          },
        ],
      });
      const wrongPass = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'user@example.test', password: 'WrongPassword1' });
      expect(wrongPass.status).toBe(401);
      expect(wrongPass.body.message).toBe('Email atau password salah');

      mockQuery.mockResolvedValueOnce({ rows: [] });
      const unknownEmail = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'nobody@example.test', password: 'Password123' });
      expect(unknownEmail.status).toBe(401);
      expect(unknownEmail.body.message).toBe('Email atau password salah');

      mockQuery.mockResolvedValueOnce({
        rows: [
          {
            id: 3,
            email: 'inactive@example.test',
            password_hash: hash,
            role: 'customer',
            is_active: false,
          },
        ],
      });
      const inactiveUser = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'inactive@example.test', password: 'Password123' });
      expect(inactiveUser.status).toBe(401);
      expect(inactiveUser.body.message).toBe('Email atau password salah');
    });

    it('returns 400 VALIDATION_ERROR for empty login body', async () => {
      const res = await request(app).post('/api/v1/auth/login').send({});
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    it('enforces 429 RATE_LIMITED when limiter threshold is exceeded', async () => {
      const miniApp = express();
      miniApp.post(
        '/login',
        createRateLimiter({ windowMs: 60_000, max: 2, skipInTest: false }),
        (_req, res) => res.json({ success: true })
      );

      await request(miniApp).post('/login');
      await request(miniApp).post('/login');
      const blocked = await request(miniApp).post('/login');

      expect(blocked.status).toBe(429);
      expect(blocked.body.code).toBe('RATE_LIMITED');
    });
  });

  describe('GET /api/v1/auth/me & POST /api/v1/auth/logout', () => {
    it('returns current user on /me and null data on /logout for valid token', async () => {
      const token = signTestToken({ sub: 5, role: 'customer' });
      const userRow = {
        id: 5,
        name: 'Budi',
        institution_name: 'SMAN 2',
        email: 'budi@example.test',
        phone_wa: '081234567890',
        address: 'Yogyakarta',
        avatar_url: null,
        role: 'customer',
        is_active: true,
      };

      mockQuery.mockResolvedValueOnce({ rows: [userRow] });
      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.data.user.email).toBe('budi@example.test');
      expect(meRes.body.data.user).not.toHaveProperty('password_hash');

      mockQuery.mockResolvedValueOnce({ rows: [userRow] });
      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${token}`);
      expect(logoutRes.status).toBe(200);
      expect(logoutRes.body.data).toBeNull();
    });

    it('rejects missing, malformed, and expired tokens with 401', async () => {
      const noToken = await request(app).get('/api/v1/auth/me');
      expect(noToken.status).toBe(401);

      const badToken = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', 'Bearer invalid.jwt.token');
      expect(badToken.status).toBe(401);

      const expired = signTestToken({ sub: 5, role: 'customer' }, { expiresIn: '-10s' });
      const expiredRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${expired}`);
      expect(expiredRes.status).toBe(401);
    });
  });

  describe('PATCH /api/v1/auth/me', () => {
    it('updates allowed profile fields', async () => {
      const token = signTestToken({ sub: 5, role: 'customer' });
      const authUser = {
        id: 5,
        name: 'Budi',
        institution_name: 'SMAN 2',
        email: 'budi@example.test',
        phone_wa: '081234567890',
        address: 'Lama',
        avatar_url: null,
        role: 'customer',
        is_active: true,
      };
      const updatedUser = {
        ...authUser,
        name: 'Budi Santoso',
        address: 'Jl. Baru No. 9',
      };

      mockQuery
        .mockResolvedValueOnce({ rows: [authUser] })
        .mockResolvedValueOnce({ rows: [updatedUser] });

      const res = await request(app)
        .patch('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Budi Santoso', address: 'Jl. Baru No. 9' });

      expect(res.status).toBe(200);
      expect(res.body.data.user.name).toBe('Budi Santoso');
      expect(res.body.data.user.address).toBe('Jl. Baru No. 9');
    });

    it('returns 400 VALIDATION_ERROR when attempting to change email or sending empty body', async () => {
      const token = signTestToken({ sub: 5, role: 'customer' });
      const authUser = {
        id: 5,
        name: 'Budi',
        email: 'budi@example.test',
        phone_wa: '081234567890',
        role: 'customer',
        is_active: true,
      };

      mockQuery.mockResolvedValue({ rows: [authUser] });

      const emailRes = await request(app)
        .patch('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'ganti@example.test' });
      expect(emailRes.status).toBe(400);
      expect(emailRes.body.code).toBe('VALIDATION_ERROR');
      expect(emailRes.body.errors[0].field).toBe('email');

      const emptyRes = await request(app)
        .patch('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(emptyRes.status).toBe(400);
      expect(emptyRes.body.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('PATCH /api/v1/auth/me/password', () => {
    it('changes password when current_password matches', async () => {
      const token = signTestToken({ sub: 5, role: 'customer' });
      const currentHash = await bcrypt.hash('Password123', 4);
      const authUser = {
        id: 5,
        name: 'Budi',
        email: 'budi@example.test',
        phone_wa: '081234567890',
        role: 'customer',
        is_active: true,
      };

      mockQuery
        .mockResolvedValueOnce({ rows: [authUser] })
        .mockResolvedValueOnce({ rows: [{ id: 5, password_hash: currentHash }] })
        .mockResolvedValueOnce({ rows: [] });

      const res = await request(app)
        .patch('/api/v1/auth/me/password')
        .set('Authorization', `Bearer ${token}`)
        .send({ current_password: 'Password123', new_password: 'PasswordBaru456' });

      expect(res.status).toBe(200);
      expect(res.body.data).toBeNull();
    });

    it('returns 400 VALIDATION_ERROR when current_password is wrong, unchanged, or weak', async () => {
      const token = signTestToken({ sub: 5, role: 'customer' });
      const currentHash = await bcrypt.hash('Password123', 4);
      const authUser = {
        id: 5,
        name: 'Budi',
        email: 'budi@example.test',
        phone_wa: '081234567890',
        role: 'customer',
        is_active: true,
      };

      mockQuery
        .mockResolvedValueOnce({ rows: [authUser] })
        .mockResolvedValueOnce({ rows: [{ id: 5, password_hash: currentHash }] });
      const wrongCurrent = await request(app)
        .patch('/api/v1/auth/me/password')
        .set('Authorization', `Bearer ${token}`)
        .send({ current_password: 'Salah123', new_password: 'PasswordBaru456' });
      expect(wrongCurrent.status).toBe(400);
      expect(wrongCurrent.body.errors[0].field).toBe('current_password');

      mockQuery
        .mockResolvedValueOnce({ rows: [authUser] })
        .mockResolvedValueOnce({ rows: [{ id: 5, password_hash: currentHash }] });
      const samePass = await request(app)
        .patch('/api/v1/auth/me/password')
        .set('Authorization', `Bearer ${token}`)
        .send({ current_password: 'Password123', new_password: 'Password123' });
      expect(samePass.status).toBe(400);
      expect(samePass.body.errors[0].field).toBe('new_password');

      mockQuery.mockResolvedValueOnce({ rows: [authUser] });
      const weakPass = await request(app)
        .patch('/api/v1/auth/me/password')
        .set('Authorization', `Bearer ${token}`)
        .send({ current_password: 'Password123', new_password: 'weak' });
      expect(weakPass.status).toBe(400);
      expect(weakPass.body.code).toBe('VALIDATION_ERROR');
    });
  });
});
