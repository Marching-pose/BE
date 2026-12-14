import { asyncHandler } from '../../utils/asyncHandler.js';
import { parseUploadedImage, storeUploadedImage } from '../../utils/imageUpload.js';
import { sendSuccess } from '../../utils/response.js';
import { parseSpreadsheetUpload } from '../../utils/spreadsheetImport.js';
import * as productsService from './products.service.js';

export const listProducts = asyncHandler(async (req, res) => {
  const { items, meta } = await productsService.listProducts(req.query, req.user);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data: items,
    meta,
  });
});

export const getProductById = asyncHandler(async (req, res) => {
  const product = await productsService.getProductById(req.params.id);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data: product,
  });
});

export const createProduct = asyncHandler(async (req, res) => {
  const data = await productsService.createProduct(req.body);
  return sendSuccess(res, {
    status: 201,
    message: 'Produk berhasil dibuat',
    data,
  });
});

export const updateProduct = asyncHandler(async (req, res) => {
  const data = await productsService.updateProduct(req.params.id, req.body);
  return sendSuccess(res, {
    status: 200,
    message: 'Produk berhasil diperbarui',
    data,
  });
});

export const deleteProduct = asyncHandler(async (req, res) => {
  await productsService.deleteProduct(req.params.id);
  return sendSuccess(res, {
    status: 200,
    message: 'Produk berhasil dihapus',
    data: null,
  });
});

export const uploadProductImage = asyncHandler(async (req, res) => {
  const parsed = await parseUploadedImage(req, {
    fieldNames: ['image', 'file'],
    urlField: 'image_url',
  });
  const imageUrl = await storeUploadedImage({
    ...parsed,
    folder: 'products',
    prefix: `product-${req.params.id}`,
  });
  const data = await productsService.updateProductImage(req.params.id, imageUrl);
  return sendSuccess(res, {
    status: 200,
    message: 'Gambar produk berhasil diperbarui',
    data,
  });
});

export const downloadProductImportTemplate = asyncHandler(async (_req, res) => {
  const csv = productsService.getProductsImportTemplateCsv();
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="template-import-products.csv"');
  return res.status(200).send(csv);
});

export const importProductsController = asyncHandler(async (req, res) => {
  const parsed = await parseSpreadsheetUpload(req);
  const data = await productsService.importProducts(parsed.rows, {
    mode: req.query.mode,
    dryRun: req.query.dry_run,
  });
  return sendSuccess(res, {
    status: 200,
    message: data.dry_run
      ? 'Simulasi import produk selesai'
      : 'Import produk berhasil diproses',
    data: {
      format: parsed.format,
      ...data,
    },
  });
});
