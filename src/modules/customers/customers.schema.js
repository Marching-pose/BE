import Joi from 'joi';

const PHONE_REGEX = /^(\+62|62|0)8[0-9]{7,12}$/;
const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).+$/;

const phoneSchema = Joi.string().trim().pattern(PHONE_REGEX).messages({
  'string.pattern.base': 'Format nomor WhatsApp Indonesia tidak valid',
});

const passwordSchema = Joi.string().min(8).max(72).pattern(PASSWORD_REGEX).messages({
  'string.min': 'Password minimal 8 karakter',
  'string.max': 'Password maksimal 72 karakter',
  'string.pattern.base': 'Password harus mengandung huruf dan angka',
});

export const listCustomersQuerySchema = Joi.object({
  q: Joi.string().trim().max(100).allow('').optional(),
  is_active: Joi.boolean().optional(),
  sort: Joi.string().valid('name', 'newest').default('newest'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

export const customerIdParamSchema = Joi.object({
  id: Joi.number().integer().positive().required().messages({
    'number.base': 'ID pelanggan harus berupa angka',
    'number.integer': 'ID pelanggan harus berupa bilangan bulat',
    'number.positive': 'ID pelanggan tidak valid',
  }),
});

export const createCustomerSchema = Joi.object({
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
  phone_wa: phoneSchema.required().messages({
    'any.required': 'Nomor WhatsApp wajib diisi',
    'string.empty': 'Nomor WhatsApp wajib diisi',
  }),
  institution_name: Joi.string().trim().max(150).allow('', null).optional(),
  address: Joi.string().trim().max(500).allow('', null).optional(),
  province: Joi.string().trim().max(100).allow('', null).optional(),
  password: passwordSchema.allow('', null).optional(),
});

export const updateCustomerSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).optional().messages({
    'string.min': 'Nama minimal 2 karakter',
    'string.max': 'Nama maksimal 120 karakter',
    'string.empty': 'Nama tidak boleh kosong',
  }),
  email: Joi.string()
    .trim()
    .lowercase()
    .email({ tlds: { allow: false } })
    .max(150)
    .optional()
    .messages({
      'string.email': 'Format email tidak valid',
      'string.max': 'Email maksimal 150 karakter',
    }),
  phone_wa: phoneSchema.optional(),
  institution_name: Joi.string().trim().max(150).allow('', null).optional(),
  address: Joi.string().trim().max(500).allow('', null).optional(),
  province: Joi.string().trim().max(100).allow('', null).optional(),
  is_active: Joi.boolean().optional(),
})
  .min(1)
  .messages({
    'object.min': 'Minimal satu field pelanggan harus diisi',
  });
