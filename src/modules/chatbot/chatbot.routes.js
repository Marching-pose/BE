import { Router } from 'express';
import { authenticate, authenticateOptional } from '../../middlewares/auth.js';
import { chatbotLimiter } from '../../middlewares/rateLimit.js';
import { requireRole } from '../../middlewares/requireRole.js';
import { validate } from '../../middlewares/validate.js';
import { customerChat, ownerChat } from './chatbot.controller.js';
import { customerChatSchema, ownerChatSchema } from './chatbot.schema.js';

const router = Router();

router.post(
  '/customer',
  authenticateOptional,
  chatbotLimiter,
  validate(customerChatSchema),
  customerChat
);

router.post('/owner', authenticate, requireRole('admin'), validate(ownerChatSchema), ownerChat);

export default router;
