import { query } from '../../db/pool.js';

export async function getHealthStatus() {
  const time = new Date().toISOString();

  try {
    await query('SELECT 1');
    return { status: 'ok', database: 'up', time };
  } catch (_err) {
    return { status: 'error', database: 'down', time };
  }
}
