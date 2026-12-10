import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const mockQuery = vi.fn();

vi.mock('../../src/db/pool.js', () => ({
  query: mockQuery,
  pool: { end: vi.fn() },
  withTransaction: vi.fn(),
}));

const { default: app } = await import('../../src/app.js');

describe('Foundation & Health API', () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  it('GET /api/v1/health returns 200 when database is up', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });

    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.body).toMatchObject({
      success: true,
      message: 'OK',
      data: {
        status: 'ok',
        database: 'up',
      },
    });
    expect(res.body.data.time).toBeTruthy();
  });

  it('GET /api/v1/health returns 503 when database is down', async () => {
    mockQuery.mockRejectedValueOnce(new Error('Connection refused'));

    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({
      success: false,
      code: 'SERVICE_UNAVAILABLE',
      data: {
        status: 'error',
        database: 'down',
      },
    });
  });

  it('returns 404 NOT_FOUND for unknown routes', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({
      success: false,
      code: 'NOT_FOUND',
    });
  });

  it('returns 400 VALIDATION_ERROR for malformed JSON', async () => {
    const res = await request(app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      success: false,
      code: 'VALIDATION_ERROR',
    });
  });

  it('returns 413 PAYLOAD_TOO_LARGE when JSON body exceeds 100kb', async () => {
    const res = await request(app)
      .post('/api/v1/health')
      .send({ pad: 'a'.repeat(110 * 1024) });

    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({
      success: false,
      code: 'PAYLOAD_TOO_LARGE',
    });
  });

  it('sets Access-Control-Allow-Origin only for allowed origins', async () => {
    mockQuery.mockResolvedValue({ rows: [{ '?column?': 1 }] });

    const allowed = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:5173');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const disallowed = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://evil.example.com');
    expect(disallowed.status).toBe(200);
    expect(disallowed.headers['access-control-allow-origin']).toBeUndefined();
  });
});
