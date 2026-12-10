import Joi from 'joi';
import { dateStringSchema } from '../orders/orders.schema.js';

export const paymentIdParamSchema = Joi.object({
  id: Joi.number().integer().positive().required().messages({
    'number.base': 'ID pembayaran harus berupa angka',
    'number.integer': 'ID pembayaran harus berupa bilangan bulat',
    'number.positive': 'ID pembayaran tidak valid',
  }),
});

export const createPaymentSchema = Joi.object({
  amount: Joi.number().positive().precision(2).required().messages({
    'number.base': 'Nominal pembayaran harus berupa angka',
    'number.positive': 'Nominal pembayaran harus lebih dari 0',
    'any.required': 'Nominal pembayaran wajib diisi',
  }),
  payment_type: Joi.string().valid('dp', 'pelunasan').required().messages({
    'any.only': 'Tipe pembayaran harus dp atau pelunasan',
    'any.required': 'Tipe pembayaran wajib dipilih',
  }),
  method: Joi.string()
    .valid('transfer', 'tunai', 'qris', 'lainnya')
    .allow(null)
    .optional()
    .messages({
      'any.only': 'Metode pembayaran harus transfer, tunai, qris, atau lainnya',
    }),
  paid_at: Joi.date().iso().max('now').optional().messages({
    'date.format': 'Format tanggal pembayaran harus ISO 8601',
    'date.max': 'Tanggal pembayaran tidak boleh di masa depan',
  }),
  note: Joi.string().trim().max(500).allow('', null).optional(),
});

export const listPaymentsQuerySchema = Joi.object({
  from: dateStringSchema.optional(),
  to: dateStringSchema.optional(),
  payment_type: Joi.string().valid('dp', 'pelunasan').optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
}).custom((value, helpers) => {
  if (value.from && value.to && value.from > value.to) {
    return helpers.message('Tanggal mulai tidak boleh melebihi tanggal akhir');
  }
  return value;
});
