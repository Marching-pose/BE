import Joi from 'joi';
import { ORDER_STATUSES } from './orderStatus.js';

const PHONE_REGEX = /^(\+62|62|0)8[0-9]{7,12}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(value) {
  const [year, month, day] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day
  );
}

export const dateStringSchema = Joi.string()
  .trim()
  .pattern(DATE_REGEX)
  .custom((value, helpers) => {
    if (!isValidCalendarDate(value)) {
      return helpers.error('any.invalid');
    }
    return value;
  })
  .messages({
    'string.pattern.base': 'Format tanggal harus YYYY-MM-DD',
    'any.invalid': 'Tanggal tidak valid pada kalender',
  });

const orderItemInputSchema = Joi.object({
  product_id: Joi.number().integer().positive().required().messages({
    'number.base': 'ID produk harus berupa angka',
    'number.positive': 'ID produk tidak valid',
    'any.required': 'ID produk wajib diisi',
  }),
  quantity: Joi.number().integer().min(1).max(10000).required().messages({
    'number.base': 'Jumlah harus berupa angka',
    'number.integer': 'Jumlah harus bilangan bulat',
    'number.min': 'Jumlah minimal 1',
    'number.max': 'Jumlah maksimal 10000',
    'any.required': 'Jumlah wajib diisi',
  }),
  material_spec: Joi.string().trim().max(120).allow('', null).optional(),
  size_spec: Joi.string().trim().max(120).allow('', null).optional(),
  customer_notes: Joi.string().trim().max(1000).allow('', null).optional(),
});

export const createOrderSchema = Joi.object({
  recipient_name: Joi.string().trim().min(2).max(120).required().messages({
    'string.min': 'Nama penerima minimal 2 karakter',
    'string.max': 'Nama penerima maksimal 120 karakter',
    'any.required': 'Nama penerima wajib diisi',
    'string.empty': 'Nama penerima wajib diisi',
  }),
  recipient_phone: Joi.string().trim().pattern(PHONE_REGEX).required().messages({
    'string.pattern.base': 'Format nomor WhatsApp penerima tidak valid',
    'any.required': 'Nomor telepon penerima wajib diisi',
    'string.empty': 'Nomor telepon penerima wajib diisi',
  }),
  shipping_address: Joi.string().trim().min(10).max(500).required().messages({
    'string.min': 'Alamat pengiriman minimal 10 karakter',
    'string.max': 'Alamat pengiriman maksimal 500 karakter',
    'any.required': 'Alamat pengiriman wajib diisi',
    'string.empty': 'Alamat pengiriman wajib diisi',
  }),
  shipping_province: Joi.string().trim().max(100).allow('', null).optional(),
  institution_name: Joi.string().trim().max(150).allow('', null).optional(),
  payment_scheme: Joi.string().valid('dp_50', 'full_payment').required().messages({
    'any.only': 'Skema pembayaran harus dp_50 atau full_payment',
    'any.required': 'Skema pembayaran wajib dipilih',
  }),
  items: Joi.array().items(orderItemInputSchema).min(1).max(20).required().messages({
    'array.min': 'Minimal 1 produk harus dipilih',
    'array.max': 'Maksimal 20 item per pesanan',
    'any.required': 'Daftar item pesanan wajib diisi',
  }),
});

export const listCustomerOrdersQuerySchema = Joi.object({
  order_status: Joi.string()
    .valid(...ORDER_STATUSES)
    .optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

export const orderIdParamSchema = Joi.object({
  id: Joi.number().integer().positive().required().messages({
    'number.base': 'ID pesanan harus berupa angka',
    'number.integer': 'ID pesanan harus berupa bilangan bulat',
    'number.positive': 'ID pesanan tidak valid',
  }),
});

export const listAdminOrdersQuerySchema = Joi.object({
  q: Joi.string().trim().max(100).allow('').optional(),
  order_status: Joi.string()
    .valid(...ORDER_STATUSES)
    .optional(),
  payment_status: Joi.string().valid('unpaid', 'dp_paid', 'paid').optional(),
  customer_id: Joi.number().integer().positive().optional(),
  from: dateStringSchema.optional(),
  to: dateStringSchema.optional(),
  sort: Joi.string().valid('newest', 'oldest', 'total_desc').default('newest'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
}).custom((value, helpers) => {
  if (value.from && value.to && value.from > value.to) {
    return helpers.message('Tanggal mulai tidak boleh melebihi tanggal akhir');
  }
  return value;
});

const adminOrderItemSchema = Joi.object({
  product_id: Joi.number().integer().positive().allow(null).optional(),
  product_name: Joi.when('product_id', {
    is: Joi.number().integer().positive(),
    then: Joi.string().trim().min(2).max(150).allow('', null).optional(),
    otherwise: Joi.string().trim().min(2).max(150).required().messages({
      'any.required': 'Nama produk wajib diisi untuk item custom',
      'string.empty': 'Nama produk wajib diisi untuk item custom',
      'string.min': 'Nama produk minimal 2 karakter',
    }),
  }),
  category_name: Joi.string().trim().max(100).allow('', null).optional(),
  quantity: Joi.number().integer().min(1).max(10000).required().messages({
    'number.min': 'Jumlah minimal 1',
    'number.max': 'Jumlah maksimal 10000',
    'any.required': 'Jumlah wajib diisi',
  }),
  unit_price: Joi.number().min(0).required().messages({
    'number.min': 'Harga satuan tidak boleh negatif',
    'any.required': 'Harga satuan wajib diisi',
  }),
  material_spec: Joi.string().trim().max(120).allow('', null).optional(),
  size_spec: Joi.string().trim().max(120).allow('', null).optional(),
  customer_notes: Joi.string().trim().max(1000).allow('', null).optional(),
});

export const adminCreateOrderSchema = Joi.object({
  customer_id: Joi.number().integer().positive().required().messages({
    'any.required': 'Pelanggan wajib dipilih',
    'number.positive': 'ID pelanggan tidak valid',
  }),
  recipient_name: Joi.string().trim().min(2).max(120).allow('', null).optional(),
  recipient_phone: Joi.string()
    .trim()
    .pattern(PHONE_REGEX)
    .allow('', null)
    .optional()
    .messages({
      'string.pattern.base': 'Format nomor WhatsApp penerima tidak valid',
    }),
  shipping_address: Joi.string().trim().min(10).max(500).allow('', null).optional(),
  shipping_province: Joi.string().trim().max(100).allow('', null).optional(),
  institution_name: Joi.string().trim().max(150).allow('', null).optional(),
  payment_scheme: Joi.string().valid('dp_50', 'full_payment').required().messages({
    'any.only': 'Skema pembayaran harus dp_50 atau full_payment',
    'any.required': 'Skema pembayaran wajib dipilih',
  }),
  items: Joi.array().items(adminOrderItemSchema).min(1).max(20).required().messages({
    'array.min': 'Minimal 1 item pesanan harus diisi',
    'array.max': 'Maksimal 20 item per pesanan',
    'any.required': 'Daftar item pesanan wajib diisi',
  }),
  final_total: Joi.number().min(0).allow(null).optional().messages({
    'number.min': 'Total final tidak boleh negatif',
  }),
  admin_notes: Joi.string().trim().max(2000).allow('', null).optional(),
});

export const adminUpdateOrderSchema = Joi.object({
  recipient_name: Joi.string().trim().min(2).max(120).optional(),
  recipient_phone: Joi.string().trim().pattern(PHONE_REGEX).optional().messages({
    'string.pattern.base': 'Format nomor WhatsApp penerima tidak valid',
  }),
  shipping_address: Joi.string().trim().min(10).max(500).optional(),
  shipping_province: Joi.string().trim().max(100).allow('', null).optional(),
  payment_scheme: Joi.string().valid('dp_50', 'full_payment').optional(),
  admin_notes: Joi.string().trim().max(2000).allow('', null).optional(),
  items: Joi.array().items(adminOrderItemSchema).min(1).max(20).optional(),
  final_total: Joi.number().min(0).optional().messages({
    'number.min': 'Total final tidak boleh negatif',
  }),
})
  .min(1)
  .messages({
    'object.min': 'Minimal satu field pesanan harus diisi',
  });

export const adminUpdateOrderStatusSchema = Joi.object({
  order_status: Joi.string()
    .valid(...ORDER_STATUSES)
    .required()
    .messages({
      'any.only': 'Status pesanan tidak valid',
      'any.required': 'Status pesanan wajib diisi',
    }),
  note: Joi.string().trim().max(500).allow('', null).optional(),
});
