import Joi from 'joi';

export const listProductsQuerySchema = Joi.object({
  category: Joi.string().trim().max(120).allow('').optional(),
  q: Joi.string().trim().max(100).allow('').optional(),
  available: Joi.string().valid('true', 'all').default('true'),
  sort: Joi.string().valid('name', 'price_asc', 'price_desc', 'newest').default('name'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

export const productIdParamSchema = Joi.object({
  id: Joi.number().integer().positive().required().messages({
    'number.base': 'ID produk harus berupa angka',
    'number.integer': 'ID produk harus berupa bilangan bulat',
    'number.positive': 'ID produk harus lebih dari 0',
  }),
});

export const createProductSchema = Joi.object({
  category_id: Joi.number().integer().positive().required().messages({
    'number.base': 'ID kategori harus berupa angka',
    'number.positive': 'ID kategori tidak valid',
    'any.required': 'Kategori wajib dipilih',
  }),
  name: Joi.string().trim().min(2).max(150).required().messages({
    'string.min': 'Nama produk minimal 2 karakter',
    'string.max': 'Nama produk maksimal 150 karakter',
    'any.required': 'Nama produk wajib diisi',
    'string.empty': 'Nama produk wajib diisi',
  }),
  description: Joi.string().trim().max(2000).allow('', null).optional(),
  base_price: Joi.number().min(0).allow(null).optional().messages({
    'number.min': 'Harga acuan tidak boleh negatif',
  }),
  default_material: Joi.string().trim().max(100).allow('', null).optional(),
  default_size_info: Joi.string().trim().max(100).allow('', null).optional(),
  image_url: Joi.string()
    .trim()
    .uri({ scheme: ['http', 'https'] })
    .max(1000)
    .allow('', null)
    .optional()
    .messages({
      'string.uri': 'Format URL gambar tidak valid',
    }),
  is_available: Joi.boolean().default(true).optional(),
});

export const updateProductSchema = Joi.object({
  category_id: Joi.number().integer().positive().optional().messages({
    'number.base': 'ID kategori harus berupa angka',
    'number.positive': 'ID kategori tidak valid',
  }),
  name: Joi.string().trim().min(2).max(150).optional().messages({
    'string.min': 'Nama produk minimal 2 karakter',
    'string.max': 'Nama produk maksimal 150 karakter',
    'string.empty': 'Nama produk tidak boleh kosong',
  }),
  description: Joi.string().trim().max(2000).allow('', null).optional(),
  base_price: Joi.number().min(0).allow(null).optional().messages({
    'number.min': 'Harga acuan tidak boleh negatif',
  }),
  default_material: Joi.string().trim().max(100).allow('', null).optional(),
  default_size_info: Joi.string().trim().max(100).allow('', null).optional(),
  image_url: Joi.string()
    .trim()
    .uri({ scheme: ['http', 'https'] })
    .max(1000)
    .allow('', null)
    .optional()
    .messages({
      'string.uri': 'Format URL gambar tidak valid',
    }),
  is_available: Joi.boolean().optional(),
})
  .min(1)
  .messages({
    'object.min': 'Minimal satu field produk harus diisi',
  });
