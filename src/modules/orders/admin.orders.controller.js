import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import * as adminOrdersService from './admin.orders.service.js';

export const listAdminOrders = asyncHandler(async (req, res) => {
  const { items, meta } = await adminOrdersService.listAdminOrders(req.query);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data: items,
    meta,
  });
});

export const getAdminOrderDetail = asyncHandler(async (req, res) => {
  const data = await adminOrdersService.getAdminOrderDetail(req.params.id);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data,
  });
});

export const createAdminOrder = asyncHandler(async (req, res) => {
  const data = await adminOrdersService.createAdminOrder(req.body, req.user);
  return sendSuccess(res, {
    status: 201,
    message: 'Pesanan berhasil dibuat',
    data,
  });
});

export const updateAdminOrder = asyncHandler(async (req, res) => {
  const data = await adminOrdersService.updateAdminOrder(req.params.id, req.body, req.user);
  return sendSuccess(res, {
    status: 200,
    message: 'Pesanan berhasil diperbarui',
    data,
  });
});

export const updateAdminOrderStatus = asyncHandler(async (req, res) => {
  const data = await adminOrdersService.updateAdminOrderStatus(req.params.id, req.body, req.user);
  return sendSuccess(res, {
    status: 200,
    message: 'Status pesanan berhasil diperbarui',
    data,
  });
});

export const repeatAdminOrder = asyncHandler(async (req, res) => {
  const data = await adminOrdersService.repeatAdminOrder(req.params.id, req.user);
  return sendSuccess(res, {
    status: 201,
    message: 'Pesanan berhasil diulang',
    data,
  });
});
