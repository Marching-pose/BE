import { asyncHandler } from '../../utils/asyncHandler.js';
import { parseUploadedImage, storeUploadedImage } from '../../utils/imageUpload.js';
import { sendSuccess } from '../../utils/response.js';
import { parseSpreadsheetUpload } from '../../utils/spreadsheetImport.js';
import * as testimonialsService from './testimonials.service.js';

export const listTestimonials = asyncHandler(async (req, res) => {
  const data = await testimonialsService.listPublishedTestimonials(req.query);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data,
  });
});

export const listAdminTestimonials = asyncHandler(async (req, res) => {
  const { items, meta } = await testimonialsService.listAdminTestimonials(req.query);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data: items,
    meta,
  });
});

export const createTestimonial = asyncHandler(async (req, res) => {
  const data = await testimonialsService.createTestimonial(req.body);
  return sendSuccess(res, {
    status: 201,
    message: 'Testimoni berhasil dibuat',
    data,
  });
});

export const updateTestimonial = asyncHandler(async (req, res) => {
  const data = await testimonialsService.updateTestimonial(req.params.id, req.body);
  return sendSuccess(res, {
    status: 200,
    message: 'Testimoni berhasil diperbarui',
    data,
  });
});

export const deleteTestimonial = asyncHandler(async (req, res) => {
  await testimonialsService.deleteTestimonial(req.params.id);
  return sendSuccess(res, {
    status: 200,
    message: 'Testimoni berhasil dihapus',
    data: null,
  });
});

export const uploadTestimonialImage = asyncHandler(async (req, res) => {
  const parsed = await parseUploadedImage(req, {
    fieldNames: ['image', 'file'],
  });
  const imageUrl = await storeUploadedImage({
    ...parsed,
    folder: 'testimonials',
    prefix: `testimonial-${req.params.id}`,
  });
  const data = await testimonialsService.updateTestimonialImage(req.params.id, imageUrl);
  return sendSuccess(res, {
    status: 200,
    message: 'Foto testimoni berhasil diperbarui',
    data,
  });
});

export const downloadTestimonialImportTemplate = asyncHandler(async (_req, res) => {
  const csv = testimonialsService.getTestimonialsImportTemplateCsv();
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="template-import-testimonials.csv"');
  return res.status(200).send(csv);
});

export const importTestimonialsController = asyncHandler(async (req, res) => {
  const parsed = await parseSpreadsheetUpload(req);
  const data = await testimonialsService.importTestimonials(parsed.rows, {
    mode: req.query.mode,
    dryRun: req.query.dry_run,
  });
  return sendSuccess(res, {
    status: 200,
    message: data.dry_run
      ? 'Simulasi import testimoni selesai'
      : 'Import testimoni berhasil diproses',
    data: {
      format: parsed.format,
      ...data,
    },
  });
});
