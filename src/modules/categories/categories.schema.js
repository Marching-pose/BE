import Joi from 'joi';

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const categoryIdParamSchema = Joi.object({
  id: Joi.number().integer().positive().required().messages({
    'number.base': 'ID kategori harus berupa angka',
    'number.integer': 'ID kategori harus berupa bilangan bulat',
    'number.positive': 'ID kategori tidak valid',
  }),
});

export const createCategorySchema = Joi.object({
  name: Joi.string().trim().min(2).max(100).required().messages({
    'string.min': 'Nama kategori minimal 2 karakter',
    'string.max': 'Nama kategori maksimal 100 karakter',
    'any.required': 'Nama kategori wajib diisi',
    'string.empty': 'Nama kategori wajib diisi',
  }),
  slug: Joi.string().trim().lowercase().max(120).pattern(SLUG_REGEX).allow('', null).optional().messages({
    'string.pattern.base': 'Slug hanya boleh berisi huruf kecil, angka, dan tanda hubung',
  }),
  description: Joi.string().trim().max(500).allow('', null).optional(),
});

export const updateCategorySchema = Joi.object({
  name: Joi.string().trim().min(2).max(100).optional().messages({
    'string.min': 'Nama kategori minimal 2 karakter',
    'string.max': 'Nama kategori maksimal 100 karakter',
    'string.empty': 'Nama kategori tidak boleh kosong',
  }),
  slug: Joi.string().trim().lowercase().max(120).pattern(SLUG_REGEX).allow('', null).optional().messages({
    'string.pattern.base': 'Slug hanya boleh berisi huruf kecil, angka, dan tanda hubung',
  }),
  description: Joi.string().trim().max(500).allow('', null).optional(),
})
  .min(1)
  .messages({
    'object.min': 'Minimal satu field kategori harus diisi',
  });
