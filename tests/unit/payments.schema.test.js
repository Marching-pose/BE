import { describe, it, expect } from 'vitest';
import {
  createPaymentSchema,
  listPaymentsQuerySchema,
} from '../../src/modules/payments/payments.schema.js';

describe('payments Joi schemas', () => {
  it('accepts valid dp and pelunasan payment payloads', () => {
    const dp = createPaymentSchema.validate(
      {
        amount: 3000000,
        payment_type: 'dp',
        method: 'transfer',
        paid_at: '2026-12-01T10:00:00.000Z',
        note: 'Transfer BCA',
      },
      { abortEarly: false, stripUnknown: true }
    );
    expect(dp.error).toBeUndefined();

    const pelunasan = createPaymentSchema.validate({
      amount: 3000000,
      payment_type: 'pelunasan',
    });
    expect(pelunasan.error).toBeUndefined();
  });

  it('rejects 0, negative, non-numeric amount, invalid type/method, and future paid_at', () => {
    for (const badAmount of [0, -50000, 'bukan-angka']) {
      const res = createPaymentSchema.validate({ amount: badAmount, payment_type: 'dp' });
      expect(res.error).toBeDefined();
    }

    const badTypeMethod = createPaymentSchema.validate(
      { amount: 100000, payment_type: 'cicilan', method: 'crypto' },
      { abortEarly: false }
    );
    const fields = badTypeMethod.error.details.map((d) => d.path.join('.'));
    expect(fields).toContain('payment_type');
    expect(fields).toContain('method');

    const futureDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const futureRes = createPaymentSchema.validate({
      amount: 100000,
      payment_type: 'dp',
      paid_at: futureDate,
    });
    expect(futureRes.error).toBeDefined();
  });

  it('rejects inverted date range and invalid calendar dates on listPaymentsQuerySchema', () => {
    const inverted = listPaymentsQuerySchema.validate({ from: '2026-12-10', to: '2026-12-01' });
    expect(inverted.error).toBeDefined();

    const badDate = listPaymentsQuerySchema.validate({ from: '2026-02-30' });
    expect(badDate.error).toBeDefined();
  });
});
