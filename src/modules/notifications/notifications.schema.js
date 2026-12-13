import Joi from 'joi';

export const listNotificationsQuerySchema = Joi.object({
  unread_only: Joi.boolean().default(false),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
});

export const notificationIdParamSchema = Joi.object({
  id: Joi.number().integer().positive().required().messages({
    'number.base': 'ID notifikasi harus berupa angka',
    'number.integer': 'ID notifikasi harus berupa bilangan bulat',
    'number.positive': 'ID notifikasi tidak valid',
  }),
});
