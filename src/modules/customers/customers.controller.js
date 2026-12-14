import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import { parseSpreadsheetUpload } from '../../utils/spreadsheetImport.js';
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

export const downloadCustomerImportTemplate = asyncHandler(async (_req, res) => {
  const csv = customersService.getCustomersImportTemplateCsv();
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="template-import-customers.csv"');
  return res.status(200).send(csv);
});

export const importCustomersController = asyncHandler(async (req, res) => {
  const parsed = await parseSpreadsheetUpload(req, { maxRows: 100 });
  const data = await customersService.importCustomers(parsed.rows, {
    mode: req.query.mode,
    dryRun: req.query.dry_run,
  });
  return sendSuccess(res, {
    status: 200,
    message: data.dry_run
      ? 'Simulasi import pelanggan selesai'
      : 'Import pelanggan berhasil diproses',
    data: {
      format: parsed.format,
      ...data,
    },
  });
});
