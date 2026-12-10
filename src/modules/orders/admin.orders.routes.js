import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/requireRole.js';
import { validate } from '../../middlewares/validate.js';
import {
  listOrderPayments,
  recordOrderPayment,
} from '../payments/payments.controller.js';
import { createPaymentSchema } from '../payments/payments.schema.js';
import {
  createAdminOrder,
  getAdminOrderDetail,
  listAdminOrders,
  repeatAdminOrder,
  updateAdminOrder,
  updateAdminOrderStatus,
} from './admin.orders.controller.js';
import {
  adminCreateOrderSchema,
  adminUpdateOrderSchema,
  adminUpdateOrderStatusSchema,
  listAdminOrdersQuerySchema,
  orderIdParamSchema,
} from './orders.schema.js';

const router = Router();

router.use(authenticate, requireRole('admin'));

router.get('/', validate(listAdminOrdersQuerySchema, 'query'), listAdminOrders);
router.post('/', validate(adminCreateOrderSchema), createAdminOrder);
router.get('/:id', validate(orderIdParamSchema, 'params'), getAdminOrderDetail);
router.patch(
  '/:id',
  validate(orderIdParamSchema, 'params'),
  validate(adminUpdateOrderSchema),
  updateAdminOrder
);
router.patch(
  '/:id/status',
  validate(orderIdParamSchema, 'params'),
  validate(adminUpdateOrderStatusSchema),
  updateAdminOrderStatus
);
router.post('/:id/repeat', validate(orderIdParamSchema, 'params'), repeatAdminOrder);
router.post(
  '/:id/payments',
  validate(orderIdParamSchema, 'params'),
  validate(createPaymentSchema),
  recordOrderPayment
);
router.get('/:id/payments', validate(orderIdParamSchema, 'params'), listOrderPayments);

export default router;
