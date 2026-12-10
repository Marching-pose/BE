import Joi from 'joi';
import { dateStringSchema } from '../orders/orders.schema.js';

export const reportRangeQuerySchema = Joi.object({
  from: dateStringSchema.optional(),
  to: dateStringSchema.optional(),
});

export const salesTrendQuerySchema = Joi.object({
  from: dateStringSchema.optional(),
  to: dateStringSchema.optional(),
  interval: Joi.string().valid('day', 'week', 'month').default('month'),
});

export const topProductsQuerySchema = Joi.object({
  from: dateStringSchema.optional(),
  to: dateStringSchema.optional(),
  limit: Joi.number().integer().min(1).max(20).default(5),
  by: Joi.string().valid('quantity', 'value').default('quantity'),
});

export const exportOrdersCsvQuerySchema = Joi.object({
  from: dateStringSchema.optional(),
  to: dateStringSchema.optional(),
  mask: Joi.boolean().default(true),
});
