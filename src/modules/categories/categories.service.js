import { query } from '../../db/pool.js';
import { AppError } from '../../utils/AppError.js';

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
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

export async function listCategories() {
  const { rows } = await query(
    `SELECT id, name, slug, description
     FROM categories
     ORDER BY name ASC, id ASC`
  );
  return rows;
}

export async function createCategory(input) {
  const resolvedSlug = input.slug ? input.slug.trim().toLowerCase() : slugify(input.name);
  if (!resolvedSlug) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validasi gagal', {
      errors: [{ field: 'slug', message: 'Slug kategori tidak valid' }],
    });
  }

  const existing = await query('SELECT id FROM categories WHERE slug = $1', [resolvedSlug]);
  if (existing.rows.length > 0) {
    throw new AppError(409, 'CONFLICT', 'Slug kategori sudah digunakan');
  }

  try {
    const { rows } = await query(
      `INSERT INTO categories (name, slug, description)
       VALUES ($1, $2, $3)
       RETURNING id, name, slug, description, created_at`,
      [input.name, resolvedSlug, normalizeOptionalText(input.description) ?? null]
    );
    return rows[0];
  } catch (err) {
    if (err?.code === '23505') {
      throw new AppError(409, 'CONFLICT', 'Slug kategori sudah digunakan');
    }
    throw err;
  }
}

export async function updateCategory(id, input) {
  const existing = await query('SELECT id, name, slug FROM categories WHERE id = $1', [id]);
  if (existing.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Kategori tidak ditemukan');
  }

  const sets = [];
  const params = [];

  if (input.name !== undefined) {
    params.push(input.name);
    sets.push(`name = $${params.length}`);
  }

  if (input.slug !== undefined) {
    const resolvedSlug = input.slug
      ? input.slug.trim().toLowerCase()
      : slugify(input.name ?? existing.rows[0].name);
    if (!resolvedSlug) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Validasi gagal', {
        errors: [{ field: 'slug', message: 'Slug kategori tidak valid' }],
      });
    }

    const dup = await query('SELECT id FROM categories WHERE slug = $1 AND id <> $2', [
      resolvedSlug,
      id,
    ]);
    if (dup.rows.length > 0) {
      throw new AppError(409, 'CONFLICT', 'Slug kategori sudah digunakan');
    }

    params.push(resolvedSlug);
    sets.push(`slug = $${params.length}`);
  }

  if (input.description !== undefined) {
    params.push(normalizeOptionalText(input.description));
    sets.push(`description = $${params.length}`);
  }

  params.push(id);
  try {
    const { rows } = await query(
      `UPDATE categories
       SET ${sets.join(', ')}
       WHERE id = $${params.length}
       RETURNING id, name, slug, description, created_at`,
      params
    );
    return rows[0];
  } catch (err) {
    if (err?.code === '23505') {
      throw new AppError(409, 'CONFLICT', 'Slug kategori sudah digunakan');
    }
    throw err;
  }
}

export async function deleteCategory(id) {
  const existing = await query('SELECT id FROM categories WHERE id = $1', [id]);
  if (existing.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Kategori tidak ditemukan');
  }

  const used = await query('SELECT id FROM products WHERE category_id = $1 LIMIT 1', [id]);
  if (used.rows.length > 0) {
    throw new AppError(409, 'CONFLICT', 'Kategori tidak dapat dihapus karena masih memiliki produk');
  }

  try {
    await query('DELETE FROM categories WHERE id = $1', [id]);
  } catch (err) {
    if (err?.code === '23503') {
      throw new AppError(
        409,
        'CONFLICT',
        'Kategori tidak dapat dihapus karena masih memiliki produk'
      );
    }
    throw err;
  }
}
