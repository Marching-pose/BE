import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/requireRole.js';
import { validate } from '../../middlewares/validate.js';
import {
  createOrder,
  getMyOrderDetail,
  getMyOrdersSummary,
  listMyOrders,
  recordWaRedirect,
  repeatMyOrder,
} from './orders.controller.js';
import {
  createOrderSchema,
  listCustomerOrdersQuerySchema,
  orderIdParamSchema,
} from './orders.schema.js';

const router = Router();

router.use(authenticate, requireRole('customer'));

router.post('/', validate(createOrderSchema), createOrder);
router.get('/', validate(listCustomerOrdersQuerySchema, 'query'), listMyOrders);
router.get('/summary', getMyOrdersSummary);
router.get('/:id', validate(orderIdParamSchema, 'params'), getMyOrderDetail);
router.post('/:id/wa-redirect', validate(orderIdParamSchema, 'params'), recordWaRedirect);
router.post('/:id/repeat', validate(orderIdParamSchema, 'params'), repeatMyOrder);

export default router;
