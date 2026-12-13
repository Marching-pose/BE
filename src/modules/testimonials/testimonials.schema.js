import Joi from 'joi';
import { validateImageUrl } from '../../utils/imageUpload.js';

export const listTestimonialsQuerySchema = Joi.object({
  limit: Joi.number().integer().min(1).max(50).default(6),
});

export const listAdminTestimonialsQuerySchema = Joi.object({
  q: Joi.string().trim().max(100).allow('').optional(),
  is_published: Joi.boolean().optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

export const testimonialIdParamSchema = Joi.object({
  id: Joi.number().integer().positive().required().messages({
    'number.base': 'ID testimoni harus berupa angka',
    'number.integer': 'ID testimoni harus berupa bilangan bulat',
    'number.positive': 'ID testimoni tidak valid',
  }),
});

export const createTestimonialSchema = Joi.object({
  customer_id: Joi.number().integer().positive().allow(null).optional(),
  author_name: Joi.string().trim().min(2).max(120).required().messages({
    'string.min': 'Nama penulis minimal 2 karakter',
    'string.max': 'Nama penulis maksimal 120 karakter',
    'any.required': 'Nama penulis wajib diisi',
    'string.empty': 'Nama penulis wajib diisi',
  }),
  author_role: Joi.string().trim().max(120).allow('', null).optional(),
  institution_name: Joi.string().trim().max(150).allow('', null).optional(),
  rating: Joi.number().integer().min(1).max(5).default(5).messages({
    'number.min': 'Rating minimal 1',
    'number.max': 'Rating maksimal 5',
  }),
  content: Joi.string().trim().min(5).max(2000).required().messages({
    'string.min': 'Isi testimoni minimal 5 karakter',
    'string.max': 'Isi testimoni maksimal 2000 karakter',
    'any.required': 'Isi testimoni wajib diisi',
    'string.empty': 'Isi testimoni wajib diisi',
  }),
  image_url: Joi.string().trim().custom(validateImageUrl).allow('', null).optional(),
  event_date: Joi.string().trim().max(60).allow('', null).optional(),
  is_published: Joi.boolean().default(true).optional(),
});

export const updateTestimonialSchema = Joi.object({
  customer_id: Joi.number().integer().positive().allow(null).optional(),
  author_name: Joi.string().trim().min(2).max(120).optional().messages({
    'string.min': 'Nama penulis minimal 2 karakter',
    'string.max': 'Nama penulis maksimal 120 karakter',
    'string.empty': 'Nama penulis tidak boleh kosong',
  }),
  author_role: Joi.string().trim().max(120).allow('', null).optional(),
  institution_name: Joi.string().trim().max(150).allow('', null).optional(),
  rating: Joi.number().integer().min(1).max(5).allow(null).optional(),
  content: Joi.string().trim().min(5).max(2000).optional().messages({
    'string.min': 'Isi testimoni minimal 5 karakter',
    'string.max': 'Isi testimoni maksimal 2000 karakter',
    'string.empty': 'Isi testimoni tidak boleh kosong',
  }),
  image_url: Joi.string().trim().custom(validateImageUrl).allow('', null).optional(),
  event_date: Joi.string().trim().max(60).allow('', null).optional(),
  is_published: Joi.boolean().optional(),
})
  .min(1)
  .messages({
    'object.min': 'Minimal satu field testimoni harus diisi',
  });
