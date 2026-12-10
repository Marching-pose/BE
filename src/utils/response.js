export function sendSuccess(res, { status = 200, message = 'Berhasil', data = null, meta } = {}) {
  const payload = {
    success: true,
    message,
    data,
  };

  if (meta !== undefined) {
    payload.meta = meta;
  }

  return res.status(status).json(payload);
}

export function sendError(
  res,
  {
    status = 500,
    code = 'INTERNAL_ERROR',
    message = 'Terjadi kesalahan pada server',
    errors,
    reason,
    details,
  } = {}
) {
  const payload = {
    success: false,
    message,
    code,
  };

  if (reason !== undefined) {
    payload.reason = reason;
  }

  if (errors !== undefined) {
    payload.errors = errors;
  }

  if (details && typeof details === 'object' && !Array.isArray(details)) {
    Object.assign(payload, details);
  }

  return res.status(status).json(payload);
}
