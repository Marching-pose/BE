import { Router } from 'express';
import { authenticateOptional } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import { getProductById, listProducts } from './products.controller.js';
import { listProductsQuerySchema, productIdParamSchema } from './products.schema.js';

const router = Router();

router.get('/', authenticateOptional, validate(listProductsQuerySchema, 'query'), listProducts);
router.get('/:id', validate(productIdParamSchema, 'params'), getProductById);

export default router;
