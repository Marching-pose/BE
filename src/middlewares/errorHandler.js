import { AppError } from '../utils/AppError.js';
import { sendError } from '../utils/response.js';

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return sendError(res, {
      status: err.status,
      code: err.code,
      message: err.message,
      errors: err.errors,
      reason: err.reason,
      details: err.details,
    });
  }

  if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    return sendError(res, {
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Format JSON tidak valid',
    });
  }

  if (err?.type === 'entity.too.large' || err?.status === 413) {
    return sendError(res, {
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Ukuran payload melebihi batas maksimum 100 KB',
    });
  }

  if (
    err?.name === 'JsonWebTokenError' ||
    err?.name === 'TokenExpiredError' ||
    err?.name === 'NotBeforeError'
  ) {
    return sendError(res, {
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Token tidak valid atau sudah kedaluwarsa',
    });
  }

  if (err?.code === '23505') {
    return sendError(res, {
      status: 409,
      code: 'CONFLICT',
      message: 'Data sudah terdaftar',
    });
  }

  if (err?.code === '23503') {
    return sendError(res, {
      status: 409,
      code: 'CONFLICT',
      message: 'Data masih digunakan oleh relasi lain',
    });
  }

  if (err?.code === '23514' || err?.code === '22P02') {
    return sendError(res, {
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Data tidak memenuhi ketentuan format atau batasan',
    });
  }

  console.error(
    JSON.stringify({
      level: 'error',
      request_id: req.id || null,
      method: req.method,
      path: req.originalUrl,
      error: err?.message || 'Unknown error',
      stack: err?.stack,
    })
  );

  return sendError(res, {
    status: 500,
    code: 'INTERNAL_ERROR',
    message: 'Terjadi kesalahan pada server',
  });
}
