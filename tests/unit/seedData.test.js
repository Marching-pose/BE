import { describe, it, expect } from 'vitest';
import {
  SEED_CATEGORIES,
  SEED_CUSTOMERS,
  SEED_PRODUCTS,
  SEED_TESTIMONIALS,
  generateSyntheticOrders,
  shouldBlockProductionSeed,
  validateSeedAdminEnv,
} from '../../scripts/seedData.js';
import { roundMoney } from '../../src/utils/money.js';

describe('seed guards and static fixtures', () => {
  it('blocks production seed unless --force is passed', () => {
    expect(shouldBlockProductionSeed('production', [])).toBe(true);
    expect(shouldBlockProductionSeed('production', ['--force'])).toBe(false);
    expect(shouldBlockProductionSeed('development', [])).toBe(false);
    expect(shouldBlockProductionSeed('test', [])).toBe(false);
  });

  it('validates SEED_ADMIN_* env and rejects empty or weak passwords', () => {
    expect(() => validateSeedAdminEnv({ SEED_ADMIN_PASSWORD: '' })).toThrow(/SEED_ADMIN_PASSWORD/);
    expect(() => validateSeedAdminEnv({ SEED_ADMIN_PASSWORD: 'weak' })).toThrow(
      /SEED_ADMIN_PASSWORD/
    );

    const valid = validateSeedAdminEnv({
      SEED_ADMIN_NAME: 'Owner Test',
      SEED_ADMIN_EMAIL: '  OWNER@Example.Test ',
      SEED_ADMIN_PASSWORD: 'OwnerPass123',
    });
    expect(valid).toEqual({
      name: 'Owner Test',
      email: 'owner@example.test',
      password: 'OwnerPass123',
    });
  });

  it('provides categories, products with image_url (including negotiable), testimonials, and @example.test customers with province', () => {
    expect(SEED_CATEGORIES).toHaveLength(3);
    expect(SEED_PRODUCTS).toHaveLength(13);
    expect(SEED_PRODUCTS.every((p) => typeof p.image_url === 'string' && p.image_url.length > 0)).toBe(
      true
    );
    expect(SEED_PRODUCTS.some((p) => p.base_price === null)).toBe(true);
    expect(SEED_CUSTOMERS).toHaveLength(18);
    expect(SEED_CUSTOMERS.every((c) => c.email.endsWith('@example.test') && Boolean(c.province))).toBe(
      true
    );
    expect(SEED_TESTIMONIALS).toHaveLength(6);
    expect(SEED_TESTIMONIALS.every((t) => t.rating === 5 && Boolean(t.image_url))).toBe(true);
  });
});

describe('generateSyntheticOrders invariants', () => {
  it('generates 180 unique orders consistent with BR-03 and BR-05', () => {
    const now = new Date('2026-12-10T05:00:00.000Z');
    const orders = generateSyntheticOrders({ now, count: 180 });

    expect(orders).toHaveLength(180);

    const codes = new Set(orders.map((o) => o.order_code));
    expect(codes.size).toBe(180);

    const provinces = new Set(orders.map((o) => o.shipping_province));
    expect(provinces.has('D.I. Yogyakarta')).toBe(true);
    expect(provinces.has('Jawa Tengah')).toBe(true);
    expect(provinces.has('Sumatera Utara')).toBe(true);
    expect(provinces.has(null)).toBe(true);

    for (const order of orders) {
      expect(order.order_code).toMatch(/^MP-\d{6}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
      expect(order.admin_notes.startsWith('[SYNTHETIC_SEED]')).toBe(true);
      expect(order.created_at.getTime()).toBeLessThanOrEqual(now.getTime());

      for (const item of order.items) {
        expect(item.subtotal_snapshot).toBe(
          roundMoney(item.unit_price_snapshot * item.quantity)
        );
      }

      const paymentsSum = roundMoney(order.payments.reduce((sum, p) => sum + p.amount, 0));
      expect(order.paid_amount).toBe(paymentsSum);

      for (const payment of order.payments) {
        expect(payment.paid_at.getTime()).toBeGreaterThanOrEqual(order.created_at.getTime());
        expect(payment.paid_at.getTime()).toBeLessThanOrEqual(now.getTime());
      }

      if (order.order_status === 'dalam_produksi' || order.order_status === 'siap_kirim') {
        expect(order.final_total).toBeGreaterThan(0);
        expect(order.paid_amount).toBeGreaterThan(0);
        expect(order.completed_at).toBeNull();
      } else if (order.order_status === 'selesai') {
        expect(order.final_total).toBeGreaterThan(0);
        expect(order.paid_amount).toBe(order.final_total);
        expect(order.payment_status).toBe('paid');
        expect(order.completed_at).toBeInstanceOf(Date);
        expect(order.completed_at.getTime()).toBeLessThanOrEqual(now.getTime());
      } else {
        expect(order.paid_amount).toBe(0);
        expect(order.payment_status).toBe('unpaid');
        expect(order.payments).toHaveLength(0);
        expect(order.completed_at).toBeNull();
      }
    }
  });
});
