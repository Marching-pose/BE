import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import { parseSpreadsheetUpload } from '../../utils/spreadsheetImport.js';
import * as categoriesService from './categories.service.js';

export const listCategories = asyncHandler(async (_req, res) => {
  const data = await categoriesService.listCategories();
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data,
  });
});

export const createCategory = asyncHandler(async (req, res) => {
  const data = await categoriesService.createCategory(req.body);
  return sendSuccess(res, {
    status: 201,
    message: 'Kategori berhasil dibuat',
    data,
  });
});

export const updateCategory = asyncHandler(async (req, res) => {
  const data = await categoriesService.updateCategory(req.params.id, req.body);
  return sendSuccess(res, {
    status: 200,
    message: 'Kategori berhasil diperbarui',
    data,
  });
});

export const deleteCategory = asyncHandler(async (req, res) => {
  await categoriesService.deleteCategory(req.params.id);
  return sendSuccess(res, {
    status: 200,
    message: 'Kategori berhasil dihapus',
    data: null,
  });
});

export const downloadCategoryImportTemplate = asyncHandler(async (_req, res) => {
  const csv = categoriesService.getCategoriesImportTemplateCsv();
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="template-import-categories.csv"');
  return res.status(200).send(csv);
});

export const importCategoriesController = asyncHandler(async (req, res) => {
  const parsed = await parseSpreadsheetUpload(req);
  const data = await categoriesService.importCategories(parsed.rows, {
    mode: req.query.mode,
    dryRun: req.query.dry_run,
  });
  return sendSuccess(res, {
    status: 200,
    message: data.dry_run
      ? 'Simulasi import kategori selesai'
      : 'Import kategori berhasil diproses',
    data: {
      format: parsed.format,
      ...data,
    },
  });
});
