import { describe, it, expect } from 'vitest';
import {
  ALLOWED_TRANSITIONS,
  ORDER_STATUSES,
  canTransition,
  computePaymentStatus,
} from '../../src/modules/orders/orderStatus.js';
import {
  adminCreateOrderSchema,
  listAdminOrdersQuerySchema,
} from '../../src/modules/orders/orders.schema.js';

describe('orderStatus state machine & payment status', () => {
  it('validates every (from, to) combination in the 5x5 status matrix', () => {
    for (const from of ORDER_STATUSES) {
      for (const to of ORDER_STATUSES) {
        const expected = ALLOWED_TRANSITIONS[from].includes(to);
        expect(canTransition(from, to)).toBe(expected);
      }
    }
  });

  it('computes payment_status consistently across unpaid, dp_paid, and paid', () => {
    expect(computePaymentStatus(0, 1000000)).toBe('unpaid');
    expect(computePaymentStatus(500000, null)).toBe('dp_paid');
    expect(computePaymentStatus(500000, 1000000)).toBe('dp_paid');
    expect(computePaymentStatus(1000000, 1000000)).toBe('paid');
    expect(computePaymentStatus(1200000, 1000000)).toBe('paid');
  });
});

describe('admin orders Joi schemas', () => {
  it('rejects invalid calendar dates and from > to range', () => {
    const invalidDate = listAdminOrdersQuerySchema.validate(
      { from: '2026-02-31' },
      { abortEarly: false, stripUnknown: true }
    );
    expect(invalidDate.error).toBeDefined();

    const invertedRange = listAdminOrdersQuerySchema.validate(
      { from: '2026-12-10', to: '2026-12-01' },
      { abortEarly: false, stripUnknown: true }
    );
    expect(invertedRange.error).toBeDefined();
  });

  it('requires product_name for custom items and rejects negative unit_price', () => {
    const missingName = adminCreateOrderSchema.validate(
      {
        customer_id: 5,
        payment_scheme: 'dp_50',
        items: [{ product_id: null, quantity: 2, unit_price: 500000 }],
      },
      { abortEarly: false, stripUnknown: true }
    );
    expect(missingName.error).toBeDefined();

    const negativePrice = adminCreateOrderSchema.validate(
      {
        customer_id: 5,
        payment_scheme: 'dp_50',
        items: [{ product_name: 'Custom Jas', quantity: 2, unit_price: -100 }],
      },
      { abortEarly: false, stripUnknown: true }
    );
    expect(negativePrice.error).toBeDefined();
  });
});
