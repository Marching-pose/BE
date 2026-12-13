import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import * as ordersService from './orders.service.js';

export const previewWhatsapp = asyncHandler(async (req, res) => {
  const data = await ordersService.previewWhatsapp(req.body, req.user);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data,
  });
});

export const createOrder = asyncHandler(async (req, res) => {
  const data = await ordersService.createCustomerOrder(req.body, req.user);
  return sendSuccess(res, {
    status: 201,
    message: 'Pesanan berhasil dibuat',
    data,
  });
});

export const listMyOrders = asyncHandler(async (req, res) => {
  const { items, meta } = await ordersService.listCustomerOrders(req.user.id, req.query);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data: items,
    meta,
  });
});

export const getMyOrdersSummary = asyncHandler(async (req, res) => {
  const data = await ordersService.getCustomerOrdersSummary(req.user.id);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data,
  });
});

export const getMyOrderDetail = asyncHandler(async (req, res) => {
  const data = await ordersService.getCustomerOrderDetail(req.user.id, req.params.id);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data,
  });
});

export const recordWaRedirect = asyncHandler(async (req, res) => {
  const data = await ordersService.recordWaRedirect(req.user.id, req.params.id);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data,
  });
});

export const repeatMyOrder = asyncHandler(async (req, res) => {
  const data = await ordersService.repeatCustomerOrder(req.user.id, req.params.id, req.user);
  return sendSuccess(res, {
    status: 201,
    message: 'Pesanan berhasil diulang',
    data,
  });
});
