import Joi from 'joi';
import { validateImageUrl } from '../../utils/imageUpload.js';

const PHONE_REGEX = /^(\+62|62|0)8[0-9]{7,12}$/;
const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).+$/;

const phoneSchema = Joi.string()
  .trim()
  .pattern(PHONE_REGEX)
  .messages({
    'string.pattern.base': 'Format nomor WhatsApp Indonesia tidak valid',
  });

const strongPasswordSchema = Joi.string()
  .min(8)
  .max(72)
  .pattern(PASSWORD_REGEX)
  .messages({
    'string.min': 'Password minimal 8 karakter',
    'string.max': 'Password maksimal 72 karakter',
    'string.pattern.base': 'Password harus mengandung huruf dan angka',
  });

export const registerSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).required().messages({
    'string.min': 'Nama minimal 2 karakter',
    'string.max': 'Nama maksimal 120 karakter',
    'any.required': 'Nama wajib diisi',
    'string.empty': 'Nama wajib diisi',
  }),
  email: Joi.string()
    .trim()
    .lowercase()
    .email({ tlds: { allow: false } })
    .max(150)
    .required()
    .messages({
      'string.email': 'Format email tidak valid',
      'string.max': 'Email maksimal 150 karakter',
      'any.required': 'Email wajib diisi',
      'string.empty': 'Email wajib diisi',
    }),
  password: strongPasswordSchema.required().messages({
    'any.required': 'Password wajib diisi',
    'string.empty': 'Password wajib diisi',
  }),
  phone_wa: phoneSchema.required().messages({
    'any.required': 'Nomor WhatsApp wajib diisi',
    'string.empty': 'Nomor WhatsApp wajib diisi',
  }),
  institution_name: Joi.string().trim().max(150).allow('', null).optional(),
  address: Joi.string().trim().max(500).allow('', null).optional(),
  province: Joi.string().trim().max(100).allow('', null).optional(),
});

export const loginSchema = Joi.object({
  email: Joi.string()
    .trim()
    .lowercase()
    .email({ tlds: { allow: false } })
    .required()
    .messages({
      'string.email': 'Format email tidak valid',
      'any.required': 'Email wajib diisi',
      'string.empty': 'Email wajib diisi',
    }),
  password: Joi.string().min(1).max(72).required().messages({
    'any.required': 'Password wajib diisi',
    'string.empty': 'Password wajib diisi',
  }),
});

export const updateProfileSchema = Joi.object({
  email: Joi.any().forbidden().messages({
    'any.unknown': 'Email tidak dapat diubah',
  }),
  name: Joi.string().trim().min(2).max(120).optional().messages({
    'string.min': 'Nama minimal 2 karakter',
    'string.max': 'Nama maksimal 120 karakter',
    'string.empty': 'Nama tidak boleh kosong',
  }),
  institution_name: Joi.string().trim().max(150).allow('', null).optional(),
  phone_wa: phoneSchema.optional(),
  address: Joi.string().trim().max(500).allow('', null).optional(),
  province: Joi.string().trim().max(100).allow('', null).optional(),
  avatar_url: Joi.string()
    .trim()
    .custom(validateImageUrl)
    .allow('', null)
    .optional(),
})
  .min(1)
  .messages({
    'object.min': 'Minimal satu field profil harus diisi',
  });

export const changePasswordSchema = Joi.object({
  current_password: Joi.string().min(1).max(72).required().messages({
    'any.required': 'Password saat ini wajib diisi',
    'string.empty': 'Password saat ini wajib diisi',
  }),
  new_password: strongPasswordSchema.required().messages({
    'any.required': 'Password baru wajib diisi',
    'string.empty': 'Password baru wajib diisi',
  }),
});
