import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { env } from '../src/config/env.js';
import { pool, withTransaction } from '../src/db/pool.js';
import { detectImageMime } from '../src/utils/imageUpload.js';
import { STORAGE_PUBLIC_BASE } from './seedData.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ASSETS_DIR =
  process.env.MEDIA_ASSETS_DIR || path.resolve(__dirname, '../../FE_MARCHINGPOSE/public');

const PRODUCT_MEDIA = [
  {
    name: 'Snare Drum 14"',
    src: 'products/snappy snare.webp',
    objectPath: 'products/snare-drum-14.webp',
  },
  {
    name: 'Bass Drum 24"',
    src: 'products/bass drum.jpeg',
    objectPath: 'products/bass-drum-24.jpg',
  },
  {
    name: 'Tenor Drum Quarto',
    src: 'products/tenordrum.png',
    objectPath: 'products/tenor-drum-quarto.png',
  },
  {
    name: 'Cymbal Marching 16"',
    src: 'products/Cymbals.png',
    objectPath: 'products/cymbal-marching-16.png',
  },
  {
    name: 'Bell Lyra Standar',
    src: 'products/marching bell.webp',
    objectPath: 'products/bell-lyra-standar.webp',
  },
  {
    name: 'Melodika Marching',
    src: 'products/pianika.jpeg',
    objectPath: 'products/melodika-marching.jpg',
  },
  {
    name: 'Seragam Pasukan Drumband',
    src: 'costumes/seragam-pasukan-drumband.jpg',
    objectPath: 'products/seragam-pasukan-drumband.jpg',
  },
  {
    name: 'Kostum Mayoret Custom',
    src: 'costumes/kostum-mayoret-merahputih.jpg',
    objectPath: 'products/kostum-mayoret-custom.jpg',
  },
  {
    name: 'Topi Shako & Bulu',
    src: 'costumes/topi-shako-pasukan.jpg',
    objectPath: 'products/topi-shako-bulu.jpg',
  },
  {
    name: 'Sepatu Marching Band',
    src: 'costumes/sepatu-boots-mayoret.jpg',
    objectPath: 'products/sepatu-marching-band.jpg',
  },
  {
    name: 'Stik Snare Maple',
    src: 'products/stick drumband.jpeg',
    objectPath: 'products/stik-snare-maple.jpg',
  },
  {
    name: 'Harness Aluminium',
    src: 'products/harness.jpeg',
    objectPath: 'products/harness-aluminium.jpg',
  },
  {
    name: 'Head Snare Drum 14"',
    src: 'products/drum head.jpeg',
    objectPath: 'products/head-snare-drum-14.jpg',
  },
];

const TESTIMONIAL_MEDIA = [
  {
    institution: 'TK ABA Karanganyar',
    src: 'testimonials/testi-aba-karanganyar.jpg',
    objectPath: 'testimonials/testi-aba-karanganyar.jpg',
  },
  {
    institution: 'Kejuaraan Drumband Tingkat Pelajar DIY',
    src: 'testimonials/testi-kejuaraan-arena.jpg',
    objectPath: 'testimonials/testi-kejuaraan-arena.jpg',
  },
  {
    institution: 'Pelanggan Setia Workshop Marching Pose Jogja',
    src: 'testimonials/testi-marchingpose-konsumen.jpg',
    objectPath: 'testimonials/testi-marchingpose-konsumen.jpg',
  },
  {
    institution: 'Kontingen Parade FYBI (Federasi Youth Band Indonesia)',
    src: 'testimonials/testi-parade-fybi.jpg',
    objectPath: 'testimonials/testi-parade-fybi.jpg',
  },
  {
    institution: 'Kontingen Drumband Cilik Kejuaraan KORMI / IDCA',
    src: 'testimonials/testi-arena-biru.jpg',
    objectPath: 'testimonials/testi-arena-biru.jpg',
  },
  {
    institution: 'Kontingen TK Annur Yogyakarta',
    src: 'testimonials/testi-tk-annur.jpg',
    objectPath: 'testimonials/testi-tk-annur.jpg',
  },
];

const AVATAR_PALETTES = [
  { bg: [185, 28, 28], fg: [254, 242, 242], path: 'avatars/customer-avatar-01.png' },
  { bg: [25, 57, 99], fg: [239, 246, 255], path: 'avatars/customer-avatar-02.png' },
  { bg: [153, 101, 21], fg: [255, 251, 235], path: 'avatars/customer-avatar-03.png' },
  { bg: [4, 120, 87], fg: [236, 253, 245], path: 'avatars/customer-avatar-04.png' },
  { bg: [51, 65, 85], fg: [248, 250, 252], path: 'avatars/customer-avatar-05.png' },
  { bg: [29, 78, 216], fg: [239, 246, 255], path: 'avatars/customer-avatar-06.png' },
];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createAvatarPng(bgRgb, fgRgb, size = 128) {
  const stride = size * 3 + 1;
  const raw = Buffer.alloc(stride * size);
  const cx = size / 2;
  const headY = size * 0.36;
  const headR = size * 0.16;
  const bodyY = size * 0.88;
  const bodyRx = size * 0.31;
  const bodyRy = size * 0.28;

  for (let y = 0; y < size; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    for (let x = 0; x < size; x += 1) {
      const dxHead = x - cx;
      const dyHead = y - headY;
      const inHead = dxHead * dxHead + dyHead * dyHead <= headR * headR;

      const normBx = (x - cx) / bodyRx;
      const normBy = (y - bodyY) / bodyRy;
      const inShoulders = normBx * normBx + normBy * normBy <= 1;

      const rgb = inHead || inShoulders ? fgRgb : bgRgb;
      const offset = rowStart + 1 + x * 3;
      raw[offset] = rgb[0];
      raw[offset + 1] = rgb[1];
      raw[offset + 2] = rgb[2];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function buildAuthHeaders(key) {
  const headers = { apikey: key };
  if (!String(key).startsWith('sb_')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

async function ensureBucket(baseUrl, bucketName, key) {
  const res = await fetch(`${baseUrl}/storage/v1/bucket`, {
    method: 'POST',
    headers: {
      ...buildAuthHeaders(key),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      id: bucketName,
      name: bucketName,
      public: true,
      file_size_limit: 4 * 1024 * 1024,
      allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'],
    }),
  });
  if (!res.ok && res.status !== 409) {
    const body = await res.text().catch(() => '');
    if (!/BucketAlreadyExists|already exists/i.test(body)) {
      throw new Error(`Gagal menyiapkan bucket (${res.status}): ${body}`);
    }
  }
}

async function uploadBuffer(baseUrl, bucketName, key, objectPath, buffer) {
  const mime = detectImageMime(buffer);
  if (!mime) {
    throw new Error(`Format gambar tidak valid untuk ${objectPath}`);
  }
  const encodedBucket = encodeURIComponent(bucketName);
  const uploadUrl = `${baseUrl}/storage/v1/object/${encodedBucket}/${objectPath}`;
  const res = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      ...buildAuthHeaders(key),
      'x-upsert': 'true',
      'Content-Type': mime,
    },
    body: buffer,
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Upload gagal untuk ${objectPath} (${res.status}): ${errText}`);
  }
  return `${baseUrl}/storage/v1/object/public/${encodedBucket}/${objectPath}`;
}

async function runSeedMedia() {
  if (!env.SUPABASE_URL || !env.supabaseStorageKey) {
    throw new Error('SUPABASE_URL dan SUPABASE_SECRET_KEY wajib diisi di environment');
  }

  const baseUrl = env.SUPABASE_URL.replace(/\/+$/, '');
  const bucketName = env.SUPABASE_STORAGE_BUCKET || 'marching-pose-media';
  await ensureBucket(baseUrl, bucketName, env.supabaseStorageKey);

  const summary = {
    files_uploaded: 0,
    products_updated: 0,
    testimonials_updated: 0,
    users_updated: 0,
    bucket: bucketName,
  };

  const productUrls = new Map();
  for (const item of PRODUCT_MEDIA) {
    const buf = await readFile(path.join(DEFAULT_ASSETS_DIR, item.src));
    const url = await uploadBuffer(baseUrl, bucketName, env.supabaseStorageKey, item.objectPath, buf);
    productUrls.set(item.name, url);
    summary.files_uploaded += 1;
  }

  const testimonialUrls = new Map();
  for (const item of TESTIMONIAL_MEDIA) {
    const buf = await readFile(path.join(DEFAULT_ASSETS_DIR, item.src));
    const url = await uploadBuffer(baseUrl, bucketName, env.supabaseStorageKey, item.objectPath, buf);
    testimonialUrls.set(item.institution, url);
    summary.files_uploaded += 1;
  }

  const ownerLogoBuf = await readFile(path.join(DEFAULT_ASSETS_DIR, 'logo.jpg'));
  const ownerAvatarUrl = await uploadBuffer(
    baseUrl,
    bucketName,
    env.supabaseStorageKey,
    'avatars/owner-marching-pose.jpg',
    ownerLogoBuf
  );
  summary.files_uploaded += 1;

  const customerAvatarUrls = [];
  for (const palette of AVATAR_PALETTES) {
    const pngBuf = createAvatarPng(palette.bg, palette.fg);
    const url = await uploadBuffer(
      baseUrl,
      bucketName,
      env.supabaseStorageKey,
      palette.path,
      pngBuf
    );
    customerAvatarUrls.push(url);
    summary.files_uploaded += 1;
  }

  await withTransaction(async (client) => {
    for (const [name, url] of productUrls.entries()) {
      const upd = await client.query(
        'UPDATE products SET image_url = $1 WHERE name = $2 RETURNING id',
        [url, name]
      );
      summary.products_updated += upd.rowCount;
    }

    for (const [institution, url] of testimonialUrls.entries()) {
      const upd = await client.query(
        'UPDATE testimonials SET image_url = $1 WHERE institution_name = $2 RETURNING id',
        [url, institution]
      );
      summary.testimonials_updated += upd.rowCount;
    }

    const adminUpd = await client.query(
      "UPDATE users SET avatar_url = $1 WHERE role = 'admin' RETURNING id",
      [ownerAvatarUrl]
    );
    summary.users_updated += adminUpd.rowCount;

    const { rows: customerRows } = await client.query(
      "SELECT id, email, avatar_url FROM users WHERE role = 'customer' ORDER BY id ASC"
    );
    for (let i = 0; i < customerRows.length; i += 1) {
      const cust = customerRows[i];
      if (
        !cust.avatar_url ||
        cust.avatar_url.startsWith(`${STORAGE_PUBLIC_BASE}/avatars/`) ||
        cust.email.endsWith('@example.test')
      ) {
        const avatarUrl = customerAvatarUrls[i % customerAvatarUrls.length];
        await client.query('UPDATE users SET avatar_url = $1 WHERE id = $2', [avatarUrl, cust.id]);
        summary.users_updated += 1;
      }
    }
  });

  console.log('Seed media selesai:', JSON.stringify(summary));
  await pool.end();
}

runSeedMedia().catch(async (err) => {
  console.error('Seed media gagal:', err.message);
  await pool.end();
  process.exit(1);
});
