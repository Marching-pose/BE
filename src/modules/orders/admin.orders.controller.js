import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import { parseSpreadsheetUpload } from '../../utils/spreadsheetImport.js';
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

export const downloadOrderImportTemplate = asyncHandler(async (_req, res) => {
  const csv = adminOrdersService.getOrdersImportTemplateCsv();
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="template-import-orders.csv"');
  return res.status(200).send(csv);
});

export const importAdminOrdersController = asyncHandler(async (req, res) => {
  const parsed = await parseSpreadsheetUpload(req);
  const data = await adminOrdersService.importAdminOrders(parsed.rows, req.user, {
    mode: req.query.mode,
    dryRun: req.query.dry_run,
  });
  return sendSuccess(res, {
    status: 200,
    message: data.dry_run
      ? 'Simulasi import pesanan selesai'
      : 'Import pesanan berhasil diproses',
    data: {
      format: parsed.format,
      ...data,
    },
  });
});
