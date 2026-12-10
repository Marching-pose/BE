import axios from 'axios';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

export function classifyGenaiError(err) {
  if (err instanceof AppError && err.details?.error_code) {
    return err.details.error_code;
  }

  const status = err?.response?.status;
  if (status === 401) {
    return 'GENAI_UNAUTHORIZED';
  }
  if (status === 422) {
    return 'GENAI_BAD_REQUEST';
  }
  if (status === 429) {
    return 'GENAI_RATE_LIMITED';
  }
  if (status === 503) {
    return 'GENAI_UNAVAILABLE';
  }
  if (status === 504) {
    return 'GENAI_TIMEOUT';
  }

  if (err?.code === 'ECONNABORTED' || err?.code === 'ETIMEDOUT') {
    return 'GENAI_TIMEOUT';
  }

  return 'GENAI_NETWORK';
}

function assertPlainObject(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', 'Respons layanan AI tidak valid', {
      details: { error_code: 'GENAI_INVALID_RESPONSE' },
    });
  }
}

export function createGenaiClient({
  baseURL = env.GENAI_BASE_URL,
  apiKey = env.GENAI_API_KEY,
  timeoutMs = env.GENAI_TIMEOUT_MS,
  enabled = env.CHATBOT_ENABLED,
  httpClient = null,
} = {}) {
  const client =
    httpClient ||
    axios.create({
      baseURL,
      timeout: timeoutMs,
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { 'X-API-Key': apiKey } : {}),
      },
    });

  async function postJson(path, body, validateResponse) {
    if (!enabled) {
      throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', 'Chatbot sedang dinonaktifkan', {
        details: { error_code: 'CHATBOT_DISABLED' },
      });
    }

    try {
      const response = await client.post(path, body);
      assertPlainObject(response?.data);
      validateResponse(response.data);
      return response.data;
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      const errorCode = classifyGenaiError(err);
      throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', 'Layanan AI sedang tidak tersedia', {
        details: { error_code: errorCode },
      });
    }
  }

  async function chatCustomer({ message, session_id }) {
    if (!enabled) {
      throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', 'Chatbot sedang dinonaktifkan', {
        details: { error_code: 'CHATBOT_DISABLED' },
      });
    }

    if (!baseURL && !httpClient) {
      return {
        answer:
          'Mode mock aktif (GENAI_BASE_URL belum diisi). Untuk informasi katalog dan harga final, silakan hubungi owner Marching Pose.',
        intent: 'mock_info',
        confidence: 1,
        route: 'mock',
        handoff: false,
        fallback: false,
        whatsapp_url: null,
        sources: [],
        session_id,
      };
    }

    return postJson('/api/v1/chat/customer', { message, session_id }, (data) => {
      if (typeof data.answer !== 'string') {
        throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', 'Respons layanan AI tidak valid', {
          details: { error_code: 'GENAI_INVALID_RESPONSE' },
        });
      }
    });
  }

  async function chatOwner({ question, sales_context }) {
    if (!enabled) {
      throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', 'Chatbot sedang dinonaktifkan', {
        details: { error_code: 'CHATBOT_DISABLED' },
      });
    }

    if (!baseURL && !httpClient) {
      const month = sales_context?.bulan_ini;
      return {
        answer: `Mode mock aktif. Tercatat ${month?.jumlah_pesanan ?? 0} pesanan pada periode ${month?.periode ?? '-'}.`,
      };
    }

    return postJson('/api/v1/chat/owner', { question, sales_context }, (data) => {
      if (typeof data.answer !== 'string') {
        throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', 'Respons layanan AI tidak valid', {
          details: { error_code: 'GENAI_INVALID_RESPONSE' },
        });
      }
    });
  }

  async function predictIntent(text) {
    if (!enabled) {
      throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', 'Chatbot sedang dinonaktifkan', {
        details: { error_code: 'CHATBOT_DISABLED' },
      });
    }

    if (!baseURL && !httpClient) {
      return {
        intent: 'tanya_produk',
        confidence: 1,
        probabilities: { tanya_produk: 1 },
      };
    }

    return postJson('/api/v1/predict-intent', { text }, (data) => {
      if (typeof data.intent !== 'string') {
        throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', 'Respons layanan AI tidak valid', {
          details: { error_code: 'GENAI_INVALID_RESPONSE' },
        });
      }
    });
  }

  return {
    chatCustomer,
    chatOwner,
    predictIntent,
  };
}

const defaultClient = createGenaiClient();

export const chatCustomer = (payload) => defaultClient.chatCustomer(payload);
export const chatOwner = (payload) => defaultClient.chatOwner(payload);
export const predictIntent = (text) => defaultClient.predictIntent(text);
