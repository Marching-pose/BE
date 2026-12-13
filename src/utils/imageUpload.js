import crypto from 'node:crypto';
import express from 'express';
import { env } from '../config/env.js';
import { AppError } from './AppError.js';

const MAX_REMOTE_IMAGE_BYTES = 1500 * 1024;
const MAX_INLINE_IMAGE_BYTES = 350 * 1024;
const MAX_DATA_URI_LENGTH = 500_000;
const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const uploadBodyParsers = [
  express.raw({ type: 'multipart/form-data', limit: '2mb' }),
  express.json({ limit: '2mb' }),
];

export function hasSupabaseStorage() {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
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

export function isImageDataUri(value) {
  if (typeof value !== 'string') {
    return false;
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_DATA_URI_LENGTH) {
    return false;
  }
  return /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed);
}

export function validateImageUrl(value, helpers) {
  if (value === undefined || value === null || value === '') {
    return value;
  }
  const trimmed = String(value).trim();
  if (isHttpOrRelativeImageUrl(trimmed) || isImageDataUri(trimmed)) {
    return trimmed;
  }
  return helpers.message(
    'Format URL gambar harus http(s), path diawali "/", atau data:image/(jpeg|png|webp);base64'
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

function decodeBase64Image(rawValue) {
  const trimmed = String(rawValue || '').trim();
  const dataUriMatch = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(trimmed);
  const base64Payload = (dataUriMatch ? dataUriMatch[2] : trimmed).replace(/\s+/g, '');

  if (!base64Payload || !/^[A-Za-z0-9+/=]+$/.test(base64Payload)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Format base64 gambar tidak valid');
  }

  return Buffer.from(base64Payload, 'base64');
}

function assertImageBuffer(buffer) {
  const maxBytes = hasSupabaseStorage() ? MAX_REMOTE_IMAGE_BYTES : MAX_INLINE_IMAGE_BYTES;
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'File gambar kosong');
  }
  if (buffer.length > maxBytes) {
    const limitLabel = hasSupabaseStorage() ? '1.5 MB' : '350 KB';
    throw new AppError(400, 'VALIDATION_ERROR', `Ukuran gambar melebihi batas maksimum ${limitLabel}`);
  }

  const mime = detectImageMime(buffer);
  if (!mime) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Format gambar harus JPG, PNG, atau WebP');
  }
  return mime;
}

export async function parseUploadedImage(
  req,
  { fieldNames = ['file', 'image', 'avatar'], urlField = 'image_url' } = {}
) {
  const contentType = String(req.headers['content-type'] || '').toLowerCase();

  if (contentType.startsWith('multipart/form-data')) {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'File gambar wajib diunggah');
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
      throw new AppError(400, 'VALIDATION_ERROR', 'Field file gambar tidak ditemukan');
    }

    const buffer = Buffer.from(await fileEntry.arrayBuffer());
    const mime = assertImageBuffer(buffer);
    return { buffer, mime, url: null };
  }

  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    if (typeof req.body.image_base64 === 'string' && req.body.image_base64.trim()) {
      const buffer = decodeBase64Image(req.body.image_base64);
      const mime = assertImageBuffer(buffer);
      return { buffer, mime, url: null };
    }

    const directUrl = req.body[urlField] ?? req.body.image_url ?? req.body.avatar_url;
    if (typeof directUrl === 'string' && directUrl.trim()) {
      const trimmed = directUrl.trim();
      if (isHttpOrRelativeImageUrl(trimmed)) {
        return { buffer: null, mime: null, url: trimmed };
      }
      if (isImageDataUri(trimmed)) {
        const buffer = decodeBase64Image(trimmed);
        const mime = assertImageBuffer(buffer);
        return { buffer, mime, url: null };
      }
      throw new AppError(400, 'VALIDATION_ERROR', 'URL gambar tidak valid');
    }
  }

  throw new AppError(
    400,
    'VALIDATION_ERROR',
    'Sertakan file gambar (multipart/form-data), image_base64, atau URL gambar yang valid'
  );
}

export async function storeUploadedImage({ buffer, mime, url, folder = 'uploads', prefix = 'img' }) {
  if (url) {
    return url;
  }

  if (hasSupabaseStorage()) {
    const ext = MIME_TO_EXT[mime] || 'jpg';
    const randomSuffix = crypto.randomBytes(6).toString('hex');
    const objectPath = `${folder}/${prefix}-${Date.now()}-${randomSuffix}.${ext}`;
    const baseUrl = env.SUPABASE_URL.replace(/\/+$/, '');
    const bucket = encodeURIComponent(env.SUPABASE_STORAGE_BUCKET);
    const uploadUrl = `${baseUrl}/storage/v1/object/${bucket}/${objectPath}`;

    const response = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        'x-upsert': 'true',
        'Content-Type': mime,
      },
      body: buffer,
    });

    if (!response.ok) {
      throw new AppError(502, 'UPSTREAM_ERROR', 'Gagal mengunggah gambar ke storage');
    }

    return `${baseUrl}/storage/v1/object/public/${bucket}/${objectPath}`;
  }

  return `data:${mime};base64,${buffer.toString('base64')}`;
}
