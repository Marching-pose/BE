import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../db/pool.js';
import { AppError } from '../utils/AppError.js';

function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice(7).trim();
  return token || null;
}

async function loadActiveUserFromToken(token) {
  const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  const userId = payload?.sub;
  if (!userId) {
    return null;
  }

  const { rows } = await query(
    `SELECT id, name, institution_name, email, phone_wa, address, province, avatar_url, role, is_active
     FROM users
     WHERE id = $1`,
    [userId]
  );

  const user = rows[0];
  if (!user || !user.is_active) {
    return null;
  }

  return user;
}

export async function authenticate(req, _res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Token autentikasi diperlukan'));
    }

    const user = await loadActiveUserFromToken(token);
    if (!user) {
      return next(
        new AppError(401, 'UNAUTHORIZED', 'Token tidak valid atau akun tidak aktif')
      );
    }

    req.user = user;
    return next();
  } catch (_err) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Token tidak valid atau sudah kedaluwarsa'));
  }
}

export async function authenticateOptional(req, _res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      req.user = null;
      return next();
    }

    const user = await loadActiveUserFromToken(token);
    req.user = user || null;
    return next();
  } catch (_err) {
    req.user = null;
    return next();
  }
}
