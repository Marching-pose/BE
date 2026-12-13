import { asyncHandler } from '../../utils/asyncHandler.js';
import { parseUploadedImage, storeUploadedImage } from '../../utils/imageUpload.js';
import { sendSuccess } from '../../utils/response.js';
import * as authService from './auth.service.js';

export const register = asyncHandler(async (req, res) => {
  const data = await authService.register(req.body);
  return sendSuccess(res, {
    status: 201,
    message: 'Registrasi berhasil',
    data,
  });
});

export const login = asyncHandler(async (req, res) => {
  const data = await authService.login(req.body);
  return sendSuccess(res, {
    status: 200,
    message: 'Login berhasil',
    data,
  });
});

export const logout = asyncHandler(async (_req, res) => {
  return sendSuccess(res, {
    status: 200,
    message: 'Logout berhasil',
    data: null,
  });
});

export const me = asyncHandler(async (req, res) => {
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data: { user: authService.toPublicUser(req.user) },
  });
});

export const updateMe = asyncHandler(async (req, res) => {
  const data = await authService.updateProfile(req.user.id, req.body);
  return sendSuccess(res, {
    status: 200,
    message: 'Profil berhasil diperbarui',
    data,
  });
});

export const uploadAvatar = asyncHandler(async (req, res) => {
  const parsed = await parseUploadedImage(req, {
    fieldNames: ['avatar', 'file', 'image'],
    urlField: 'avatar_url',
  });
  const avatarUrl = await storeUploadedImage({
    ...parsed,
    folder: 'avatars',
    prefix: `user-${req.user.id}`,
  });
  const data = await authService.updateMyAvatar(req.user.id, avatarUrl);
  return sendSuccess(res, {
    status: 200,
    message: 'Foto profil berhasil diperbarui',
    data,
  });
});

export const changePassword = asyncHandler(async (req, res) => {
  await authService.changePassword(req.user.id, req.body);
  return sendSuccess(res, {
    status: 200,
    message: 'Password berhasil diperbarui',
    data: null,
  });
});
