import { query } from '../../db/pool.js';

export async function listPublishedTestimonials({ limit }) {
  const { rows } = await query(
    `SELECT id, author_name, institution_name, rating, content, created_at
     FROM testimonials
     WHERE is_published = true
     ORDER BY created_at DESC, id DESC
     LIMIT $1`,
    [limit]
  );
  return rows;
}
