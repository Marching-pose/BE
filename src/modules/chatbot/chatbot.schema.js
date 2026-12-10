import Joi from 'joi';
import { dateStringSchema } from '../orders/orders.schema.js';

export const customerChatSchema = Joi.object({
  session_id: Joi.string().trim().min(1).max(100).required().messages({
    'any.required': 'session_id wajib diisi',
    'string.empty': 'session_id wajib diisi',
    'string.max': 'session_id maksimal 100 karakter',
  }),
  message: Joi.string().trim().min(1).max(500).required().messages({
    'any.required': 'Pesan wajib diisi',
    'string.empty': 'Pesan tidak boleh kosong',
    'string.max': 'Pesan maksimal 500 karakter',
  }),
});

export const ownerChatSchema = Joi.object({
  message: Joi.string().trim().min(1).max(500).required().messages({
    'any.required': 'Pesan wajib diisi',
    'string.empty': 'Pesan tidak boleh kosong',
    'string.max': 'Pesan maksimal 500 karakter',
  }),
  session_id: Joi.string().trim().min(1).max(100).allow('', null).optional(),
});

export const listChatbotLogsQuerySchema = Joi.object({
  role: Joi.string().valid('guest', 'customer', 'admin').optional(),
  intent: Joi.string().trim().max(40).allow('').optional(),
  status: Joi.string().valid('ok', 'fallback', 'error').optional(),
  session_id: Joi.string().trim().max(100).allow('').optional(),
  from: dateStringSchema.optional(),
  to: dateStringSchema.optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
}).custom((value, helpers) => {
  if (value.from && value.to && value.from > value.to) {
    return helpers.message('Tanggal mulai tidak boleh melebihi tanggal akhir');
  }
  return value;
});
