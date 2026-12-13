import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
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
