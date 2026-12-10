import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { AppError } from '../../src/utils/AppError.js';

const mockQuery = vi.fn();
const mockChatCustomer = vi.fn();
const mockChatOwner = vi.fn();

vi.mock('../../src/db/pool.js', () => ({
  query: mockQuery,
  pool: { end: vi.fn() },
  withTransaction: vi.fn(),
}));

vi.mock('../../src/integrations/genaiClient.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    chatCustomer: mockChatCustomer,
    chatOwner: mockChatOwner,
  };
});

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

function mockSalesContextQueries() {
  mockQuery
    .mockResolvedValueOnce({ rows: [{ jumlah_pesanan: 9, total_omzet: 12400000 }] })
    .mockResolvedValueOnce({ rows: [{ jumlah_pesanan: 37, total_omzet: 48250000 }] })
    .mockResolvedValueOnce({ rows: [{ jumlah_pesanan: 2, total_omzet: 1850000 }] })
    .mockResolvedValueOnce({
      rows: [
        { shipping_province: 'D.I. Yogyakarta', jumlah_pesanan: 3, total_omzet: 4200000 },
        { shipping_province: 'Jawa Tengah', jumlah_pesanan: 4, total_omzet: 5200000 },
        { shipping_province: 'Jawa Timur', jumlah_pesanan: 2, total_omzet: 3000000 },
      ],
    })
    .mockResolvedValueOnce({ rows: [{ pesanan_belum_lunas: 6, sisa_pelunasan: 15600000 }] })
    .mockResolvedValueOnce({
      rows: [{ item: 'Seragam Drumband', jumlah: 60, omzet: 11340000 }],
    })
    .mockResolvedValueOnce({ rows: [{ selesai_bulan_ini: 5 }] })
    .mockResolvedValueOnce({
      rows: [
        { order_status: 'dalam_produksi', count: 9 },
        { order_status: 'menunggu_dp', count: 4 },
        { order_status: 'siap_kirim', count: 2 },
      ],
    });
}

describe('Chatbot & GenAI Integration API', () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockChatCustomer.mockReset();
    mockChatOwner.mockReset();
  });

  describe('POST /api/v1/chatbot/customer', () => {
    it('forwards answer, maps fields, fills wa_url on handoff, and logs chatbot_logs', async () => {
      mockChatCustomer.mockResolvedValueOnce({
        answer: 'Silakan hubungi owner untuk custom warna.',
        intent: 'komplain',
        confidence: 0.92,
        route: 'handoff',
        handoff: true,
        fallback: false,
        whatsapp_url: null,
        sources: ['faq_toko'],
        session_id: 'sess-123',
      });
      mockQuery.mockResolvedValueOnce({ rows: [] });

      const res = await request(app).post('/api/v1/chatbot/customer').send({
        session_id: 'sess-123',
        message: 'Bisa custom warna seragam?',
      });

      expect(res.status).toBe(200);
      expect(res.body.data.reply).toBe('Silakan hubungi owner untuk custom warna.');
      expect(res.body.data.wa_url).toContain('https://wa.me/6281234567890?text=');
      expect(res.body.data.fallback).toBe(false);

      const logParams = mockQuery.mock.calls[0][1];
      expect(logParams[0]).toBe('sess-123');
      expect(logParams[2]).toBe('guest');
      expect(logParams[5]).toBe('komplain');
      expect(logParams[11]).toBe('ok');
      expect(typeof logParams[13]).toBe('number');
    });

    it('returns 200 fallback and logs error_code when GenAI fails (401/429/503/timeout/invalid)', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      for (const code of [
        'GENAI_UNAUTHORIZED',
        'GENAI_RATE_LIMITED',
        'GENAI_UNAVAILABLE',
        'GENAI_TIMEOUT',
        'GENAI_INVALID_RESPONSE',
      ]) {
        mockChatCustomer.mockRejectedValueOnce(
          new AppError(503, 'AI_SERVICE_UNAVAILABLE', 'GenAI fail', {
            details: { error_code: code },
          })
        );
        mockQuery.mockResolvedValueOnce({ rows: [] });

        const res = await request(app).post('/api/v1/chatbot/customer').send({
          session_id: 'sess-fail',
          message: 'Halo',
        });

        expect(res.status).toBe(200);
        expect(res.body.data.fallback).toBe(true);
        expect(res.body.data.route).toBe('fallback');
        expect(res.body.data.intent).toBeNull();
        expect(res.body.data.wa_url).toContain('https://wa.me/6281234567890');
        const logParams = mockQuery.mock.calls.at(-1)[1];
        expect(logParams[11]).toBe('fallback');
        expect(logParams[12]).toBe(code);
      }

      consoleSpy.mockRestore();
    });

    it('returns 400 VALIDATION_ERROR for empty or oversized message/session_id', async () => {
      const emptyMsg = await request(app)
        .post('/api/v1/chatbot/customer')
        .send({ session_id: 's1', message: '' });
      expect(emptyMsg.status).toBe(400);

      const longMsg = await request(app)
        .post('/api/v1/chatbot/customer')
        .send({ session_id: 's1', message: 'a'.repeat(501) });
      expect(longMsg.status).toBe(400);

      const emptySess = await request(app)
        .post('/api/v1/chatbot/customer')
        .send({ session_id: '', message: 'Halo' });
      expect(emptySess.status).toBe(400);
    });
  });

  describe('POST /api/v1/chatbot/owner & GET /api/v1/admin/chatbot/logs', () => {
    it('rejects guest (401) and customer (403) on owner chatbot and logs', async () => {
      const customerToken = signToken(5, 'customer');

      expect(
        (await request(app).post('/api/v1/chatbot/owner').send({ message: 'Omzet?' })).status
      ).toBe(401);
      expect((await request(app).get('/api/v1/admin/chatbot/logs')).status).toBe(401);

      mockQuery.mockResolvedValue({ rows: [customerUser] });
      expect(
        (
          await request(app)
            .post('/api/v1/chatbot/owner')
            .set('Authorization', `Bearer ${customerToken}`)
            .send({ message: 'Omzet?' })
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .get('/api/v1/admin/chatbot/logs')
            .set('Authorization', `Bearer ${customerToken}`)
        ).status
      ).toBe(403);
    });

    it('builds sales_context matching region totals and calls chatOwner for admin', async () => {
      const adminToken = signToken(1, 'admin');
      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      mockSalesContextQueries();
      mockQuery.mockResolvedValueOnce({ rows: [] });
      mockChatOwner.mockResolvedValueOnce({
        answer: 'Omzet bulan ini sementara Rp 12.400.000 dari 9 pesanan.',
      });

      const res = await request(app)
        .post('/api/v1/chatbot/owner')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ message: 'Bagaimana omzet bulan ini?' });

      expect(res.status).toBe(200);
      expect(res.body.data.fallback).toBe(false);
      expect(res.body.data.reply).toContain('12.400.000');

      const ctx = res.body.data.data_used;
      const sumRegionOrders = ctx.omzet_per_wilayah_bulan_ini.reduce(
        (s, r) => s + r.jumlah_pesanan,
        0
      );
      const sumRegionOmzet = ctx.omzet_per_wilayah_bulan_ini.reduce(
        (s, r) => s + r.total_omzet,
        0
      );
      expect(sumRegionOrders).toBe(ctx.bulan_ini.jumlah_pesanan);
      expect(sumRegionOmzet).toBe(ctx.bulan_ini.total_omzet);
      expect(ctx.selesai_bulan_ini).toBe(5);
    });

    it('returns deterministic fallback reply when GenAI fails on owner chatbot', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const adminToken = signToken(1, 'admin');
      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      mockSalesContextQueries();
      mockQuery.mockResolvedValueOnce({ rows: [] });
      mockChatOwner.mockRejectedValueOnce(
        new AppError(503, 'AI_SERVICE_UNAVAILABLE', 'Timeout', {
          details: { error_code: 'GENAI_TIMEOUT' },
        })
      );

      const res = await request(app)
        .post('/api/v1/chatbot/owner')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ message: 'Omzet bulan ini?' });

      expect(res.status).toBe(200);
      expect(res.body.data.fallback).toBe(true);
      expect(res.body.data.reply).toContain('Rp 12.400.000');
      expect(res.body.data.reply).toContain('9 pesanan');
      consoleSpy.mockRestore();
    });

    it('GET /api/v1/admin/chatbot/logs returns paginated logs and validates date range', async () => {
      const adminToken = signToken(1, 'admin');
      mockQuery
        .mockResolvedValueOnce({ rows: [adminUser] })
        .mockResolvedValueOnce({ rows: [{ total: 1 }] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 1,
              session_id: 'sess-123',
              actor_role: 'guest',
              user_message: 'Halo',
              bot_reply: 'Hai',
              status: 'ok',
            },
          ],
        });

      const okRes = await request(app)
        .get('/api/v1/admin/chatbot/logs?role=guest&status=ok')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(okRes.status).toBe(200);
      expect(okRes.body.data).toHaveLength(1);
      expect(okRes.body.meta.total).toBe(1);

      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      const badRange = await request(app)
        .get('/api/v1/admin/chatbot/logs?from=2026-12-10&to=2026-12-01')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(badRange.status).toBe(400);
    });
  });
});
