import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, withTransaction } from '../src/db/pool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../supabase/migrations');

async function runMigration() {
  const targetArg = process.argv[2] || '003_mvp_enhancements.sql';
  const safeName = path.basename(targetArg);
  const filePath = path.join(MIGRATIONS_DIR, safeName);
  const sql = await readFile(filePath, 'utf8');

  await withTransaction(async (client) => {
    await client.query(sql);
  });

  console.log(`Migrasi ${safeName} berhasil dijalankan.`);
  await pool.end();
}

runMigration().catch(async (err) => {
  console.error('Migrasi gagal:', err.message);
  await pool.end();
  process.exit(1);
});
