import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/requireRole.js';
import { validate } from '../../middlewares/validate.js';
import { createProduct, deleteProduct, updateProduct } from './products.controller.js';
import {
  createProductSchema,
  productIdParamSchema,
  updateProductSchema,
} from './products.schema.js';

const router = Router();

router.use(authenticate, requireRole('admin'));

router.post('/', validate(createProductSchema), createProduct);
router.put(
  '/:id',
  validate(productIdParamSchema, 'params'),
  validate(updateProductSchema),
  updateProduct
);
router.delete('/:id', validate(productIdParamSchema, 'params'), deleteProduct);

export default router;
