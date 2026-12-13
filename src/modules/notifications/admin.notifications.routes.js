import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/requireRole.js';
import { validate } from '../../middlewares/validate.js';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './notifications.controller.js';
import {
  listNotificationsQuerySchema,
  notificationIdParamSchema,
} from './notifications.schema.js';

const router = Router();

router.use(authenticate, requireRole('admin'));

router.get('/', validate(listNotificationsQuerySchema, 'query'), listNotifications);
router.patch('/read-all', markAllNotificationsRead);
router.patch('/:id/read', validate(notificationIdParamSchema, 'params'), markNotificationRead);

export default router;
