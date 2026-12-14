import { query } from '../../db/pool.js';
import { AppError } from '../../utils/AppError.js';
import { isHttpOrRelativeImageUrl } from '../../utils/imageUpload.js';
import { buildMeta } from '../../utils/pagination.js';
import {
  buildCsvTemplate,
  parseBooleanCell,
  parseDateCell,
  parseIntCell,
  pickColumn,
} from '../../utils/spreadsheetImport.js';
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

export function getTestimonialsImportTemplateCsv() {
  return buildCsvTemplate(
    [
      'author_name',
      'author_role',
      'institution_name',
      'rating',
      'content',
      'customer_email',
      'event_date',
      'is_published',
      'image_url',
    ],
    [
      {
        author_name: 'Siti Rahma',
        author_role: 'Pembina Drumband',
        institution_name: 'SMPN 2 Yogyakarta',
        rating: 5,
        content: 'Kostum pasukan dan alat musik rapi, pengiriman tepat waktu.',
        customer_email: '',
        event_date: '2026-11-15',
        is_published: 'true',
        image_url: '',
      },
    ]
  );
}

export async function importTestimonials(rows, { mode = 'skip', dryRun = false } = {}) {
  const { rows: customerRows } = await query(
    "SELECT id, lower(email) AS email FROM users WHERE role = 'customer'"
  );
  const customerById = new Map(customerRows.map((c) => [c.id, c.id]));
  const customerByEmail = new Map(customerRows.map((c) => [c.email, c.id]));

  const errors = [];
  const validEntries = [];
  const seenKeys = new Set();

  for (const { rowNumber, values } of rows) {
    const authorName = pickColumn(values, ['author_name', 'nama', 'penulis', 'nama_penulis']);
    if (!authorName || authorName.length < 2 || authorName.length > 120) {
      errors.push({
        row: rowNumber,
        field: 'author_name',
        message: 'Nama penulis testimoni wajib diisi (2-120 karakter)',
      });
      continue;
    }

    const content = pickColumn(values, ['content', 'isi', 'testimoni', 'ulasan', 'komentar']);
    if (!content || content.length < 5 || content.length > 1500) {
      errors.push({
        row: rowNumber,
        field: 'content',
        message: 'Isi testimoni wajib diisi (5-1500 karakter)',
      });
      continue;
    }

    const customerRef = pickColumn(values, ['customer_email', 'email_pelanggan', 'customer_id']);
    let customerId = null;
    if (customerRef) {
      if (/^\d+$/.test(customerRef)) {
        customerId = customerById.get(Number.parseInt(customerRef, 10)) ?? null;
      } else {
        customerId = customerByEmail.get(customerRef.trim().toLowerCase()) ?? null;
      }
      if (!customerId) {
        errors.push({
          row: rowNumber,
          field: 'customer_email',
          message: `Pelanggan "${customerRef}" tidak ditemukan`,
        });
        continue;
      }
    }

    const authorRole = pickColumn(values, ['author_role', 'jabatan', 'peran']);
    const institutionName = pickColumn(values, [
      'institution_name',
      'instansi',
      'sekolah',
      'organisasi',
    ]);
    if (authorRole.length > 120 || institutionName.length > 150) {
      errors.push({
        row: rowNumber,
        field: 'institution_name',
        message: 'Jabatan maksimal 120 karakter dan instansi maksimal 150 karakter',
      });
      continue;
    }

    const ratingRaw = pickColumn(values, ['rating', 'nilai', 'bintang']);
    const parsedRating = ratingRaw ? parseIntCell(ratingRaw) : 5;
    if (Number.isNaN(parsedRating) || parsedRating < 1 || parsedRating > 5) {
      errors.push({
        row: rowNumber,
        field: 'rating',
        message: 'Rating harus bilangan bulat 1 sampai 5',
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

    const eventDateRaw = pickColumn(values, ['event_date', 'tanggal', 'tanggal_acara']);
    const eventDate = parseDateCell(eventDateRaw);
    if (eventDate === false) {
      errors.push({
        row: rowNumber,
        field: 'event_date',
        message: 'Format tanggal acara tidak valid (gunakan YYYY-MM-DD)',
      });
      continue;
    }

    const isPublished = parseBooleanCell(
      pickColumn(values, ['is_published', 'tampil', 'publish', 'dipublikasikan']),
      true
    );
    if (isPublished === null) {
      errors.push({
        row: rowNumber,
        field: 'is_published',
        message: 'Nilai is_published harus true/false atau ya/tidak',
      });
      continue;
    }

    const dedupKey = `${authorName.toLowerCase()}::${content.trim().toLowerCase()}`;
    if (seenKeys.has(dedupKey)) {
      errors.push({
        row: rowNumber,
        field: 'author_name',
        message: `Testimoni duplikat di dalam file (${authorName})`,
      });
      continue;
    }

    seenKeys.add(dedupKey);
    validEntries.push({
      dedupKey,
      data: {
        customer_id: customerId,
        author_name: authorName,
        author_role: authorRole || null,
        institution_name: institutionName || null,
        rating: parsedRating,
        content,
        image_url: imageUrl || null,
        event_date: eventDate,
        is_published: isPublished,
      },
    });
  }

  const existingByKey = new Map();
  if (validEntries.length > 0) {
    const existingRes = await query(
      'SELECT id, lower(author_name) AS lower_author, lower(trim(content)) AS lower_content FROM testimonials'
    );
    for (const row of existingRes.rows) {
      existingByKey.set(`${row.lower_author}::${row.lower_content}`, row);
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
          `UPDATE testimonials
           SET
             customer_id = COALESCE($1, customer_id),
             author_role = $2,
             institution_name = $3,
             rating = $4,
             image_url = COALESCE($5, image_url),
             event_date = $6,
             is_published = $7
           WHERE id = $8`,
          [
            data.customer_id,
            data.author_role,
            data.institution_name,
            data.rating,
            data.image_url,
            data.event_date,
            data.is_published,
            existing.id,
          ]
        );
      }
      updated += 1;
      continue;
    }

    if (!dryRun) {
      await query(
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
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          data.customer_id,
          data.author_name,
          data.author_role,
          data.institution_name,
          data.rating,
          data.content,
          data.image_url,
          data.event_date,
          data.is_published,
        ]
      );
    }
    created += 1;
  }

  return {
    entity: 'testimonials',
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
