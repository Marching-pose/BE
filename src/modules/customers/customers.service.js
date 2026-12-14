import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../../config/env.js';
import { query } from '../../db/pool.js';
import { AppError } from '../../utils/AppError.js';
import { buildMeta } from '../../utils/pagination.js';
import {
  buildCsvTemplate,
  normalizeIndoPhoneCell,
  parseBooleanCell,
  pickColumn,
} from '../../utils/spreadsheetImport.js';
import { escapeLike } from '../../utils/sql.js';

const SORT_CLAUSE = {
  name: 'u.name ASC, u.id ASC',
  newest: 'u.created_at DESC, u.id DESC',
};

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const PASSWORD_CHARS = LETTERS + DIGITS;
const CUSTOMER_NULLABLE_FIELDS = new Set(['institution_name', 'address', 'province']);
const CUSTOMER_UPDATABLE_FIELDS = [
  'name',
  'institution_name',
  'email',
  'phone_wa',
  'address',
  'province',
  'is_active',
];

export function generateTemporaryPassword(length = 12) {
  const targetLength = Math.max(8, length);
  const chars = [
    LETTERS[crypto.randomInt(0, LETTERS.length)],
    DIGITS[crypto.randomInt(0, DIGITS.length)],
  ];

  while (chars.length < targetLength) {
    chars.push(PASSWORD_CHARS[crypto.randomInt(0, PASSWORD_CHARS.length)]);
  }

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join('');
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

export async function listCustomers({ q, is_active, sort, page, limit }) {
  const conditions = ["u.role = 'customer'"];
  const params = [];

  if (is_active !== undefined) {
    params.push(is_active);
    conditions.push(`u.is_active = $${params.length}`);
  }

  if (q) {
    params.push(`%${escapeLike(q)}%`);
    const idx = params.length;
    conditions.push(
      `(u.name ILIKE $${idx} ESCAPE '\\' OR u.institution_name ILIKE $${idx} ESCAPE '\\' OR u.email ILIKE $${idx} ESCAPE '\\' OR u.phone_wa ILIKE $${idx} ESCAPE '\\')`
    );
  }

  const whereSql = `WHERE ${conditions.join(' AND ')}`;
  const orderSql = SORT_CLAUSE[sort] || SORT_CLAUSE.newest;
  const offset = (page - 1) * limit;

  const countRes = await query(
    `SELECT COUNT(*) AS total
     FROM users u
     ${whereSql}`,
    params
  );
  const total = countRes.rows[0]?.total ?? 0;

  const listParams = [...params, limit, offset];
  const { rows } = await query(
    `SELECT
       u.id,
       u.name,
       u.institution_name,
       u.email,
       u.phone_wa,
       u.address,
       u.province,
       u.is_active,
       u.created_at,
       COUNT(o.id) AS orders_count,
       COALESCE(SUM(o.final_total), 0) AS total_spent
     FROM users u
     LEFT JOIN orders o
       ON o.customer_id = u.id
      AND o.order_status <> 'dibatalkan'
     ${whereSql}
     GROUP BY u.id
     ORDER BY ${orderSql}
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  return {
    items: rows,
    meta: buildMeta({ page, limit, total }),
  };
}

export async function createCustomer(input) {
  const email = input.email.trim().toLowerCase();

  const existing = await query('SELECT id FROM users WHERE lower(email) = $1', [email]);
  if (existing.rows.length > 0) {
    throw new AppError(409, 'CONFLICT', 'Email sudah terdaftar');
  }

  const hasPassword = Boolean(input.password);
  const temporaryPassword = hasPassword ? null : generateTemporaryPassword();
  const plainPassword = hasPassword ? input.password : temporaryPassword;
  const passwordHash = await bcrypt.hash(plainPassword, env.BCRYPT_ROUNDS);

  try {
    const { rows } = await query(
      `INSERT INTO users (name, email, password_hash, phone_wa, institution_name, address, province, role)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'customer')
       RETURNING id, name, institution_name, email, phone_wa, address, province, avatar_url, role, is_active, created_at`,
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

    const result = { customer: rows[0] };
    if (temporaryPassword) {
      result.temporary_password = temporaryPassword;
    }
    return result;
  } catch (err) {
    if (err?.code === '23505') {
      throw new AppError(409, 'CONFLICT', 'Email sudah terdaftar');
    }
    throw err;
  }
}

export async function getCustomerById(id) {
  const { rows } = await query(
    `SELECT
       u.id,
       u.name,
       u.institution_name,
       u.email,
       u.phone_wa,
       u.address,
       u.province,
       u.avatar_url,
       u.is_active,
       u.created_at,
       COUNT(o.id) AS orders_count,
       COALESCE(SUM(o.final_total), 0) AS total_spent,
       MAX(o.created_at) AS last_order_at
     FROM users u
     LEFT JOIN orders o
       ON o.customer_id = u.id
      AND o.order_status <> 'dibatalkan'
     WHERE u.id = $1 AND u.role = 'customer'
     GROUP BY u.id`,
    [id]
  );

  if (rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Pelanggan tidak ditemukan');
  }

  return rows[0];
}

export async function updateCustomer(id, input) {
  const existing = await query("SELECT id FROM users WHERE id = $1 AND role = 'customer'", [id]);
  if (existing.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Pelanggan tidak ditemukan');
  }

  const normalizedInput = { ...input };
  if (normalizedInput.email !== undefined) {
    normalizedInput.email = normalizedInput.email.trim().toLowerCase();
    const dup = await query('SELECT id FROM users WHERE lower(email) = $1 AND id <> $2', [
      normalizedInput.email,
      id,
    ]);
    if (dup.rows.length > 0) {
      throw new AppError(409, 'CONFLICT', 'Email sudah terdaftar');
    }
  }

  const sets = [];
  const params = [];
  for (const field of CUSTOMER_UPDATABLE_FIELDS) {
    if (normalizedInput[field] === undefined) {
      continue;
    }
    const value = CUSTOMER_NULLABLE_FIELDS.has(field)
      ? normalizeOptionalText(normalizedInput[field])
      : normalizedInput[field];
    params.push(value);
    sets.push(`${field} = $${params.length}`);
  }

  params.push(id);
  try {
    const { rows } = await query(
      `UPDATE users
       SET ${sets.join(', ')}
       WHERE id = $${params.length} AND role = 'customer'
       RETURNING id, name, institution_name, email, phone_wa, address, province, avatar_url, role, is_active, created_at, updated_at`,
      params
    );
    return rows[0];
  } catch (err) {
    if (err?.code === '23505') {
      throw new AppError(409, 'CONFLICT', 'Email sudah terdaftar');
    }
    throw err;
  }
}

const CUSTOMER_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CUSTOMER_PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;
const CUSTOMER_IMPORT_HEADERS = [
  'name',
  'email',
  'phone_wa',
  'institution_name',
  'address',
  'province',
  'is_active',
];

export function getCustomersImportTemplateCsv() {
  return buildCsvTemplate(CUSTOMER_IMPORT_HEADERS, [
    {
      name: 'Budi Santoso',
      email: 'budi.sman1@example.com',
      phone_wa: '081234567890',
      institution_name: 'SMAN 1 Semarang',
      address: 'Jl. Menteri Supeno No. 1, Semarang',
      province: 'Jawa Tengah',
      is_active: 'true',
    },
  ]);
}

function validateCustomerImportRow(rowNumber, values) {
  const name = pickColumn(values, ['name', 'nama', 'nama_lengkap', 'nama_pelanggan']);
  const emailRaw = pickColumn(values, ['email', 'alamat_email']);
  const phoneRaw = pickColumn(values, [
    'phone_wa',
    'no_wa',
    'whatsapp',
    'no_hp',
    'telepon',
    'phone',
  ]);
  const institutionName = pickColumn(values, [
    'institution_name',
    'instansi',
    'nama_instansi',
    'sekolah',
    'unit',
    'organisasi',
  ]);
  const address = pickColumn(values, ['address', 'alamat']);
  const province = pickColumn(values, ['province', 'provinsi']);
  const passwordRaw = pickColumn(values, ['password', 'kata_sandi']);
  const isActiveRaw = pickColumn(values, ['is_active', 'aktif', 'status']);

  if (!name || name.length < 2 || name.length > 120) {
    return { row: rowNumber, field: 'name', message: 'Nama pelanggan wajib diisi (2-120 karakter)' };
  }

  const email = emailRaw.trim().toLowerCase();
  if (!email || email.length > 150 || !CUSTOMER_EMAIL_REGEX.test(email)) {
    return { row: rowNumber, field: 'email', message: 'Format email tidak valid atau melebihi 150 karakter' };
  }

  const phoneWa = normalizeIndoPhoneCell(phoneRaw);
  if (!phoneWa) {
    return { row: rowNumber, field: 'phone_wa', message: 'Nomor WhatsApp Indonesia tidak valid' };
  }

  if (institutionName.length > 150) {
    return { row: rowNumber, field: 'institution_name', message: 'Nama instansi maksimal 150 karakter' };
  }
  if (address.length > 500) {
    return { row: rowNumber, field: 'address', message: 'Alamat maksimal 500 karakter' };
  }
  if (province.length > 100) {
    return { row: rowNumber, field: 'province', message: 'Provinsi maksimal 100 karakter' };
  }
  if (passwordRaw && !CUSTOMER_PASSWORD_REGEX.test(passwordRaw)) {
    return {
      row: rowNumber,
      field: 'password',
      message: 'Password minimal 8 karakter dan wajib mengandung huruf dan angka',
    };
  }

  const isActive = parseBooleanCell(isActiveRaw, true);
  if (isActive === null) {
    return { row: rowNumber, field: 'is_active', message: 'Nilai is_active harus true/false atau ya/tidak' };
  }

  return {
    data: {
      name,
      email,
      phone_wa: phoneWa,
      institution_name: institutionName || null,
      address: address || null,
      province: province || null,
      password: passwordRaw || null,
      is_active: isActive,
    },
  };
}

export async function importCustomers(rows, { mode = 'skip', dryRun = false } = {}) {
  const errors = [];
  const validEntries = [];
  const seenEmails = new Set();

  for (const { rowNumber, values } of rows) {
    const validated = validateCustomerImportRow(rowNumber, values);
    if (!validated.data) {
      errors.push(validated);
      continue;
    }

    if (seenEmails.has(validated.data.email)) {
      errors.push({
        row: rowNumber,
        field: 'email',
        message: `Email duplikat di dalam file (${validated.data.email})`,
      });
      continue;
    }

    seenEmails.add(validated.data.email);
    validEntries.push({ rowNumber, data: validated.data });
  }

  const existingByEmail = new Map();
  if (validEntries.length > 0) {
    const emails = validEntries.map((entry) => entry.data.email);
    const existingRes = await query(
      `SELECT id, lower(email) AS email, role
       FROM users
       WHERE lower(email) = ANY($1::text[])`,
      [emails]
    );
    for (const row of existingRes.rows) {
      existingByEmail.set(row.email, row);
    }
  }

  let created = 0;
  let updated = 0;
  let skipped = 0;
  const createdAccounts = [];

  for (const { rowNumber, data } of validEntries) {
    const existing = existingByEmail.get(data.email);
    if (existing) {
      if (existing.role !== 'customer') {
        errors.push({
          row: rowNumber,
          field: 'email',
          message: `Email ${data.email} terdaftar sebagai admin dan tidak dapat ditimpa`,
        });
        continue;
      }
      if (mode === 'skip') {
        skipped += 1;
        continue;
      }

      if (!dryRun) {
        await query(
          `UPDATE users
           SET
             name = $1,
             phone_wa = $2,
             institution_name = $3,
             address = $4,
             province = $5,
             is_active = $6
           WHERE id = $7 AND role = 'customer'`,
          [
            data.name,
            data.phone_wa,
            data.institution_name,
            data.address,
            data.province,
            data.is_active,
            existing.id,
          ]
        );
      }
      updated += 1;
      continue;
    }

    if (!dryRun) {
      const temporaryPassword = data.password ? null : generateTemporaryPassword();
      const plainPassword = data.password || temporaryPassword;
      const passwordHash = await bcrypt.hash(plainPassword, env.BCRYPT_ROUNDS);

      await query(
        `INSERT INTO users (name, email, password_hash, phone_wa, institution_name, address, province, role, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'customer', $8)`,
        [
          data.name,
          data.email,
          passwordHash,
          data.phone_wa,
          data.institution_name,
          data.address,
          data.province,
          data.is_active,
        ]
      );

      if (temporaryPassword) {
        createdAccounts.push({
          row: rowNumber,
          email: data.email,
          temporary_password: temporaryPassword,
        });
      }
    }
    created += 1;
  }

  return {
    entity: 'customers',
    mode,
    dry_run: dryRun,
    total_rows: rows.length,
    created,
    updated,
    skipped,
    failed: errors.length,
    errors,
    created_accounts: createdAccounts,
  };
}
