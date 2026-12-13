import { query } from '../../db/pool.js';
import { AppError } from '../../utils/AppError.js';
import { buildMeta } from '../../utils/pagination.js';
import { escapeLike } from '../../utils/sql.js';

const TESTIMONIAL_SELECT = `
  id,
  customer_id,
  author_name,
  author_role,
  institution_name,
  rating,
  content,
  image_url,
  event_date,
  is_published,
  created_at
`;

const NULLABLE_FIELDS = new Set([
  'customer_id',
  'author_role',
  'institution_name',
  'rating',
  'image_url',
  'event_date',
]);

const UPDATABLE_FIELDS = [
  'customer_id',
  'author_name',
  'author_role',
  'institution_name',
  'rating',
  'content',
  'image_url',
  'event_date',
  'is_published',
];

function normalizeOptionalValue(value) {
  if (value === undefined) {
    return undefined;
  }
  if (value === null || value === '') {
    return null;
  }
  return value;
}

async function ensureCustomerExistsIfPresent(customerId) {
  if (!customerId) {
    return;
  }
  const res = await query("SELECT id FROM users WHERE id = $1 AND role = 'customer'", [
    customerId,
  ]);
  if (res.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Pelanggan tidak ditemukan');
  }
}

export async function listPublishedTestimonials({ limit }) {
  const { rows } = await query(
    `SELECT
       id,
       author_name,
       author_role,
       institution_name,
       rating,
       content,
       image_url,
       event_date,
       created_at
     FROM testimonials
     WHERE is_published = true
     ORDER BY created_at DESC, id DESC
     LIMIT $1`,
    [limit]
  );
  return rows;
}

export async function listAdminTestimonials({ q, is_published, page, limit }) {
  const conditions = [];
  const params = [];

  if (is_published !== undefined) {
    params.push(is_published);
    conditions.push(`is_published = $${params.length}`);
  }

  if (q) {
    params.push(`%${escapeLike(q)}%`);
    const idx = params.length;
    conditions.push(
      `(author_name ILIKE $${idx} ESCAPE '\\' OR COALESCE(institution_name, '') ILIKE $${idx} ESCAPE '\\' OR content ILIKE $${idx} ESCAPE '\\')`
    );
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const offset = (page - 1) * limit;

  const countRes = await query(`SELECT COUNT(*) AS total FROM testimonials ${whereSql}`, params);
  const total = countRes.rows[0]?.total ?? 0;

  const listParams = [...params, limit, offset];
  const { rows } = await query(
    `SELECT ${TESTIMONIAL_SELECT}
     FROM testimonials
     ${whereSql}
     ORDER BY created_at DESC, id DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  return {
    items: rows,
    meta: buildMeta({ page, limit, total }),
  };
}

export async function createTestimonial(input) {
  await ensureCustomerExistsIfPresent(input.customer_id);

  const { rows } = await query(
    `INSERT INTO testimonials (
       customer_id,
       author_name,
       author_role,
       institution_name,
       rating,
       content,
       image_url,
       event_date,
       is_published
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING ${TESTIMONIAL_SELECT}`,
    [
      normalizeOptionalValue(input.customer_id) ?? null,
      input.author_name,
      normalizeOptionalValue(input.author_role) ?? null,
      normalizeOptionalValue(input.institution_name) ?? null,
      input.rating ?? 5,
      input.content,
      normalizeOptionalValue(input.image_url) ?? null,
      normalizeOptionalValue(input.event_date) ?? null,
      input.is_published ?? true,
    ]
  );

  return rows[0];
}

export async function updateTestimonial(id, input) {
  const existing = await query('SELECT id FROM testimonials WHERE id = $1', [id]);
  if (existing.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Testimoni tidak ditemukan');
  }

  if (input.customer_id) {
    await ensureCustomerExistsIfPresent(input.customer_id);
  }

  const sets = [];
  const params = [];

  for (const field of UPDATABLE_FIELDS) {
    if (input[field] === undefined) {
      continue;
    }
    const value = NULLABLE_FIELDS.has(field) ? normalizeOptionalValue(input[field]) : input[field];
    params.push(value);
    sets.push(`${field} = $${params.length}`);
  }

  params.push(id);
  const { rows } = await query(
    `UPDATE testimonials
     SET ${sets.join(', ')}
     WHERE id = $${params.length}
     RETURNING ${TESTIMONIAL_SELECT}`,
    params
  );

  return rows[0];
}

export async function deleteTestimonial(id) {
  const { rows } = await query('DELETE FROM testimonials WHERE id = $1 RETURNING id', [id]);
  if (rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Testimoni tidak ditemukan');
  }
}

export async function updateTestimonialImage(id, imageUrl) {
  const existing = await query('SELECT id FROM testimonials WHERE id = $1', [id]);
  if (existing.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Testimoni tidak ditemukan');
  }

  const { rows } = await query(
    `UPDATE testimonials
     SET image_url = $1
     WHERE id = $2
     RETURNING ${TESTIMONIAL_SELECT}`,
    [imageUrl, id]
  );

  return rows[0];
}
