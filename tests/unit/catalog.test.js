import { describe, it, expect } from 'vitest';
import { escapeLike } from '../../src/utils/sql.js';
import {
  listProductsQuerySchema,
  productIdParamSchema,
} from '../../src/modules/products/products.schema.js';
import { listTestimonialsQuerySchema } from '../../src/modules/testimonials/testimonials.schema.js';

describe('escapeLike helper', () => {
  it('escapes %, _, and backslash characters', () => {
    expect(escapeLike('100%_diskon\\test')).toBe('100\\%\\_diskon\\\\test');
  });
});

describe('catalog and testimonials Joi schemas', () => {
  it('applies defaults on listProductsQuerySchema', () => {
    const { value, error } = listProductsQuerySchema.validate(
      {},
      { abortEarly: false, stripUnknown: true }
    );

    expect(error).toBeUndefined();
    expect(value).toEqual({
      available: 'true',
      sort: 'name',
      page: 1,
      limit: 10,
    });
  });

  it('rejects limit > 100 and invalid sort on listProductsQuerySchema', () => {
    const { error } = listProductsQuerySchema.validate(
      { limit: 1000, sort: 'random' },
      { abortEarly: false, stripUnknown: true }
    );

    const fields = error.details.map((d) => d.path.join('.'));
    expect(fields).toContain('limit');
    expect(fields).toContain('sort');
  });

  it('rejects non-integer or non-positive product IDs', () => {
    for (const badId of ['abc', 0, -1, 1.5]) {
      const { error } = productIdParamSchema.validate({ id: badId });
      expect(error).toBeDefined();
    }
  });

  it('defaults limit to 6 and rejects limit > 50 on listTestimonialsQuerySchema', () => {
    const valid = listTestimonialsQuerySchema.validate({});
    expect(valid.error).toBeUndefined();
    expect(valid.value.limit).toBe(6);

    const invalid = listTestimonialsQuerySchema.validate({ limit: 51 });
    expect(invalid.error).toBeDefined();
  });
});
