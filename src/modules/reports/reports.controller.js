import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import * as reportsService from './reports.service.js';

export const getSalesSummary = asyncHandler(async (req, res) => {
  const data = await reportsService.getSalesSummary(req.query);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data,
  });
});

export const getSalesTrend = asyncHandler(async (req, res) => {
  const data = await reportsService.getSalesTrend(req.query);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data,
  });
});

export const getTopProducts = asyncHandler(async (req, res) => {
  const data = await reportsService.getTopProducts(req.query);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data,
  });
});

export const getDashboardSummary = asyncHandler(async (_req, res) => {
  const data = await reportsService.getDashboardSummary();
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data,
  });
});

export const exportOrdersCsv = asyncHandler(async (req, res) => {
  const { filename, csv } = await reportsService.exportOrdersCsv(req.query);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.status(200).send(csv);
});
