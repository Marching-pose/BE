import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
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
