import { query } from '../../db/pool.js';
import { roundMoney } from '../../utils/money.js';
import { groupSalesByRegion } from '../../utils/region.js';
import {
  buildOrdersByStatusMap,
  buildOrdersCsv,
  formatWibIsoTimestamp,
  getCurrentWibMonthRange,
  getSalesContextDateWindows,
  mergeTrendSeries,
  resolveReportPeriod,
} from './reports.helpers.js';

const INTERVAL_WHITELIST = {
  day: 'day',
  week: 'week',
  month: 'month',
};

const TOP_ORDER_BY = {
  quantity: 'total_quantity DESC, total_value DESC',
  value: 'total_value DESC, total_quantity DESC',
};

function isAllTimeRange({ period, all_time } = {}) {
  return period === 'all' || all_time === true;
}

export async function getSalesSummary({ from, to, period, all_time } = {}, now = new Date()) {
  if (isAllTimeRange({ period, all_time })) {
    const [ordersRes, paymentsRes, piutangRes, statusRes] = await Promise.all([
      query(
        `SELECT
           COUNT(*) FILTER (WHERE order_status <> 'dibatalkan') AS total_orders,
           COALESCE(SUM(final_total) FILTER (WHERE order_status <> 'dibatalkan'), 0) AS omzet,
           to_char(MIN((created_at AT TIME ZONE 'Asia/Jakarta')::date), 'YYYY-MM-DD') AS min_date,
           to_char(MAX((created_at AT TIME ZONE 'Asia/Jakarta')::date), 'YYYY-MM-DD') AS max_date
         FROM orders`
      ),
      query(
        `SELECT
           COUNT(*) AS total_transactions,
           COALESCE(SUM(amount), 0) AS pemasukan_diterima
         FROM payments`
      ),
      query(
        `SELECT COALESCE(SUM(final_total - paid_amount), 0) AS piutang
         FROM orders
         WHERE order_status <> 'dibatalkan'
           AND final_total IS NOT NULL
           AND payment_status <> 'paid'`
      ),
      query(
        `SELECT order_status, COUNT(*) AS count
         FROM orders
         GROUP BY order_status`
      ),
    ]);

    const totalOrders = Number(ordersRes.rows[0]?.total_orders ?? 0);
    const omzet = roundMoney(ordersRes.rows[0]?.omzet ?? 0);
    const totalTransactions = Number(paymentsRes.rows[0]?.total_transactions ?? 0);
    const pemasukanDiterima = roundMoney(paymentsRes.rows[0]?.pemasukan_diterima ?? 0);
    const piutang = roundMoney(piutangRes.rows[0]?.piutang ?? 0);
    const averageOrderValue = totalOrders > 0 ? Math.round(omzet / totalOrders) : 0;

    return {
      period: {
        from: ordersRes.rows[0]?.min_date ?? null,
        to: ordersRes.rows[0]?.max_date ?? null,
        all_time: true,
      },
      total_orders: totalOrders,
      omzet,
      total_transactions: totalTransactions,
      pemasukan_diterima: pemasukanDiterima,
      piutang,
      average_order_value: averageOrderValue,
      orders_by_status: buildOrdersByStatusMap(statusRes.rows),
    };
  }

  const { from: periodFrom, to: periodTo } = resolveReportPeriod({ from, to }, now);

  const [ordersRes, paymentsRes, piutangRes, statusRes] = await Promise.all([
    query(
      `SELECT
         COUNT(*) FILTER (WHERE order_status <> 'dibatalkan') AS total_orders,
         COALESCE(SUM(final_total) FILTER (WHERE order_status <> 'dibatalkan'), 0) AS omzet
       FROM orders
       WHERE (created_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $1::date AND $2::date`,
      [periodFrom, periodTo]
    ),
    query(
      `SELECT
         COUNT(*) AS total_transactions,
         COALESCE(SUM(amount), 0) AS pemasukan_diterima
       FROM payments
       WHERE (paid_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $1::date AND $2::date`,
      [periodFrom, periodTo]
    ),
    query(
      `SELECT COALESCE(SUM(final_total - paid_amount), 0) AS piutang
       FROM orders
       WHERE order_status <> 'dibatalkan'
         AND final_total IS NOT NULL
         AND payment_status <> 'paid'`
    ),
    query(
      `SELECT order_status, COUNT(*) AS count
       FROM orders
       WHERE (created_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $1::date AND $2::date
       GROUP BY order_status`,
      [periodFrom, periodTo]
    ),
  ]);

  const totalOrders = Number(ordersRes.rows[0]?.total_orders ?? 0);
  const omzet = roundMoney(ordersRes.rows[0]?.omzet ?? 0);
  const totalTransactions = Number(paymentsRes.rows[0]?.total_transactions ?? 0);
  const pemasukanDiterima = roundMoney(paymentsRes.rows[0]?.pemasukan_diterima ?? 0);
  const piutang = roundMoney(piutangRes.rows[0]?.piutang ?? 0);
  const averageOrderValue = totalOrders > 0 ? Math.round(omzet / totalOrders) : 0;

  return {
    period: { from: periodFrom, to: periodTo },
    total_orders: totalOrders,
    omzet,
    total_transactions: totalTransactions,
    pemasukan_diterima: pemasukanDiterima,
    piutang,
    average_order_value: averageOrderValue,
    orders_by_status: buildOrdersByStatusMap(statusRes.rows),
  };
}

export async function getSalesTrend({ from, to, interval = 'month' } = {}, now = new Date()) {
  const { from: periodFrom, to: periodTo } = resolveReportPeriod({ from, to }, now);
  const unit = INTERVAL_WHITELIST[interval] || 'month';

  const [orderRes, paymentRes] = await Promise.all([
    query(
      `SELECT
         to_char(date_trunc('${unit}', created_at AT TIME ZONE 'Asia/Jakarta'), 'YYYY-MM-DD') AS period,
         COUNT(*) AS orders,
         COALESCE(SUM(final_total), 0) AS omzet
       FROM orders
       WHERE order_status <> 'dibatalkan'
         AND (created_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $1::date AND $2::date
       GROUP BY 1
       ORDER BY 1 ASC`,
      [periodFrom, periodTo]
    ),
    query(
      `SELECT
         to_char(date_trunc('${unit}', paid_at AT TIME ZONE 'Asia/Jakarta'), 'YYYY-MM-DD') AS period,
         COALESCE(SUM(amount), 0) AS pemasukan
       FROM payments
       WHERE (paid_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $1::date AND $2::date
       GROUP BY 1
       ORDER BY 1 ASC`,
      [periodFrom, periodTo]
    ),
  ]);

  return mergeTrendSeries({
    from: periodFrom,
    to: periodTo,
    interval: unit,
    orderRows: orderRes.rows,
    paymentRows: paymentRes.rows,
  });
}

export async function getTopProducts(
  { from, to, limit = 5, by = 'quantity', period, all_time } = {},
  now = new Date()
) {
  const orderBy = TOP_ORDER_BY[by] || TOP_ORDER_BY.quantity;
  const allTime = isAllTimeRange({ period, all_time });
  const range = allTime ? null : resolveReportPeriod({ from, to }, now);

  const dateFilter = allTime
    ? ''
    : "AND (o.created_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $1::date AND $2::date";
  const limitPlaceholder = allTime ? '$1' : '$3';
  const params = allTime ? [limit] : [range.from, range.to, limit];

  const { rows } = await query(
    `SELECT
       COALESCE(oi.product_name_snapshot, 'Tanpa nama') AS product_name,
       oi.category_name_snapshot AS category_name,
       SUM(oi.quantity) AS total_quantity,
       COUNT(DISTINCT oi.order_id) AS order_count,
       COALESCE(SUM(oi.subtotal_snapshot), 0) AS total_value
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     WHERE o.order_status <> 'dibatalkan'
       ${dateFilter}
     GROUP BY 1, 2
     ORDER BY ${orderBy}
     LIMIT ${limitPlaceholder}`,
    params
  );

  return rows.map((row) => ({
    product_name: row.product_name,
    category_name: row.category_name ?? null,
    total_quantity: Number(row.total_quantity ?? 0),
    order_count: Number(row.order_count ?? 0),
    total_value: roundMoney(row.total_value ?? 0),
  }));
}

export async function getDashboardSummary(now = new Date()) {
  const { from, to } = getCurrentWibMonthRange(now);

  const [statusRes, monthOrdersRes, monthPaymentsRes, receivableRes, latestRes] = await Promise.all([
    query('SELECT order_status, COUNT(*) AS count FROM orders GROUP BY order_status'),
    query(
      `SELECT
         COUNT(*) FILTER (WHERE order_status <> 'dibatalkan') AS total_orders,
         COALESCE(SUM(final_total) FILTER (WHERE order_status <> 'dibatalkan'), 0) AS omzet
       FROM orders
       WHERE (created_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $1::date AND $2::date`,
      [from, to]
    ),
    query(
      `SELECT COALESCE(SUM(amount), 0) AS pemasukan_diterima
       FROM payments
       WHERE (paid_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $1::date AND $2::date`,
      [from, to]
    ),
    query(
      `SELECT COALESCE(SUM(final_total - paid_amount), 0) AS receivable
       FROM orders
       WHERE order_status <> 'dibatalkan'
         AND final_total IS NOT NULL
         AND payment_status <> 'paid'`
    ),
    query(
      `SELECT
         o.id,
         o.order_code,
         o.customer_id,
         u.name AS customer_name,
         u.institution_name,
         o.final_total,
         o.estimated_total,
         o.paid_amount,
         o.payment_status,
         o.order_status,
         o.created_at
       FROM orders o
       JOIN users u ON u.id = o.customer_id
       ORDER BY o.created_at DESC, o.id DESC
       LIMIT 5`
    ),
  ]);

  return {
    orders_by_status: buildOrdersByStatusMap(statusRes.rows),
    this_month: {
      total_orders: Number(monthOrdersRes.rows[0]?.total_orders ?? 0),
      omzet: roundMoney(monthOrdersRes.rows[0]?.omzet ?? 0),
      pemasukan_diterima: roundMoney(monthPaymentsRes.rows[0]?.pemasukan_diterima ?? 0),
    },
    receivable: roundMoney(receivableRes.rows[0]?.receivable ?? 0),
    latest_orders: latestRes.rows,
  };
}

export async function exportOrdersCsv(
  { from, to, mask = true, period, all_time } = {},
  now = new Date()
) {
  const allTime = isAllTimeRange({ period, all_time });
  const range = allTime ? null : resolveReportPeriod({ from, to }, now);
  const whereClause = allTime
    ? ''
    : "WHERE (o.created_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $1::date AND $2::date";
  const params = allTime ? [] : [range.from, range.to];

  const { rows } = await query(
    `SELECT
       o.order_code,
       o.created_at,
       o.order_status,
       o.payment_status,
       o.payment_scheme,
       u.name AS customer_name,
       u.institution_name,
       oi.product_name_snapshot AS product_name,
       oi.category_name_snapshot AS category_name,
       oi.quantity,
       oi.unit_price_snapshot AS unit_price,
       oi.subtotal_snapshot AS subtotal,
       o.final_total,
       o.paid_amount
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     JOIN users u ON u.id = o.customer_id
     ${whereClause}
     ORDER BY o.created_at ASC, o.id ASC, oi.id ASC`,
    params
  );

  return {
    filename: allTime ? 'orders-all.csv' : `orders-${range.from}_${range.to}.csv`,
    csv: buildOrdersCsv(rows, { mask }),
  };
}

export async function buildSalesContext(now = new Date()) {
  const { today, currentMonth, previousMonth } = getSalesContextDateWindows(now);

  const [
    currentMonthRes,
    previousMonthRes,
    todayRes,
    regionRes,
    unpaidRes,
    topProductsRes,
    completedRes,
    activeStatusRes,
  ] = await Promise.all([
    query(
      `SELECT
         COUNT(*) AS jumlah_pesanan,
         COALESCE(SUM(final_total), 0) AS total_omzet
       FROM orders
       WHERE order_status <> 'dibatalkan'
         AND (created_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $1::date AND $2::date`,
      [currentMonth.from, currentMonth.to]
    ),
    query(
      `SELECT
         COUNT(*) AS jumlah_pesanan,
         COALESCE(SUM(final_total), 0) AS total_omzet
       FROM orders
       WHERE order_status <> 'dibatalkan'
         AND (created_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $1::date AND $2::date`,
      [previousMonth.from, previousMonth.to]
    ),
    query(
      `SELECT
         COUNT(*) AS jumlah_pesanan,
         COALESCE(SUM(final_total), 0) AS total_omzet
       FROM orders
       WHERE order_status <> 'dibatalkan'
         AND (created_at AT TIME ZONE 'Asia/Jakarta')::date = $1::date`,
      [today]
    ),
    query(
      `SELECT
         shipping_province,
         COUNT(*) AS jumlah_pesanan,
         COALESCE(SUM(final_total), 0) AS total_omzet
       FROM orders
       WHERE order_status <> 'dibatalkan'
         AND (created_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $1::date AND $2::date
       GROUP BY shipping_province`,
      [currentMonth.from, currentMonth.to]
    ),
    query(
      `SELECT
         COUNT(*) AS pesanan_belum_lunas,
         COALESCE(SUM(final_total - paid_amount), 0) AS sisa_pelunasan
       FROM orders
       WHERE order_status <> 'dibatalkan'
         AND final_total IS NOT NULL
         AND payment_status <> 'paid'`
    ),
    query(
      `SELECT
         COALESCE(oi.product_name_snapshot, 'Tanpa nama') AS item,
         COALESCE(SUM(oi.quantity), 0) AS jumlah,
         COALESCE(SUM(oi.subtotal_snapshot), 0) AS omzet
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.order_status <> 'dibatalkan'
         AND (o.created_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $1::date AND $2::date
       GROUP BY 1
       ORDER BY jumlah DESC, omzet DESC
       LIMIT 5`,
      [currentMonth.from, currentMonth.to]
    ),
    query(
      `SELECT COUNT(*) AS selesai_bulan_ini
       FROM orders
       WHERE order_status = 'selesai'
         AND completed_at IS NOT NULL
         AND (completed_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $1::date AND $2::date`,
      [currentMonth.from, currentMonth.to]
    ),
    query(
      `SELECT order_status, COUNT(*) AS count
       FROM orders
       WHERE order_status IN ('menunggu_dp', 'dalam_produksi', 'siap_kirim')
       GROUP BY order_status`
    ),
  ]);

  const activeStatusCounts = {
    dalam_produksi: 0,
    menunggu_dp: 0,
    siap_kirim: 0,
  };
  for (const row of activeStatusRes.rows) {
    if (Object.hasOwn(activeStatusCounts, row.order_status)) {
      activeStatusCounts[row.order_status] = Number(row.count ?? 0);
    }
  }

  return {
    bulan_ini: {
      berjalan: true,
      jumlah_pesanan: Number(currentMonthRes.rows[0]?.jumlah_pesanan ?? 0),
      periode: currentMonth.periode,
      total_omzet: Math.round(roundMoney(currentMonthRes.rows[0]?.total_omzet ?? 0)),
    },
    bulan_lalu: {
      jumlah_pesanan: Number(previousMonthRes.rows[0]?.jumlah_pesanan ?? 0),
      periode: previousMonth.periode,
      total_omzet: Math.round(roundMoney(previousMonthRes.rows[0]?.total_omzet ?? 0)),
    },
    dihitung_pada: formatWibIsoTimestamp(now),
    hari_ini: {
      jumlah_pesanan: Number(todayRes.rows[0]?.jumlah_pesanan ?? 0),
      tanggal: today,
      total_omzet: Math.round(roundMoney(todayRes.rows[0]?.total_omzet ?? 0)),
    },
    omzet_per_wilayah_bulan_ini: groupSalesByRegion(regionRes.rows),
    pembayaran: {
      pesanan_belum_lunas: Number(unpaidRes.rows[0]?.pesanan_belum_lunas ?? 0),
      sisa_pelunasan: Math.round(roundMoney(unpaidRes.rows[0]?.sisa_pelunasan ?? 0)),
    },
    produk_terlaris_bulan_ini: topProductsRes.rows.map((row) => ({
      item: row.item,
      jumlah: Number(row.jumlah ?? 0),
      omzet: Math.round(roundMoney(row.omzet ?? 0)),
    })),
    selesai_bulan_ini: Number(completedRes.rows[0]?.selesai_bulan_ini ?? 0),
    status_pesanan_aktif: activeStatusCounts,
  };
}
