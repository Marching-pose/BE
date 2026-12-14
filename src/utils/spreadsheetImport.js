import express from 'express';
import Joi from 'joi';
import { readSheet } from 'read-excel-file/node';
import { AppError } from './AppError.js';
import { roundMoney } from './money.js';
import { escapeCsvCell } from '../modules/reports/reports.helpers.js';

export const MAX_IMPORT_BYTES = 4 * 1024 * 1024;
export const DEFAULT_MAX_IMPORT_ROWS = 500;
const INDO_PHONE_REGEX = /^(\+62|62|0)8[0-9]{7,12}$/;
const DATE_YYYY_MM_DD_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DATE_DD_MM_YYYY_REGEX = /^(\d{2})[-/](\d{2})[-/](\d{4})$/;

export const importBodyParsers = [
  express.raw({ type: 'multipart/form-data', limit: '4.5mb' }),
  express.raw({
    type: ['text/csv', 'text/plain', 'application/csv', 'application/vnd.ms-excel'],
    limit: '4.5mb',
  }),
];

export const importQuerySchema = Joi.object({
  mode: Joi.string().valid('skip', 'upsert').default('skip'),
  dry_run: Joi.boolean().default(false),
});

export function normalizeHeader(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function pickColumn(values, aliases = []) {
  for (const alias of aliases) {
    const key = normalizeHeader(alias);
    if (Object.hasOwn(values, key)) {
      const val = String(values[key] ?? '').trim();
      if (val !== '') {
        return val;
      }
    }
  }
  return '';
}

function isBlankRowCells(cells) {
  return cells.every((cell) => String(cell ?? '').trim() === '');
}

function detectCsvDelimiter(normalizedText) {
  const firstLineEnd = normalizedText.indexOf('\n');
  const firstLine = firstLineEnd === -1 ? normalizedText : normalizedText.slice(0, firstLineEnd);
  let commaCount = 0;
  let semicolonCount = 0;
  let inQuotes = false;

  for (let i = 0; i < firstLine.length; i += 1) {
    const ch = firstLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') {
        commaCount += 1;
      } else if (ch === ';') {
        semicolonCount += 1;
      }
    }
  }

  return semicolonCount > commaCount ? ';' : ',';
}

export function parseCsvMatrix(text) {
  const clean = String(text ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  if (!clean.trim()) {
    return [];
  }

  const delimiter = detectCsvDelimiter(clean);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];

    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Format CSV tidak valid (tanda kutip tidak ditutup)');
  }

  if (field !== '' || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  return rows;
}

function formatXlsxCell(cell) {
  if (cell === null || cell === undefined) {
    return '';
  }
  if (cell instanceof Date) {
    if (Number.isNaN(cell.getTime())) {
      return '';
    }
    const y = cell.getUTCFullYear();
    const m = String(cell.getUTCMonth() + 1).padStart(2, '0');
    const d = String(cell.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(cell).trim();
}

function matrixToStructuredRows(matrix) {
  if (!Array.isArray(matrix) || matrix.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'File spreadsheet kosong');
  }

  const headerIndex = matrix.findIndex((cells) => !isBlankRowCells(cells));
  if (headerIndex === -1) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Header kolom spreadsheet tidak ditemukan');
  }

  const rawHeaders = matrix[headerIndex].map((cell) => normalizeHeader(cell));
  if (!rawHeaders.some(Boolean)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Header kolom spreadsheet tidak valid');
  }

  const rows = [];
  for (let i = headerIndex + 1; i < matrix.length; i += 1) {
    const rawCells = matrix[i].map(formatXlsxCell);
    if (isBlankRowCells(rawCells)) {
      continue;
    }

    const values = {};
    for (let colIdx = 0; colIdx < rawHeaders.length; colIdx += 1) {
      const header = rawHeaders[colIdx];
      if (!header) {
        continue;
      }
      values[header] = rawCells[colIdx] ?? '';
    }

    rows.push({
      rowNumber: i + 1,
      values,
    });
  }

  if (rows.length === 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'File tidak berisi baris data (hanya header ditemukan)'
    );
  }

  return {
    headers: rawHeaders.filter(Boolean),
    rows,
  };
}

function isZipMagic(buffer) {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05)
  );
}

function isLegacyXlsMagic(buffer) {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0
  );
}

export async function parseSpreadsheetUpload(req, { maxRows = DEFAULT_MAX_IMPORT_ROWS } = {}) {
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  let buffer;
  let filename = 'import.csv';

  if (contentType.startsWith('multipart/form-data')) {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'File Excel (.xlsx) atau CSV wajib diunggah');
    }

    let formData;
    try {
      formData = await new Response(req.body, {
        headers: { 'content-type': req.headers['content-type'] },
      }).formData();
    } catch {
      throw new AppError(400, 'VALIDATION_ERROR', 'Payload multipart/form-data tidak valid');
    }

    let fileEntry = formData.get('file');
    if (!fileEntry || typeof fileEntry.arrayBuffer !== 'function') {
      for (const [, value] of formData.entries()) {
        if (value && typeof value.arrayBuffer === 'function') {
          fileEntry = value;
          break;
        }
      }
    }

    if (!fileEntry || typeof fileEntry.arrayBuffer !== 'function') {
      throw new AppError(400, 'VALIDATION_ERROR', 'Field file tidak ditemukan pada form-data');
    }

    filename = String(fileEntry.name || 'import.csv');
    buffer = Buffer.from(await fileEntry.arrayBuffer());
  } else if (
    contentType.startsWith('text/csv') ||
    contentType.startsWith('text/plain') ||
    contentType.startsWith('application/csv')
  ) {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Isi CSV tidak boleh kosong');
    }
    buffer = req.body;
  } else {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Unggah file .xlsx atau .csv menggunakan multipart/form-data dengan field "file"'
    );
  }

  if (buffer.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'File spreadsheet tidak boleh kosong');
  }
  if (buffer.length > MAX_IMPORT_BYTES) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Ukuran file melebihi batas maksimum 4 MB');
  }

  if (isLegacyXlsMagic(buffer) || filename.toLowerCase().endsWith('.xls')) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Format .xls lama tidak didukung; simpan ulang file sebagai .xlsx atau .csv'
    );
  }

  const isXlsx = isZipMagic(buffer) || filename.toLowerCase().endsWith('.xlsx');
  let parsed;
  let format;

  if (isXlsx) {
    if (!isZipMagic(buffer)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'File Excel (.xlsx) tidak valid atau rusak');
    }
    format = 'xlsx';
    try {
      const sheetMatrix = await readSheet(buffer);
      parsed = matrixToStructuredRows(sheetMatrix);
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      throw new AppError(400, 'VALIDATION_ERROR', 'File Excel (.xlsx) tidak valid atau rusak');
    }
  } else {
    if (buffer.includes(0x00)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Format file harus .xlsx atau .csv UTF-8');
    }
    format = 'csv';
    const matrix = parseCsvMatrix(buffer.toString('utf8'));
    parsed = matrixToStructuredRows(matrix);
  }

  if (parsed.rows.length > maxRows) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Jumlah baris melebihi batas maksimum ${maxRows} baris per import (terbaca ${parsed.rows.length} baris)`
    );
  }

  return {
    format,
    filename,
    headers: parsed.headers,
    rows: parsed.rows,
  };
}

export function normalizeIndoPhoneCell(raw) {
  let cleaned = String(raw ?? '')
    .trim()
    .replace(/[\s().-]+/g, '');
  if (!cleaned) {
    return null;
  }
  // Excel commonly drops the leading zero when phone numbers are stored as integers.
  if (/^8\d{7,12}$/.test(cleaned)) {
    cleaned = `0${cleaned}`;
  }
  if (!INDO_PHONE_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function parseMoneyCell(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return null;
  }
  let text = String(raw)
    .trim()
    .replace(/rp/gi, '')
    .replace(/idr/gi, '')
    .replace(/\s+/g, '');

  if (!text || /[^0-9.,-]/.test(text) || text.startsWith('-')) {
    return Number.NaN;
  }

  // Handle decimal suffix like 1500000.00 vs Indonesian thousand separator 1.500.000
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(text)) {
    text = text.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(text)) {
    text = text.replace(/,/g, '');
  } else if (/^\d+,\d{1,2}$/.test(text)) {
    text = text.replace(',', '.');
  } else {
    text = text.replace(/,/g, '');
  }

  const num = Number(text);
  if (!Number.isFinite(num) || num < 0) {
    return Number.NaN;
  }
  return roundMoney(num);
}

export function parseIntCell(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return null;
  }
  const text = String(raw).trim();
  if (!/^-?\d+$/.test(text)) {
    return Number.NaN;
  }
  return Number.parseInt(text, 10);
}

const TRUE_TOKENS = new Set(['true', '1', 'ya', 'yes', 'y', 'aktif', 'tersedia', 'published', 'publish']);
const FALSE_TOKENS = new Set([
  'false',
  '0',
  'tidak',
  'no',
  'n',
  'nonaktif',
  'inactive',
  'habis',
  'draft',
]);

export function parseBooleanCell(raw, defaultValue = true) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return defaultValue;
  }
  const token = String(raw).trim().toLowerCase();
  if (TRUE_TOKENS.has(token)) {
    return true;
  }
  if (FALSE_TOKENS.has(token)) {
    return false;
  }
  return null;
}

function isValidCalendarDate(year, month, day) {
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day
  );
}

export function parseDateCell(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return null;
  }
  const text = String(raw).trim();

  if (DATE_YYYY_MM_DD_REGEX.test(text)) {
    const [y, m, d] = text.split('-').map(Number);
    return isValidCalendarDate(y, m, d) ? text : false;
  }

  const dmyMatch = text.match(DATE_DD_MM_YYYY_REGEX);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return false;
    }
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) {
    return false;
  }
  const y = parsed.getUTCFullYear();
  const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
  const d = String(parsed.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildCsvTemplate(headers, sampleRows = []) {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of sampleRows) {
    const cells = headers.map((header) => escapeCsvCell(row[header] ?? ''));
    lines.push(cells.join(','));
  }
  return `\uFEFF${lines.join('\n')}\n`;
}
