import { query } from '../../db/pool.js';
import { AppError } from '../../utils/AppError.js';
import { buildMeta } from '../../utils/pagination.js';
import { escapeLike } from '../../utils/sql.js';

const SORT_CLAUSE = {
  name: 'p.name ASC, p.id ASC',
  price_asc: 'p.base_price ASC NULLS LAST, p.name ASC',
  price_desc: 'p.base_price DESC NULLS LAST, p.name ASC',
  newest: 'p.created_at DESC, p.id DESC',
};

export function formatProductRow(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? null,
    base_price: row.base_price ?? null,
    default_material: row.default_material ?? null,
    default_size_info: row.default_size_info ?? null,
    image_url: row.image_url ?? null,
    is_available: row.is_available,
    category: {
      id: row.category_id,
      name: row.category_name,
      slug: row.category_slug,
    },
  };
}

export async function listProducts({ category, q, available, sort, page, limit }, user) {
  if (available === 'all' && user?.role !== 'admin') {
    throw new AppError(403, 'FORBIDDEN', 'Parameter available=all hanya untuk admin');
  }

  const conditions = [];
  const params = [];

  if (available !== 'all') {
    conditions.push('p.is_available = true');
  }

  if (category) {
    params.push(category);
    conditions.push(`c.slug = $${params.length}`);
  }

  if (q) {
    params.push(`%${escapeLike(q)}%`);
    const idx = params.length;
    conditions.push(`(p.name ILIKE $${idx} ESCAPE '\\' OR p.description ILIKE $${idx} ESCAPE '\\')`);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderSql = SORT_CLAUSE[sort] || SORT_CLAUSE.name;
  const offset = (page - 1) * limit;

  const countResult = await query(
    `SELECT COUNT(*) AS total
     FROM products p
     JOIN categories c ON c.id = p.category_id
     ${whereSql}`,
    params
  );
  const total = countResult.rows[0]?.total ?? 0;

  const listParams = [...params, limit, offset];
  const { rows } = await query(
    `SELECT
       p.id,
       p.name,
       p.description,
       p.base_price,
       p.default_material,
       p.default_size_info,
       p.image_url,
       p.is_available,
       c.id AS category_id,
       c.name AS category_name,
       c.slug AS category_slug
     FROM products p
     JOIN categories c ON c.id = p.category_id
     ${whereSql}
     ORDER BY ${orderSql}
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  return {
    items: rows.map(formatProductRow),
    meta: buildMeta({ page, limit, total }),
  };
}

const PRODUCT_NULLABLE_FIELDS = new Set([
  'description',
  'default_material',
  'default_size_info',
  'image_url',
]);
const PRODUCT_UPDATABLE_FIELDS = [
  'category_id',
  'name',
  'description',
  'base_price',
  'default_material',
  'default_size_info',
  'image_url',
  'is_available',
];

function normalizeOptionalText(value) {
  if (value === undefined) {
    return undefined;
  }
  if (value === null || value === '') {
    return null;
  }
  return value;
}

export async function getProductById(id) {
  const { rows } = await query(
    `SELECT
       p.id,
       p.name,
       p.description,
       p.base_price,
       p.default_material,
       p.default_size_info,
       p.image_url,
       p.is_available,
       c.id AS category_id,
       c.name AS category_name,
       c.slug AS category_slug
     FROM products p
     JOIN categories c ON c.id = p.category_id
     WHERE p.id = $1`,
    [id]
  );

  if (rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Produk tidak ditemukan');
  }

  return formatProductRow(rows[0]);
}

export async function createProduct(input) {
  const categoryRes = await query('SELECT id FROM categories WHERE id = $1', [input.category_id]);
  if (categoryRes.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Kategori tidak ditemukan');
  }

  const { rows } = await query(
    `INSERT INTO products (
       category_id,
       name,
       description,
       base_price,
       default_material,
       default_size_info,
       image_url,
       is_available
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [
      input.category_id,
      input.name,
      normalizeOptionalText(input.description) ?? null,
      input.base_price ?? null,
      normalizeOptionalText(input.default_material) ?? null,
      normalizeOptionalText(input.default_size_info) ?? null,
      normalizeOptionalText(input.image_url) ?? null,
      input.is_available ?? true,
    ]
  );

  return getProductById(rows[0].id);
}

export async function updateProduct(id, input) {
  const existing = await query('SELECT id FROM products WHERE id = $1', [id]);
  if (existing.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Produk tidak ditemukan');
  }

  if (input.category_id !== undefined) {
    const categoryRes = await query('SELECT id FROM categories WHERE id = $1', [input.category_id]);
    if (categoryRes.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Kategori tidak ditemukan');
    }
  }

  const sets = [];
  const params = [];
  for (const field of PRODUCT_UPDATABLE_FIELDS) {
    if (input[field] === undefined) {
      continue;
    }
    const value = PRODUCT_NULLABLE_FIELDS.has(field)
      ? normalizeOptionalText(input[field])
      : input[field];
    params.push(value);
    sets.push(`${field} = $${params.length}`);
  }

  params.push(id);
  await query(
    `UPDATE products
     SET ${sets.join(', ')}
     WHERE id = $${params.length}`,
    params
  );

  return getProductById(id);
}

export async function updateProductImage(id, imageUrl) {
  const existing = await query('SELECT id FROM products WHERE id = $1', [id]);
  if (existing.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Produk tidak ditemukan');
  }

  await query('UPDATE products SET image_url = $1 WHERE id = $2', [imageUrl, id]);
  return getProductById(id);
}

export async function deleteProduct(id) {
  const existing = await query('SELECT id FROM products WHERE id = $1', [id]);
  if (existing.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Produk tidak ditemukan');
  }

  // order_items.product_id uses ON DELETE SET NULL, so check order usage explicitly.
  const used = await query('SELECT id FROM order_items WHERE product_id = $1 LIMIT 1', [id]);
  if (used.rows.length > 0) {
    throw new AppError(
      409,
      'CONFLICT',
      'Produk tidak dapat dihapus karena sudah pernah dipesan; ubah is_available menjadi false untuk menyembunyikan'
    );
  }

  await query('DELETE FROM products WHERE id = $1', [id]);
}
