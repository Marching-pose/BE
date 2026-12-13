import 'dotenv/config';
import Joi from 'joi';

const envSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  PORT: Joi.number().integer().min(1).max(65535).default(3000),
  CORS_ORIGINS: Joi.string().allow('').default('http://localhost:5173'),
  DATABASE_URL: Joi.string().trim().required(),
  TEST_DATABASE_URL: Joi.string().trim().allow('').default(''),
  JWT_SECRET: Joi.string().min(32).required(),
  JWT_EXPIRES_IN: Joi.string().trim().default('1d'),
  BCRYPT_ROUNDS: Joi.number().integer().min(4).max(15).default(10),
  OWNER_WHATSAPP_NUMBER: Joi.string().trim().allow('').default(''),
  CHATBOT_ENABLED: Joi.boolean().default(true),
  GENAI_BASE_URL: Joi.string().trim().allow('').default(''),
  GENAI_API_KEY: Joi.string().trim().allow('').default(''),
  GENAI_TIMEOUT_MS: Joi.number().integer().min(1000).max(25000).default(20000),
  SUPABASE_URL: Joi.string().trim().allow('').default(''),
  SUPABASE_SECRET_KEY: Joi.string().trim().allow('').default(''),
  SUPABASE_SERVICE_ROLE_KEY: Joi.string().trim().allow('').default(''),
  SUPABASE_STORAGE_BUCKET: Joi.string().trim().default('marching-pose-media'),
});

export function parseEnv(rawEnv) {
  const { value, error } = envSchema.validate(rawEnv, {
    abortEarly: false,
    stripUnknown: true,
  });

  if (error) {
    const keys = error.details.map((d) => d.path.join('.')).join(', ');
    throw new Error(`Invalid environment configuration for: ${keys}`);
  }

  const corsOrigins = value.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (value.NODE_ENV === 'production' && corsOrigins.includes('*')) {
    throw new Error('Invalid environment configuration: CORS_ORIGINS cannot include "*" in production');
  }

  return {
    ...value,
    corsOrigins,
    supabaseStorageKey: value.SUPABASE_SECRET_KEY || value.SUPABASE_SERVICE_ROLE_KEY || '',
  };
}

export const env = parseEnv(process.env);
