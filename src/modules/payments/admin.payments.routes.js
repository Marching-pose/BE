import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/requireRole.js';
import { validate } from '../../middlewares/validate.js';
import { deletePayment, listAllPayments } from './payments.controller.js';
import { listPaymentsQuerySchema, paymentIdParamSchema } from './payments.schema.js';

const router = Router();

router.use(authenticate, requireRole('admin'));

router.get('/', validate(listPaymentsQuerySchema, 'query'), listAllPayments);
router.delete('/:id', validate(paymentIdParamSchema, 'params'), deletePayment);

export default router;
