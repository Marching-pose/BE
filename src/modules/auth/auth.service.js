import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { query } from '../../db/pool.js';
import { AppError } from '../../utils/AppError.js';

const PROFILE_NULLABLE_FIELDS = new Set([
  'institution_name',
  'address',
  'province',
  'avatar_url',
]);
const PROFILE_UPDATABLE_FIELDS = [
  'name',
  'institution_name',
  'phone_wa',
  'address',
  'province',
  'avatar_url',
];

export function toPublicUser(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone_wa: row.phone_wa,
    institution_name: row.institution_name ?? null,
    address: row.address ?? null,
    province: row.province ?? null,
    role: row.role,
    avatar_url: row.avatar_url ?? null,
  };
}

export function parseExpiresInSeconds(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.floor(value);
  }

  if (typeof value === 'string') {
    const match = value.trim().match(/^(\d+)\s*([smhd])?$/i);
    if (match) {
      const amount = Number.parseInt(match[1], 10);
      const unit = (match[2] || 's').toLowerCase();
      const multiplier = { s: 1, m: 60, h: 3600, d: 86400 }[unit];
      return amount * multiplier;
    }
  }

  return 86400;
}

function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: env.JWT_EXPIRES_IN,
  });
}

function normalizeOptionalText(value) {
  if (value === undefined) {
    return undefined;
  }
  if (value === null || value === '') {
    return null;
  }
  return value;
}

export async function register(input) {
  const email = input.email.trim().toLowerCase();

  const existing = await query('SELECT id FROM users WHERE lower(email) = $1', [email]);
  if (existing.rows.length > 0) {
    throw new AppError(409, 'CONFLICT', 'Email sudah terdaftar');
  }

  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_ROUNDS);

  try {
    const { rows } = await query(
      `INSERT INTO users (name, email, password_hash, phone_wa, institution_name, address, province, role)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'customer')
       RETURNING id, name, email, phone_wa, institution_name, address, province, role, avatar_url`,
      [
        input.name,
        email,
        passwordHash,
        input.phone_wa,
        normalizeOptionalText(input.institution_name) ?? null,
        normalizeOptionalText(input.address) ?? null,
        normalizeOptionalText(input.province) ?? null,
      ]
    );

    const user = toPublicUser(rows[0]);
    return {
      user,
      token: signToken(user),
      expires_in: parseExpiresInSeconds(env.JWT_EXPIRES_IN),
    };
  } catch (err) {
    if (err?.code === '23505') {
      throw new AppError(409, 'CONFLICT', 'Email sudah terdaftar');
    }
    throw err;
  }
}

export async function login({ email, password }) {
  const normalizedEmail = email.trim().toLowerCase();

  const { rows } = await query(
    `SELECT id, name, email, password_hash, phone_wa, institution_name, address, province, role, avatar_url, is_active
     FROM users
     WHERE lower(email) = $1`,
    [normalizedEmail]
  );

  const row = rows[0];
  if (!row || !row.is_active) {
    throw new AppError(401, 'UNAUTHORIZED', 'Email atau password salah');
  }

  const passwordValid = await bcrypt.compare(password, row.password_hash);
  if (!passwordValid) {
    throw new AppError(401, 'UNAUTHORIZED', 'Email atau password salah');
  }

  const user = toPublicUser(row);
  return {
    user,
    token: signToken(user),
    expires_in: parseExpiresInSeconds(env.JWT_EXPIRES_IN),
  };
}

export async function updateProfile(userId, input) {
  const sets = [];
  const params = [];

  for (const field of PROFILE_UPDATABLE_FIELDS) {
    if (input[field] === undefined) {
      continue;
    }
    const value = PROFILE_NULLABLE_FIELDS.has(field)
      ? normalizeOptionalText(input[field])
      : input[field];
    params.push(value);
    sets.push(`${field} = $${params.length}`);
  }

  if (sets.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validasi gagal', {
      errors: [{ field: '', message: 'Minimal satu field profil harus diisi' }],
    });
  }

  params.push(userId);
  const { rows } = await query(
    `UPDATE users
     SET ${sets.join(', ')}
     WHERE id = $${params.length}
     RETURNING id, name, email, phone_wa, institution_name, address, province, role, avatar_url`,
    params
  );

  if (rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Pengguna tidak ditemukan');
  }

  return { user: toPublicUser(rows[0]) };
}

export async function updateMyAvatar(userId, avatarUrl) {
  const { rows } = await query(
    `UPDATE users
     SET avatar_url = $1
     WHERE id = $2
     RETURNING id, name, email, phone_wa, institution_name, address, province, role, avatar_url`,
    [avatarUrl, userId]
  );

  if (rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Pengguna tidak ditemukan');
  }

  return { user: toPublicUser(rows[0]) };
}

export async function changePassword(userId, { current_password, new_password }) {
  const { rows } = await query('SELECT id, password_hash FROM users WHERE id = $1', [userId]);
  const user = rows[0];
  if (!user) {
    throw new AppError(404, 'NOT_FOUND', 'Pengguna tidak ditemukan');
  }

  const matches = await bcrypt.compare(current_password, user.password_hash);
  if (!matches) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validasi gagal', {
      errors: [{ field: 'current_password', message: 'Password saat ini salah' }],
    });
  }

  if (current_password === new_password) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validasi gagal', {
      errors: [
        {
          field: 'new_password',
          message: 'Password baru tidak boleh sama dengan password saat ini',
        },
      ],
    });
  }

  const newHash = await bcrypt.hash(new_password, env.BCRYPT_ROUNDS);
  await query('UPDATE users SET password_hash = $1 WHERE id = $2', [newHash, userId]);
}
