import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { query } from '../../db/pool.js';
import { chatCustomer, chatOwner, classifyGenaiError } from '../../integrations/genaiClient.js';
import { buildMeta } from '../../utils/pagination.js';
import { buildWaUrl } from '../../utils/whatsapp.js';
import { buildOwnerFallbackReply } from '../reports/reports.helpers.js';
import { buildSalesContext } from '../reports/reports.service.js';

export const CUSTOMER_FALLBACK_REPLY =
  'Maaf, asisten sedang tidak dapat menjawab. Silakan hubungi owner Marching Pose lewat WhatsApp.';

function getOwnerWaUrl() {
  return buildWaUrl(
    env.OWNER_WHATSAPP_NUMBER,
    'Halo Marching Pose, saya ingin bertanya tentang produk dan pemesanan.'
  );
}

async function saveChatbotLog(entry) {
  try {
    await query(
      `INSERT INTO chatbot_logs (
         session_id,
         user_id,
         actor_role,
         user_message,
         bot_reply,
         intent,
         intent_confidence,
         route,
         handoff,
         fallback,
         sources,
         status,
         error_code,
         latency_ms
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $14)`,
      [
        entry.session_id,
        entry.user_id ?? null,
        entry.actor_role,
        entry.user_message,
        entry.bot_reply,
        entry.intent ?? null,
        entry.intent_confidence ?? null,
        entry.route ?? null,
        Boolean(entry.handoff),
        Boolean(entry.fallback),
        JSON.stringify(entry.sources ?? []),
        entry.status,
        entry.error_code ?? null,
        entry.latency_ms ?? null,
      ]
    );
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'error',
        service: 'chatbot_log',
        message: 'Failed to persist chatbot log',
        error: err?.message || 'Unknown error',
      })
    );
  }
}

export async function handleCustomerChat({ session_id, message }, user) {
  const startedAt = Date.now();
  const actorRole = user ? user.role : 'guest';
  const userId = user ? user.id : null;

  try {
    const aiRes = await chatCustomer({ message, session_id });
    const latencyMs = Date.now() - startedAt;
    const handoff = Boolean(aiRes.handoff);
    const fallback = Boolean(aiRes.fallback);
    const waUrl = aiRes.whatsapp_url ?? (handoff ? getOwnerWaUrl() : null);
    const sources = Array.isArray(aiRes.sources) ? aiRes.sources : [];
    const reply = aiRes.answer;
    const resolvedSessionId = aiRes.session_id || session_id;

    await saveChatbotLog({
      session_id: resolvedSessionId,
      user_id: userId,
      actor_role: actorRole,
      user_message: message,
      bot_reply: reply,
      intent: aiRes.intent ?? null,
      intent_confidence: aiRes.confidence ?? null,
      route: aiRes.route ?? null,
      handoff,
      fallback,
      sources,
      status: fallback ? 'fallback' : 'ok',
      error_code: null,
      latency_ms: latencyMs,
    });

    return {
      reply,
      intent: aiRes.intent ?? null,
      confidence: aiRes.confidence ?? null,
      route: aiRes.route ?? null,
      handoff,
      fallback,
      wa_url: waUrl,
      sources,
      session_id: resolvedSessionId,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const errorCode = classifyGenaiError(err);

    console.error(
      JSON.stringify({
        level: 'error',
        service: 'chatbot_customer',
        error_code: errorCode,
        message:
          errorCode === 'GENAI_UNAUTHORIZED'
            ? 'GENAI_API_KEY ditolak oleh layanan GenAI'
            : 'Layanan GenAI gagal merespons',
      })
    );

    const waUrl = getOwnerWaUrl();

    await saveChatbotLog({
      session_id,
      user_id: userId,
      actor_role: actorRole,
      user_message: message,
      bot_reply: CUSTOMER_FALLBACK_REPLY,
      intent: null,
      intent_confidence: null,
      route: 'fallback',
      handoff: true,
      fallback: true,
      sources: [],
      status: 'fallback',
      error_code: errorCode,
      latency_ms: latencyMs,
    });

    return {
      reply: CUSTOMER_FALLBACK_REPLY,
      intent: null,
      confidence: null,
      route: 'fallback',
      handoff: true,
      fallback: true,
      wa_url: waUrl,
      sources: [],
      session_id,
    };
  }
}

export async function handleOwnerChat({ message, session_id }, adminUser) {
  const startedAt = Date.now();
  const effectiveSessionId = session_id || crypto.randomUUID();
  const salesContext = await buildSalesContext();

  try {
    const aiRes = await chatOwner({ question: message, sales_context: salesContext });
    const latencyMs = Date.now() - startedAt;

    await saveChatbotLog({
      session_id: effectiveSessionId,
      user_id: adminUser.id,
      actor_role: 'admin',
      user_message: message,
      bot_reply: aiRes.answer,
      intent: 'owner_sales_summary',
      intent_confidence: null,
      route: 'owner_rag',
      handoff: false,
      fallback: false,
      sources: ['sales_context'],
      status: 'ok',
      error_code: null,
      latency_ms: latencyMs,
    });

    return {
      reply: aiRes.answer,
      fallback: false,
      data_used: salesContext,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const errorCode = classifyGenaiError(err);

    console.error(
      JSON.stringify({
        level: 'error',
        service: 'chatbot_owner',
        error_code: errorCode,
        message:
          errorCode === 'GENAI_UNAUTHORIZED'
            ? 'GENAI_API_KEY ditolak oleh layanan GenAI'
            : 'Layanan GenAI gagal merespons untuk owner',
      })
    );

    const fallbackReply = buildOwnerFallbackReply(salesContext);

    await saveChatbotLog({
      session_id: effectiveSessionId,
      user_id: adminUser.id,
      actor_role: 'admin',
      user_message: message,
      bot_reply: fallbackReply,
      intent: 'owner_sales_summary',
      intent_confidence: null,
      route: 'fallback',
      handoff: false,
      fallback: true,
      sources: ['sales_context'],
      status: 'fallback',
      error_code: errorCode,
      latency_ms: latencyMs,
    });

    return {
      reply: fallbackReply,
      fallback: true,
      data_used: salesContext,
    };
  }
}

export async function listChatbotLogs({
  role,
  intent,
  status,
  session_id,
  from,
  to,
  page,
  limit,
}) {
  const conditions = [];
  const params = [];

  if (role) {
    params.push(role);
    conditions.push(`actor_role = $${params.length}`);
  }
  if (intent) {
    params.push(intent);
    conditions.push(`intent = $${params.length}`);
  }
  if (status) {
    params.push(status);
    conditions.push(`status = $${params.length}`);
  }
  if (session_id) {
    params.push(session_id);
    conditions.push(`session_id = $${params.length}`);
  }
  if (from) {
    params.push(from);
    conditions.push(`(created_at AT TIME ZONE 'Asia/Jakarta')::date >= $${params.length}::date`);
  }
  if (to) {
    params.push(to);
    conditions.push(`(created_at AT TIME ZONE 'Asia/Jakarta')::date <= $${params.length}::date`);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const offset = (page - 1) * limit;

  const countRes = await query(
    `SELECT COUNT(*) AS total
     FROM chatbot_logs
     ${whereSql}`,
    params
  );
  const total = countRes.rows[0]?.total ?? 0;

  const listParams = [...params, limit, offset];
  const { rows } = await query(
    `SELECT
       id,
       session_id,
       actor_role,
       user_message,
       bot_reply,
       intent,
       intent_confidence,
       route,
       handoff,
       fallback,
       sources,
       status,
       error_code,
       latency_ms,
       created_at
     FROM chatbot_logs
     ${whereSql}
     ORDER BY created_at DESC, id DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  return {
    items: rows,
    meta: buildMeta({ page, limit, total }),
  };
}
