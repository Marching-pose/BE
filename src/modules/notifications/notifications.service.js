import { query } from '../../db/pool.js';
import { AppError } from '../../utils/AppError.js';
import { buildMeta } from '../../utils/pagination.js';

export async function createOrderNotification(
  dbClient,
  { orderId, orderCode, recipientName, institutionName = null, isRepeat = false }
) {
  const actorLabel = institutionName ? `${recipientName} (${institutionName})` : recipientName;
  const title = isRepeat
    ? `Repeat Order ${orderCode}`
    : `Pesanan Baru ${orderCode}`;
  const message = isRepeat
    ? `Repeat order dari ${actorLabel} (${orderCode}) menunggu DP dan konfirmasi.`
    : `Pesanan masuk dari ${actorLabel} (${orderCode}) menunggu DP dan konfirmasi.`;

  await dbClient.query(
    `INSERT INTO admin_notifications (order_id, type, title, message)
     VALUES ($1, $2, $3, $4)`,
    [orderId, isRepeat ? 'repeat_order' : 'new_order', title, message]
  );
}

export async function listAdminNotifications({ unread_only, page, limit }) {
  const conditions = [];
  const params = [];

  if (unread_only) {
    conditions.push('n.is_read = false');
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const offset = (page - 1) * limit;

  const [countRes, unreadRes] = await Promise.all([
    query(`SELECT COUNT(*) AS total FROM admin_notifications n ${whereSql}`, params),
    query('SELECT COUNT(*) AS unread_count FROM admin_notifications WHERE is_read = false'),
  ]);

  const total = countRes.rows[0]?.total ?? 0;
  const unread_count = unreadRes.rows[0]?.unread_count ?? 0;

  const listParams = [...params, limit, offset];
  const { rows } = await query(
    `SELECT
       n.id,
       n.order_id,
       n.type,
       n.title,
       n.message,
       n.is_read,
       n.read_at,
       n.created_at,
       o.order_code,
       o.order_status,
       o.payment_status,
       o.estimated_total,
       o.final_total,
       o.recipient_name
     FROM admin_notifications n
     LEFT JOIN orders o ON o.id = n.order_id
     ${whereSql}
     ORDER BY n.is_read ASC, n.created_at DESC, n.id DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  return {
    items: rows,
    meta: {
      ...buildMeta({ page, limit, total }),
      unread_count,
    },
  };
}

export async function markNotificationRead(id) {
  const { rows } = await query(
    `UPDATE admin_notifications
     SET is_read = true, read_at = COALESCE(read_at, NOW())
     WHERE id = $1
     RETURNING id, order_id, type, title, message, is_read, read_at, created_at`,
    [id]
  );

  if (rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Notifikasi tidak ditemukan');
  }

  return rows[0];
}

export async function markAllNotificationsRead() {
  const { rows } = await query(
    `UPDATE admin_notifications
     SET is_read = true, read_at = COALESCE(read_at, NOW())
     WHERE is_read = false
     RETURNING id`
  );

  return { updated_count: rows.length };
}
