import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import * as paymentsService from './payments.service.js';

export const recordOrderPayment = asyncHandler(async (req, res) => {
  const data = await paymentsService.recordOrderPayment(req.params.id, req.body, req.user);
  return sendSuccess(res, {
    status: 201,
    message: 'Pembayaran berhasil dicatat',
    data,
  });
});

export const listOrderPayments = asyncHandler(async (req, res) => {
  const data = await paymentsService.listOrderPayments(req.params.id);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data,
  });
});

export const deletePayment = asyncHandler(async (req, res) => {
  const data = await paymentsService.deletePayment(req.params.id);
  return sendSuccess(res, {
    status: 200,
    message: 'Pembayaran berhasil dihapus',
    data,
  });
});

export const listAllPayments = asyncHandler(async (req, res) => {
  const { items, meta } = await paymentsService.listAllPayments(req.query);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data: items,
    meta,
  });
});
