import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { listTestimonials } from './testimonials.controller.js';
import { listTestimonialsQuerySchema } from './testimonials.schema.js';

const router = Router();

router.get('/', validate(listTestimonialsQuerySchema, 'query'), listTestimonials);

export default router;
