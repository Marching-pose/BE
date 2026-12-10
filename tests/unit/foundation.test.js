import { describe, it, expect, vi, beforeEach } from 'vitest';
import Joi from 'joi';
import jwt from 'jsonwebtoken';

const mockQuery = vi.fn();

vi.mock('../../src/db/pool.js', () => ({
  query: mockQuery,
  pool: { end: vi.fn() },
  withTransaction: vi.fn(),
}));

const { parseEnv, env } = await import('../../src/config/env.js');
const { parsePagination, buildMeta } = await import('../../src/utils/pagination.js');
const { roundMoney, formatRupiah } = await import('../../src/utils/money.js');
const { AppError } = await import('../../src/utils/AppError.js');
const { validate } = await import('../../src/middlewares/validate.js');
const { authenticate, authenticateOptional } = await import('../../src/middlewares/auth.js');
const { requireRole } = await import('../../src/middlewares/requireRole.js');
const { errorHandler } = await import('../../src/middlewares/errorHandler.js');

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('parseEnv', () => {
  it('parses valid environment configuration and splits CORS origins', () => {
    const parsed = parseEnv({
      NODE_ENV: 'development',
      PORT: '4000',
      CORS_ORIGINS: 'http://localhost:5173, https://app.example.com',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      JWT_SECRET: 'a-very-secure-secret-with-more-than-32-chars',
    });

    expect(parsed.PORT).toBe(4000);
    expect(parsed.corsOrigins).toEqual(['http://localhost:5173', 'https://app.example.com']);
    expect(parsed.GENAI_TIMEOUT_MS).toBe(20000);
  });

  it('throws when DATABASE_URL is missing or JWT_SECRET is too short', () => {
    expect(() =>
      parseEnv({
        JWT_SECRET: 'short',
      })
    ).toThrow(/Invalid environment configuration/);
  });

  it('rejects wildcard CORS_ORIGINS in production', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        CORS_ORIGINS: '*',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        JWT_SECRET: 'a-very-secure-secret-with-more-than-32-chars',
      })
    ).toThrow(/CORS_ORIGINS/);
  });
});

describe('pagination utils', () => {
  it('applies defaults and clamps limit to 100', () => {
    expect(parsePagination({})).toEqual({ page: 1, limit: 10, offset: 0 });
    expect(parsePagination({ page: '3', limit: '250' })).toEqual({
      page: 3,
      limit: 100,
      offset: 200,
    });
  });

  it('builds meta for empty and non-empty totals', () => {
    expect(buildMeta({ page: 1, limit: 10, total: 0 })).toEqual({
      page: 1,
      limit: 10,
      total: 0,
      total_pages: 0,
    });
    expect(buildMeta({ page: 2, limit: 10, total: 53 })).toEqual({
      page: 2,
      limit: 10,
      total: 53,
      total_pages: 6,
    });
  });
});

describe('money utils', () => {
  it('rounds money to 2 decimals and formats Rupiah', () => {
    expect(roundMoney(1234.567)).toBe(1234.57);
    expect(formatRupiah(0)).toBe('Rp 0');
    expect(formatRupiah(12000000)).toBe('Rp 12.000.000');
  });
});

describe('validate middleware', () => {
  it('strips unknown fields and updates req target on valid input', () => {
    const schema = Joi.object({
      name: Joi.string().required(),
    });
    const req = { body: { name: 'Snare Drum', extra: 'ignore' } };
    const next = vi.fn();

    validate(schema)(req, {}, next);

    expect(req.body).toEqual({ name: 'Snare Drum' });
    expect(next).toHaveBeenCalledWith();
  });

  it('formats nested array path errors into VALIDATION_ERROR', () => {
    const schema = Joi.object({
      items: Joi.array().items(
        Joi.object({
          quantity: Joi.number().integer().min(1).required(),
        })
      ),
    });
    const req = { body: { items: [{ quantity: 0 }] } };
    const next = vi.fn();

    validate(schema)(req, {}, next);

    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(AppError);
    expect(err.status).toBe(400);
    expect(err.code).toBe('VALIDATION_ERROR');
    expect(err.errors[0].field).toBe('items[0].quantity');
  });
});

describe('auth & requireRole middlewares', () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  it('rejects missing or invalid tokens with 401', async () => {
    const nextMissing = vi.fn();
    await authenticate({ headers: {} }, {}, nextMissing);
    expect(nextMissing.mock.calls[0][0].status).toBe(401);

    const nextInvalid = vi.fn();
    await authenticate({ headers: { authorization: 'Bearer bad.token.here' } }, {}, nextInvalid);
    expect(nextInvalid.mock.calls[0][0].status).toBe(401);
  });

  it('rejects inactive user with 401', async () => {
    const token = jwt.sign({ sub: 7, role: 'customer' }, env.JWT_SECRET, {
      algorithm: 'HS256',
      expiresIn: '1h',
    });
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 7, role: 'customer', is_active: false }] });

    const req = { headers: { authorization: `Bearer ${token}` } };
    const next = vi.fn();
    await authenticate(req, {}, next);

    expect(next.mock.calls[0][0].status).toBe(401);
  });

  it('attaches active user and enforces requireRole', async () => {
    const token = jwt.sign({ sub: 1, role: 'customer' }, env.JWT_SECRET, {
      algorithm: 'HS256',
      expiresIn: '1h',
    });
    const userRow = { id: 1, name: 'Budi', role: 'customer', is_active: true };
    mockQuery.mockResolvedValueOnce({ rows: [userRow] });

    const req = { headers: { authorization: `Bearer ${token}` } };
    const next = vi.fn();
    await authenticate(req, {}, next);

    expect(req.user).toEqual(userRow);
    expect(next).toHaveBeenCalledWith();

    const adminNext = vi.fn();
    requireRole('admin')(req, {}, adminNext);
    expect(adminNext.mock.calls[0][0].status).toBe(403);

    const customerNext = vi.fn();
    requireRole('customer')(req, {}, customerNext);
    expect(customerNext).toHaveBeenCalledWith();
  });

  it('sets req.user to null on authenticateOptional without token', async () => {
    const req = { headers: {} };
    const next = vi.fn();
    await authenticateOptional(req, {}, next);

    expect(req.user).toBeNull();
    expect(next).toHaveBeenCalledWith();
  });
});

describe('errorHandler middleware', () => {
  it('handles AppError with 422 reason', () => {
    const err = new AppError(422, 'BUSINESS_RULE_VIOLATION', 'Melebihi sisa', {
      reason: 'OVERPAYMENT',
      details: { remaining: 500000 },
    });
    const res = createMockRes();

    errorHandler(err, { id: 'req-1' }, res, vi.fn());

    expect(res.statusCode).toBe(422);
    expect(res.body).toEqual({
      success: false,
      message: 'Melebihi sisa',
      code: 'BUSINESS_RULE_VIOLATION',
      reason: 'OVERPAYMENT',
      remaining: 500000,
    });
  });

  it('maps Postgres constraint error codes to 409 and 400', () => {
    const resUnique = createMockRes();
    errorHandler({ code: '23505' }, {}, resUnique, vi.fn());
    expect(resUnique.statusCode).toBe(409);
    expect(resUnique.body.code).toBe('CONFLICT');

    const resFk = createMockRes();
    errorHandler({ code: '23503' }, {}, resFk, vi.fn());
    expect(resFk.statusCode).toBe(409);

    const resType = createMockRes();
    errorHandler({ code: '22P02' }, {}, resType, vi.fn());
    expect(resType.statusCode).toBe(400);
    expect(resType.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns generic 500 without leaking stack trace for unexpected errors', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = createMockRes();

    errorHandler(
      new Error('Sensitive DB detail'),
      { id: 'req-2', method: 'GET', originalUrl: '/api/v1/test' },
      res,
      vi.fn()
    );

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({
      success: false,
      message: 'Terjadi kesalahan pada server',
      code: 'INTERNAL_ERROR',
    });
    expect(JSON.stringify(res.body)).not.toContain('Sensitive DB detail');
    consoleSpy.mockRestore();
  });
});
