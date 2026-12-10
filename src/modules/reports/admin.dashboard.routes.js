import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/requireRole.js';
import { getDashboardSummary } from './reports.controller.js';

const router = Router();

router.use(authenticate, requireRole('admin'));

router.get('/', getDashboardSummary);

export default router;
