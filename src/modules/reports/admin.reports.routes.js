import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/requireRole.js';
import { validate } from '../../middlewares/validate.js';
import {
  exportOrdersCsv,
  getSalesSummary,
  getSalesTrend,
  getTopProducts,
} from './reports.controller.js';
import {
  exportOrdersCsvQuerySchema,
  reportRangeQuerySchema,
  salesTrendQuerySchema,
  topProductsQuerySchema,
} from './reports.schema.js';

const router = Router();

router.use(authenticate, requireRole('admin'));

router.get('/sales/summary', validate(reportRangeQuerySchema, 'query'), getSalesSummary);
router.get('/sales/trend', validate(salesTrendQuerySchema, 'query'), getSalesTrend);
router.get('/sales/top-products', validate(topProductsQuerySchema, 'query'), getTopProducts);
router.get('/export/orders.csv', validate(exportOrdersCsvQuerySchema, 'query'), exportOrdersCsv);

export default router;
