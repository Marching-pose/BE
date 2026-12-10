import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/requireRole.js';
import { validate } from '../../middlewares/validate.js';
import { listChatbotLogs } from './chatbot.controller.js';
import { listChatbotLogsQuerySchema } from './chatbot.schema.js';

const router = Router();

router.use(authenticate, requireRole('admin'));

router.get('/logs', validate(listChatbotLogsQuerySchema, 'query'), listChatbotLogs);

export default router;
