import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import { getHealthStatus } from './health.service.js';

export const checkHealth = asyncHandler(async (_req, res) => {
  const result = await getHealthStatus();

  if (result.database === 'up') {
    return sendSuccess(res, {
      status: 200,
      message: 'OK',
      data: result,
    });
  }

  return res.status(503).json({
    success: false,
    message: 'Database tidak dapat dijangkau',
    code: 'SERVICE_UNAVAILABLE',
    data: result,
  });
});
