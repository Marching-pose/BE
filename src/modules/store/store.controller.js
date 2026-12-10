import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import { getStoreInfo } from './store.service.js';

export const showStoreInfo = asyncHandler(async (_req, res) => {
  const data = getStoreInfo();
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data,
  });
});
