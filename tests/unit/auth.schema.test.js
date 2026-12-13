import { describe, it, expect } from 'vitest';
import {
  registerSchema,
  loginSchema,
  updateProfileSchema,
  changePasswordSchema,
} from '../../src/modules/auth/auth.schema.js';
import { parseExpiresInSeconds, toPublicUser } from '../../src/modules/auth/auth.service.js';

describe('auth helpers', () => {
  it('converts JWT expiresIn strings to seconds', () => {
    expect(parseExpiresInSeconds('1d')).toBe(86400);
    expect(parseExpiresInSeconds('12h')).toBe(43200);
    expect(parseExpiresInSeconds('30m')).toBe(1800);
    expect(parseExpiresInSeconds('60s')).toBe(60);
    expect(parseExpiresInSeconds('3600')).toBe(3600);
    expect(parseExpiresInSeconds(7200)).toBe(7200);
    expect(parseExpiresInSeconds('invalid')).toBe(86400);
  });

  it('strips password_hash and internal flags in toPublicUser', () => {
    const publicUser = toPublicUser({
      id: 5,
      name: 'Budi',
      email: 'budi@example.test',
      password_hash: '$2a$10$secret',
      phone_wa: '081234567890',
      institution_name: null,
      address: undefined,
      province: undefined,
      role: 'customer',
      avatar_url: null,
      is_active: true,
    });

    expect(publicUser).toEqual({
      id: 5,
      name: 'Budi',
      email: 'budi@example.test',
      phone_wa: '081234567890',
      institution_name: null,
      address: null,
      province: null,
      role: 'customer',
      avatar_url: null,
    });
    expect(publicUser).not.toHaveProperty('password_hash');
    expect(publicUser).not.toHaveProperty('is_active');
  });
});

describe('auth Joi schemas', () => {
  it('validates register input and strips unknown role field', () => {
    const { value, error } = registerSchema.validate(
      {
        name: 'Budi Santoso',
        email: '  BUDI@Example.Test ',
        password: 'Password123',
        phone_wa: '081234567890',
        role: 'admin',
      },
      { abortEarly: false, stripUnknown: true }
    );

    expect(error).toBeUndefined();
    expect(value.email).toBe('budi@example.test');
    expect(value).not.toHaveProperty('role');
  });

  it('rejects weak password, invalid phone_wa, and bad email on register', () => {
    const { error } = registerSchema.validate(
      {
        name: 'Budi',
        email: 'not-an-email',
        password: 'onlyletters',
        phone_wa: '12345',
      },
      { abortEarly: false, stripUnknown: true }
    );

    const fields = error.details.map((d) => d.path.join('.'));
    expect(fields).toContain('email');
    expect(fields).toContain('password');
    expect(fields).toContain('phone_wa');
  });

  it('validates login input', () => {
    const { error } = loginSchema.validate({ email: 'a@b.com', password: 'secret' });
    expect(error).toBeUndefined();
  });

  it('rejects email modification and empty body on updateProfileSchema', () => {
    const withEmail = updateProfileSchema.validate(
      { email: 'new@example.test', name: 'Baru' },
      { abortEarly: false, stripUnknown: true }
    );
    expect(withEmail.error).toBeDefined();
    expect(withEmail.error.details[0].path.join('.')).toBe('email');

    const empty = updateProfileSchema.validate({}, { abortEarly: false, stripUnknown: true });
    expect(empty.error).toBeDefined();
  });

  it('rejects weak new_password on changePasswordSchema', () => {
    const { error } = changePasswordSchema.validate(
      { current_password: 'Password123', new_password: '123' },
      { abortEarly: false, stripUnknown: true }
    );
    expect(error).toBeDefined();
    expect(error.details[0].path.join('.')).toBe('new_password');
  });
});
