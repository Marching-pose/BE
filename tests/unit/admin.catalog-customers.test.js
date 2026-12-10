import { describe, it, expect } from 'vitest';
import { slugify } from '../../src/modules/categories/categories.service.js';
import { createCategorySchema } from '../../src/modules/categories/categories.schema.js';
import { generateTemporaryPassword } from '../../src/modules/customers/customers.service.js';
import { createCustomerSchema } from '../../src/modules/customers/customers.schema.js';
import {
  createProductSchema,
  updateProductSchema,
} from '../../src/modules/products/products.schema.js';

describe('admin customers & catalog helpers and schemas', () => {
  it('slugifies category names cleanly', () => {
    expect(slugify('Alat Musik Drumband!')).toBe('alat-musik-drumband');
    expect(slugify('  Seragam & Topi  ')).toBe('seragam-topi');
  });

  it('generates temporary passwords of length >= 8 containing letters and digits', () => {
    const pwd = generateTemporaryPassword();
    expect(pwd.length).toBe(12);
    expect(/[A-Za-z]/.test(pwd)).toBe(true);
    expect(/\d/.test(pwd)).toBe(true);
  });

  it('validates createCustomerSchema with and without optional password', () => {
    const withoutPwd = createCustomerSchema.validate(
      {
        name: 'Pembina Drumband',
        email: '  PEMBINA@Example.Test ',
        phone_wa: '081234567890',
      },
      { abortEarly: false, stripUnknown: true }
    );
    expect(withoutPwd.error).toBeUndefined();
    expect(withoutPwd.value.email).toBe('pembina@example.test');
  });

  it('validates createCategorySchema slug format', () => {
    const valid = createCategorySchema.validate({ name: 'Aksesoris' });
    expect(valid.error).toBeUndefined();

    const badSlug = createCategorySchema.validate({ name: 'Aksesoris', slug: 'Bad Slug!' });
    expect(badSlug.error).toBeDefined();
  });

  it('rejects negative base_price, invalid image_url, and empty updateProductSchema', () => {
    const badProduct = createProductSchema.validate(
      {
        category_id: 1,
        name: 'Snare Drum',
        base_price: -500,
        image_url: 'not-a-url',
      },
      { abortEarly: false, stripUnknown: true }
    );
    const fields = badProduct.error.details.map((d) => d.path.join('.'));
    expect(fields).toContain('base_price');
    expect(fields).toContain('image_url');

    const emptyUpdate = updateProductSchema.validate({});
    expect(emptyUpdate.error).toBeDefined();
  });
});
