import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/requireRole.js';
import { validate } from '../../middlewares/validate.js';
import { importBodyParsers, importQuerySchema } from '../../utils/spreadsheetImport.js';
import {
  createCategory,
  deleteCategory,
  downloadCategoryImportTemplate,
  importCategoriesController,
  updateCategory,
} from './categories.controller.js';
import {
  categoryIdParamSchema,
  createCategorySchema,
  updateCategorySchema,
} from './categories.schema.js';

const router = Router();

router.use(authenticate, requireRole('admin'));

router.post('/', validate(createCategorySchema), createCategory);
router.get('/import/template', downloadCategoryImportTemplate);
router.post(
  '/import',
  validate(importQuerySchema, 'query'),
  ...importBodyParsers,
  importCategoriesController
);
router.put(
  '/:id',
  validate(categoryIdParamSchema, 'params'),
  validate(updateCategorySchema),
  updateCategory
);
router.delete('/:id', validate(categoryIdParamSchema, 'params'), deleteCategory);

export default router;
