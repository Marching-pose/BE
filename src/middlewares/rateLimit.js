import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { sendError } from '../utils/response.js';

export function createRateLimiter({ windowMs, max, skipInTest = true }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => skipInTest && env.NODE_ENV === 'test',
    handler: (_req, res) =>
      sendError(res, {
        status: 429,
        code: 'RATE_LIMITED',
        message: 'Terlalu banyak permintaan, silakan coba lagi nanti',
      }),
  });
}

export const generalLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 200,
});

export const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
});

export const chatbotLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
});

export const previewLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
});
