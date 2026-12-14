import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/requireRole.js';
import { validate } from '../../middlewares/validate.js';
import { uploadBodyParsers } from '../../utils/imageUpload.js';
import { importBodyParsers, importQuerySchema } from '../../utils/spreadsheetImport.js';
import {
  createProduct,
  deleteProduct,
  downloadProductImportTemplate,
  importProductsController,
  updateProduct,
  uploadProductImage,
} from './products.controller.js';
import {
  createProductSchema,
  productIdParamSchema,
  updateProductSchema,
} from './products.schema.js';

const router = Router();

router.use(authenticate, requireRole('admin'));

router.post('/', validate(createProductSchema), createProduct);
router.get('/import/template', downloadProductImportTemplate);
router.post(
  '/import',
  validate(importQuerySchema, 'query'),
  ...importBodyParsers,
  importProductsController
);
router.put(
  '/:id',
  validate(productIdParamSchema, 'params'),
  validate(updateProductSchema),
  updateProduct
);
router.post(
  '/:id/image',
  validate(productIdParamSchema, 'params'),
  ...uploadBodyParsers,
  uploadProductImage
);
router.delete('/:id', validate(productIdParamSchema, 'params'), deleteProduct);

export default router;
