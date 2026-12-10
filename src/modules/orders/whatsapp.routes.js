import { Router } from 'express';
import { authenticateOptional } from '../../middlewares/auth.js';
import { previewLimiter } from '../../middlewares/rateLimit.js';
import { validate } from '../../middlewares/validate.js';
import { previewWhatsapp } from './orders.controller.js';
import { createOrderSchema } from './orders.schema.js';

const router = Router();

router.post('/preview', authenticateOptional, previewLimiter, validate(createOrderSchema), previewWhatsapp);

export default router;
