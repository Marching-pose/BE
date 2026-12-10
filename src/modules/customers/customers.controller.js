import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import * as customersService from './customers.service.js';

export const listCustomers = asyncHandler(async (req, res) => {
  const { items, meta } = await customersService.listCustomers(req.query);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data: items,
    meta,
  });
});

export const createCustomer = asyncHandler(async (req, res) => {
  const data = await customersService.createCustomer(req.body);
  return sendSuccess(res, {
    status: 201,
    message: 'Pelanggan berhasil dibuat',
    data,
  });
});

export const getCustomer = asyncHandler(async (req, res) => {
  const data = await customersService.getCustomerById(req.params.id);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data,
  });
});

export const updateCustomer = asyncHandler(async (req, res) => {
  const data = await customersService.updateCustomer(req.params.id, req.body);
  return sendSuccess(res, {
    status: 200,
    message: 'Data pelanggan berhasil diperbarui',
    data,
  });
});
