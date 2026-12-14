import { query } from '../../db/pool.js';
import { AppError } from '../../utils/AppError.js';
import { isHttpOrRelativeImageUrl } from '../../utils/imageUpload.js';
import { buildMeta } from '../../utils/pagination.js';
import {
  buildCsvTemplate,
  parseBooleanCell,
  parseMoneyCell,
  pickColumn,
} from '../../utils/spreadsheetImport.js';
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

export function getProductsImportTemplateCsv() {
  return buildCsvTemplate(
    [
      'category',
      'name',
      'description',
      'base_price',
      'default_material',
      'default_size_info',
      'image_url',
      'is_available',
    ],
    [
      {
        category: 'alat-musik',
        name: 'Marching Bell 27 Keys',
        description: 'Glockenspiel marching aluminium ringan dengan carrier',
        base_price: 1650000,
        default_material: 'Aluminium alloy & rangka besi',
        default_size_info: '27 nada standar kompetisi',
        image_url: '',
        is_available: 'true',
      },
    ]
  );
}

function resolveCategoryLookup(categoryRaw, categoriesById, categoriesBySlug, categoriesByName) {
  const cleaned = String(categoryRaw ?? '').trim();
  if (!cleaned) {
    return null;
  }
  if (/^\d+$/.test(cleaned)) {
    const byId = categoriesById.get(Number.parseInt(cleaned, 10));
    if (byId) {
      return byId;
    }
  }
  const lower = cleaned.toLowerCase();
  return categoriesBySlug.get(lower) || categoriesByName.get(lower) || null;
}

export async function importProducts(rows, { mode = 'skip', dryRun = false } = {}) {
  const { rows: categoryRows } = await query('SELECT id, name, slug FROM categories');
  const categoriesById = new Map(categoryRows.map((c) => [c.id, c]));
  const categoriesBySlug = new Map(categoryRows.map((c) => [c.slug.toLowerCase(), c]));
  const categoriesByName = new Map(categoryRows.map((c) => [c.name.trim().toLowerCase(), c]));

  const errors = [];
  const validEntries = [];
  const seenKeys = new Set();

  for (const { rowNumber, values } of rows) {
    const categoryRaw = pickColumn(values, [
      'category',
      'category_slug',
      'category_name',
      'category_id',
      'kategori',
    ]);
    const matchedCategory = resolveCategoryLookup(
      categoryRaw,
      categoriesById,
      categoriesBySlug,
      categoriesByName
    );
    if (!matchedCategory) {
      errors.push({
        row: rowNumber,
        field: 'category',
        message: `Kategori "${categoryRaw || '(kosong)'}" tidak ditemukan (gunakan slug, nama, atau ID kategori)`,
      });
      continue;
    }

    const name = pickColumn(values, ['name', 'nama', 'nama_produk']);
    if (!name || name.length < 2 || name.length > 150) {
      errors.push({
        row: rowNumber,
        field: 'name',
        message: 'Nama produk wajib diisi (2-150 karakter)',
      });
      continue;
    }

    const description = pickColumn(values, ['description', 'deskripsi']);
    if (description.length > 2000) {
      errors.push({
        row: rowNumber,
        field: 'description',
        message: 'Deskripsi produk maksimal 2000 karakter',
      });
      continue;
    }

    const basePriceRaw = pickColumn(values, ['base_price', 'harga', 'harga_dasar', 'price']);
    const basePrice = parseMoneyCell(basePriceRaw);
    if (Number.isNaN(basePrice)) {
      errors.push({
        row: rowNumber,
        field: 'base_price',
        message: 'Harga dasar tidak valid (harus angka >= 0)',
      });
      continue;
    }

    const defaultMaterial = pickColumn(values, ['default_material', 'bahan', 'material']);
    const defaultSizeInfo = pickColumn(values, ['default_size_info', 'ukuran', 'size']);
    if (defaultMaterial.length > 120 || defaultSizeInfo.length > 120) {
      errors.push({
        row: rowNumber,
        field: 'default_material',
        message: 'Bahan dan ukuran maksimal 120 karakter',
      });
      continue;
    }

    const imageUrl = pickColumn(values, ['image_url', 'foto', 'gambar']);
    if (imageUrl && !isHttpOrRelativeImageUrl(imageUrl)) {
      errors.push({
        row: rowNumber,
        field: 'image_url',
        message: 'Format image_url harus http(s) atau path diawali "/"',
      });
      continue;
    }

    const isAvailable = parseBooleanCell(
      pickColumn(values, ['is_available', 'tersedia', 'aktif', 'available']),
      true
    );
    if (isAvailable === null) {
      errors.push({
        row: rowNumber,
        field: 'is_available',
        message: 'Nilai is_available harus true/false atau ya/tidak',
      });
      continue;
    }

    const dedupKey = `${matchedCategory.id}::${name.toLowerCase()}`;
    if (seenKeys.has(dedupKey)) {
      errors.push({
        row: rowNumber,
        field: 'name',
        message: `Produk duplikat dalam file (${name})`,
      });
      continue;
    }

    seenKeys.add(dedupKey);
    validEntries.push({
      dedupKey,
      data: {
        category_id: matchedCategory.id,
        name,
        description: description || null,
        base_price: basePrice,
        default_material: defaultMaterial || null,
        default_size_info: defaultSizeInfo || null,
        image_url: imageUrl || null,
        is_available: isAvailable,
      },
    });
  }

  const existingByKey = new Map();
  if (validEntries.length > 0) {
    const existingRes = await query('SELECT id, category_id, lower(name) AS lower_name FROM products');
    for (const row of existingRes.rows) {
      existingByKey.set(`${row.category_id}::${row.lower_name}`, row);
    }
  }

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const { dedupKey, data } of validEntries) {
    const existing = existingByKey.get(dedupKey);
    if (existing) {
      if (mode === 'skip') {
        skipped += 1;
        continue;
      }
      if (!dryRun) {
        await query(
          `UPDATE products
           SET
             name = $1,
             description = $2,
             base_price = $3,
             default_material = $4,
             default_size_info = $5,
             image_url = COALESCE($6, image_url),
             is_available = $7
           WHERE id = $8`,
          [
            data.name,
            data.description,
            data.base_price,
            data.default_material,
            data.default_size_info,
            data.image_url,
            data.is_available,
            existing.id,
          ]
        );
      }
      updated += 1;
      continue;
    }

    if (!dryRun) {
      await query(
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
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          data.category_id,
          data.name,
          data.description,
          data.base_price,
          data.default_material,
          data.default_size_info,
          data.image_url,
          data.is_available,
        ]
      );
    }
    created += 1;
  }

  return {
    entity: 'products',
    mode,
    dry_run: dryRun,
    total_rows: rows.length,
    created,
    updated,
    skipped,
    failed: errors.length,
    errors,
  };
}
