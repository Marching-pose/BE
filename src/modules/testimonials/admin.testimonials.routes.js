import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/requireRole.js';
import { validate } from '../../middlewares/validate.js';
import {
  createTestimonial,
  deleteTestimonial,
  listAdminTestimonials,
  updateTestimonial,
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
router.delete('/:id', validate(testimonialIdParamSchema, 'params'), deleteTestimonial);

export default router;
