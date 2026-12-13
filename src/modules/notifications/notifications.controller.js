import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import * as notificationsService from './notifications.service.js';

export const listNotifications = asyncHandler(async (req, res) => {
  const { items, meta } = await notificationsService.listAdminNotifications(req.query);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data: items,
    meta,
  });
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  const data = await notificationsService.markNotificationRead(req.params.id);
  return sendSuccess(res, {
    status: 200,
    message: 'Notifikasi ditandai sudah dibaca',
    data,
  });
});

export const markAllNotificationsRead = asyncHandler(async (_req, res) => {
  const data = await notificationsService.markAllNotificationsRead();
  return sendSuccess(res, {
    status: 200,
    message: 'Semua notifikasi ditandai sudah dibaca',
    data,
  });
});
