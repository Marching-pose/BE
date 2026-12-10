import { Router } from 'express';
import { showStoreInfo } from './store.controller.js';

const router = Router();

router.get('/', showStoreInfo);

export default router;
