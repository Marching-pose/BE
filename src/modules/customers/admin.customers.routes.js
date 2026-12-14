import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/requireRole.js';
import { validate } from '../../middlewares/validate.js';
import { importBodyParsers, importQuerySchema } from '../../utils/spreadsheetImport.js';
import {
  createCustomer,
  downloadCustomerImportTemplate,
  getCustomer,
  importCustomersController,
  listCustomers,
  updateCustomer,
} from './customers.controller.js';
import {
  createCustomerSchema,
  customerIdParamSchema,
  listCustomersQuerySchema,
  updateCustomerSchema,
} from './customers.schema.js';

const router = Router();

router.use(authenticate, requireRole('admin'));

router.get('/', validate(listCustomersQuerySchema, 'query'), listCustomers);
router.post('/', validate(createCustomerSchema), createCustomer);
router.get('/import/template', downloadCustomerImportTemplate);
router.post(
  '/import',
  validate(importQuerySchema, 'query'),
  ...importBodyParsers,
  importCustomersController
);
router.get('/:id', validate(customerIdParamSchema, 'params'), getCustomer);
router.patch(
  '/:id',
  validate(customerIdParamSchema, 'params'),
  validate(updateCustomerSchema),
  updateCustomer
);

export default router;
