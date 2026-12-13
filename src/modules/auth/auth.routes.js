import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import { loginLimiter } from '../../middlewares/rateLimit.js';
import { validate } from '../../middlewares/validate.js';
import { uploadBodyParsers } from '../../utils/imageUpload.js';
import {
  changePassword,
  login,
  logout,
  me,
  register,
  updateMe,
  uploadAvatar,
} from './auth.controller.js';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from './auth.schema.js';

const router = Router();

router.post('/register', validate(registerSchema), register);
router.post('/login', loginLimiter, validate(loginSchema), login);
router.post('/logout', authenticate, logout);
router.get('/me', authenticate, me);
router.patch('/me', authenticate, validate(updateProfileSchema), updateMe);
router.post('/me/avatar', authenticate, ...uploadBodyParsers, uploadAvatar);
router.patch('/me/password', authenticate, validate(changePasswordSchema), changePassword);

export default router;
