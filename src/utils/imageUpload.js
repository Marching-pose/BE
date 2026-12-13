import crypto from 'node:crypto';
import express from 'express';
import { env } from '../config/env.js';
import { AppError } from './AppError.js';

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const uploadBodyParsers = [
  express.raw({ type: 'multipart/form-data', limit: '4.5mb' }),
];

export function hasSupabaseStorage() {
  return Boolean(env.SUPABASE_URL && env.supabaseStorageKey);
}

export function isHttpOrRelativeImageUrl(value) {
  if (typeof value !== 'string') {
    return false;
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 1000) {
    return false;
  }
  if (trimmed.startsWith('/')) {
    return trimmed.length <= 500 && !/[\s\r\n\0]/.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateImageUrl(value, helpers) {
  if (value === undefined || value === null || value === '') {
    return value;
  }
  const trimmed = String(value).trim();
  if (isHttpOrRelativeImageUrl(trimmed)) {
    return trimmed;
  }
  return helpers.message(
    'Format URL gambar harus http(s) atau path diawali "/" (maksimal 1000 karakter)'
  );
}

export function detectImageMime(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function assertImageBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'File foto tidak boleh kosong');
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Ukuran file foto melebihi batas maksimum 4 MB');
  }

  const mime = detectImageMime(buffer);
  if (!mime) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Format file foto harus JPG, PNG, atau WebP');
  }
  return mime;
}

export async function parseUploadedImage(req, { fieldNames = ['file', 'image', 'avatar'] } = {}) {
  const contentType = String(req.headers['content-type'] || '').toLowerCase();

  if (!contentType.startsWith('multipart/form-data')) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Unggah file foto menggunakan multipart/form-data (format JPG, PNG, atau WebP, maks 4 MB)'
    );
  }

  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'File foto wajib dipilih dan diunggah');
  }

  let formData;
  try {
    formData = await new Response(req.body, {
      headers: { 'content-type': req.headers['content-type'] },
    }).formData();
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', 'Payload multipart/form-data tidak valid');
  }

  let fileEntry = null;
  for (const key of fieldNames) {
    const candidate = formData.get(key);
    if (candidate && typeof candidate.arrayBuffer === 'function') {
      fileEntry = candidate;
      break;
    }
  }

  if (!fileEntry) {
    for (const [, value] of formData.entries()) {
      if (value && typeof value.arrayBuffer === 'function') {
        fileEntry = value;
        break;
      }
    }
  }

  if (!fileEntry) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Field file foto tidak ditemukan pada form-data');
  }

  const buffer = Buffer.from(await fileEntry.arrayBuffer());
  const mime = assertImageBuffer(buffer);
  return { buffer, mime };
}

function buildSupabaseAuthHeaders(key) {
  const headers = { apikey: key };
  if (!String(key).startsWith('sb_')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

async function uploadObjectToSupabase(uploadUrl, key, mime, buffer) {
  return fetch(uploadUrl, {
    method: 'POST',
    headers: {
      ...buildSupabaseAuthHeaders(key),
      'x-upsert': 'true',
      'Content-Type': mime,
    },
    body: buffer,
  });
}

async function ensurePublicBucket(baseUrl, bucketName, key) {
  const res = await fetch(`${baseUrl}/storage/v1/bucket`, {
    method: 'POST',
    headers: {
      ...buildSupabaseAuthHeaders(key),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      id: bucketName,
      name: bucketName,
      public: true,
      file_size_limit: MAX_IMAGE_BYTES,
      allowed_mime_types: ALLOWED_MIME_TYPES,
    }),
  });

  if (!res.ok && res.status !== 409) {
    const body = await res.text().catch(() => '');
    if (!/BucketAlreadyExists|already exists/i.test(body)) {
      throw new AppError(502, 'UPSTREAM_ERROR', 'Gagal menyiapkan bucket Supabase Storage');
    }
  }
}

export async function storeUploadedImage({ buffer, mime, folder = 'uploads', prefix = 'img' }) {
  if (!hasSupabaseStorage()) {
    throw new AppError(
      503,
      'SERVICE_UNAVAILABLE',
      'Supabase Storage belum dikonfigurasi. Isi SUPABASE_URL dan SUPABASE_SECRET_KEY (atau SUPABASE_SERVICE_ROLE_KEY) di environment.'
    );
  }

  const ext = MIME_TO_EXT[mime] || 'jpg';
  const randomSuffix = crypto.randomBytes(6).toString('hex');
  const objectPath = `${folder}/${prefix}-${Date.now()}-${randomSuffix}.${ext}`;
  const baseUrl = env.SUPABASE_URL.replace(/\/+$/, '');
  const rawBucket = env.SUPABASE_STORAGE_BUCKET || 'marching-pose-media';
  const encodedBucket = encodeURIComponent(rawBucket);
  const uploadUrl = `${baseUrl}/storage/v1/object/${encodedBucket}/${objectPath}`;
  const key = env.supabaseStorageKey;

  let response = await uploadObjectToSupabase(uploadUrl, key, mime, buffer);

  if (!response.ok && (response.status === 400 || response.status === 404)) {
    const errText = await response.text().catch(() => '');
    if (/bucket|not found/i.test(errText)) {
      await ensurePublicBucket(baseUrl, rawBucket, key);
      response = await uploadObjectToSupabase(uploadUrl, key, mime, buffer);
    }
  }

  if (!response.ok) {
    throw new AppError(502, 'UPSTREAM_ERROR', 'Gagal mengunggah file foto ke Supabase Storage');
  }

  return `${baseUrl}/storage/v1/object/public/${encodedBucket}/${objectPath}`;
}
