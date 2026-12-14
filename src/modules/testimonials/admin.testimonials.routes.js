import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/requireRole.js';
import { validate } from '../../middlewares/validate.js';
import { uploadBodyParsers } from '../../utils/imageUpload.js';
import { importBodyParsers, importQuerySchema } from '../../utils/spreadsheetImport.js';
import {
  createTestimonial,
  deleteTestimonial,
  downloadTestimonialImportTemplate,
  importTestimonialsController,
  listAdminTestimonials,
  updateTestimonial,
  uploadTestimonialImage,
} from './testimonials.controller.js';
import {
  createTestimonialSchema,
  listAdminTestimonialsQuerySchema,
  testimonialIdParamSchema,
  updateTestimonialSchema,
} from './testimonials.schema.js';

const router = Router();

router.use(authenticate, requireRole('admin'));

router.get('/', validate(listAdminTestimonialsQuerySchema, 'query'), listAdminTestimonials);
router.post('/', validate(createTestimonialSchema), createTestimonial);
router.get('/import/template', downloadTestimonialImportTemplate);
router.post(
  '/import',
  validate(importQuerySchema, 'query'),
  ...importBodyParsers,
  importTestimonialsController
);
router.put(
  '/:id',
  validate(testimonialIdParamSchema, 'params'),
  validate(updateTestimonialSchema),
  updateTestimonial
);
router.patch(
  '/:id',
  validate(testimonialIdParamSchema, 'params'),
  validate(updateTestimonialSchema),
  updateTestimonial
);
router.post(
  '/:id/image',
  validate(testimonialIdParamSchema, 'params'),
  ...uploadBodyParsers,
  uploadTestimonialImage
);
router.delete('/:id', validate(testimonialIdParamSchema, 'params'), deleteTestimonial);

export default router;
