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
