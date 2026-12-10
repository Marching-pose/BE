import crypto from 'node:crypto';
import { AppError } from '../../utils/AppError.js';
import { formatRupiah, roundMoney } from '../../utils/money.js';
import { ORDER_STATUSES } from '../orders/orderStatus.js';

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function parseUtcDate(dateStr) {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function formatUtcDate(date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentWibMonthRange(now = new Date()) {
  const shifted = new Date(now.getTime() + WIB_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const ym = `${year}-${String(month + 1).padStart(2, '0')}`;
  return {
    from: `${ym}-01`,
    to: `${ym}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function resolveReportPeriod({ from, to } = {}, now = new Date()) {
  let resolvedFrom = from;
  let resolvedTo = to;

  if (!resolvedFrom && !resolvedTo) {
    return getCurrentWibMonthRange(now);
  }

  if (!resolvedFrom && resolvedTo) {
    resolvedFrom = `${resolvedTo.slice(0, 7)}-01`;
  } else if (resolvedFrom && !resolvedTo) {
    const todayWib = formatUtcDate(new Date(now.getTime() + WIB_OFFSET_MS));
    if (resolvedFrom <= todayWib) {
      resolvedTo = todayWib;
    } else {
      const [year, month] = resolvedFrom.split('-').map(Number);
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      resolvedTo = `${resolvedFrom.slice(0, 7)}-${String(lastDay).padStart(2, '0')}`;
    }
  }

  if (resolvedFrom > resolvedTo) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Tanggal mulai tidak boleh melebihi tanggal akhir'
    );
  }

  const diffDays =
    Math.round((parseUtcDate(resolvedTo).getTime() - parseUtcDate(resolvedFrom).getTime()) / DAY_MS) +
    1;
  if (diffDays > 366) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Rentang tanggal laporan maksimal 366 hari');
  }

  return { from: resolvedFrom, to: resolvedTo };
}

export function truncatePeriodDate(dateStr, interval) {
  if (interval === 'day') {
    return dateStr;
  }
  if (interval === 'month') {
    return `${dateStr.slice(0, 7)}-01`;
  }
  const dt = parseUtcDate(dateStr);
  const offsetFromMonday = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - offsetFromMonday);
  return formatUtcDate(dt);
}

export function generatePeriodSeries(from, to, interval) {
  const series = [];
  let cursor = parseUtcDate(truncatePeriodDate(from, interval));
  const endMs = parseUtcDate(truncatePeriodDate(to, interval)).getTime();

  while (cursor.getTime() <= endMs) {
    series.push(formatUtcDate(cursor));
    if (interval === 'day') {
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    } else if (interval === 'week') {
      cursor.setUTCDate(cursor.getUTCDate() + 7);
    } else {
      cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
    }
  }

  return series;
}

export function mergeTrendSeries({ from, to, interval, orderRows = [], paymentRows = [] }) {
  const orderMap = new Map(orderRows.map((row) => [row.period, row]));
  const paymentMap = new Map(paymentRows.map((row) => [row.period, row]));

  return generatePeriodSeries(from, to, interval).map((period) => {
    const orderRow = orderMap.get(period);
    const paymentRow = paymentMap.get(period);
    return {
      period,
      orders: orderRow ? Number(orderRow.orders) : 0,
      omzet: orderRow ? roundMoney(orderRow.omzet) : 0,
      pemasukan: paymentRow ? roundMoney(paymentRow.pemasukan) : 0,
    };
  });
}

export function buildOrdersByStatusMap(rows = []) {
  const counts = Object.fromEntries(ORDER_STATUSES.map((status) => [status, 0]));
  for (const row of rows) {
    if (Object.hasOwn(counts, row.order_status)) {
      counts[row.order_status] = Number(row.count);
    }
  }
  return counts;
}

export function maskIdentifier(value, prefix) {
  if (value === null || value === undefined || value === '') {
    return '';
  }
  const hash = crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, 8);
  return `${prefix}-${hash}`;
}

export function escapeCsvCell(value) {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const CSV_HEADERS = [
  'order_code',
  'created_at',
  'order_status',
  'payment_status',
  'payment_scheme',
  'customer_ref',
  'institution_ref',
  'product_name',
  'category_name',
  'quantity',
  'unit_price',
  'subtotal',
  'final_total',
  'paid_amount',
];

export function buildOrdersCsv(rows = [], { mask = true } = {}) {
  const lines = [CSV_HEADERS.join(',')];

  for (const row of rows) {
    const customerRef = mask ? maskIdentifier(row.customer_name, 'CUST') : row.customer_name;
    const institutionRef = mask
      ? maskIdentifier(row.institution_name, 'INST')
      : row.institution_name ?? '';
    const createdAtIso =
      row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at;

    const cells = [
      row.order_code,
      createdAtIso,
      row.order_status,
      row.payment_status,
      row.payment_scheme,
      customerRef,
      institutionRef,
      row.product_name,
      row.category_name ?? '',
      row.quantity,
      row.unit_price,
      row.subtotal,
      row.final_total ?? '',
      row.paid_amount,
    ].map(escapeCsvCell);

    lines.push(cells.join(','));
  }

  return lines.join('\n');
}

export function formatWibIsoTimestamp(now = new Date()) {
  const shifted = new Date(now.getTime() + WIB_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  const hour = String(shifted.getUTCHours()).padStart(2, '0');
  const minute = String(shifted.getUTCMinutes()).padStart(2, '0');
  const second = String(shifted.getUTCSeconds()).padStart(2, '0');
  return `${year}-${month}-${day}T${hour}:${minute}:${second}+07:00`;
}

export function getSalesContextDateWindows(now = new Date()) {
  const shifted = new Date(now.getTime() + WIB_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth();
  const currentYm = `${year}-${String(month + 1).padStart(2, '0')}`;
  const today = formatUtcDate(shifted);

  const prevStart = new Date(Date.UTC(year, month - 1, 1));
  const prevYear = prevStart.getUTCFullYear();
  const prevMonth = prevStart.getUTCMonth();
  const prevYm = `${prevYear}-${String(prevMonth + 1).padStart(2, '0')}`;
  const prevLastDay = new Date(Date.UTC(prevYear, prevMonth + 1, 0)).getUTCDate();

  return {
    today,
    currentMonth: {
      periode: currentYm,
      from: `${currentYm}-01`,
      to: today,
    },
    previousMonth: {
      periode: prevYm,
      from: `${prevYm}-01`,
      to: `${prevYm}-${String(prevLastDay).padStart(2, '0')}`,
    },
  };
}

export function buildOwnerFallbackReply(salesContext) {
  const { bulan_ini, bulan_lalu, hari_ini, pembayaran } = salesContext;
  return (
    `Omzet bulan ini (${bulan_ini.periode}): ${formatRupiah(bulan_ini.total_omzet)} ` +
    `dari ${bulan_ini.jumlah_pesanan} pesanan; ` +
    `bulan lalu (${bulan_lalu.periode}): ${formatRupiah(bulan_lalu.total_omzet)} ` +
    `dari ${bulan_lalu.jumlah_pesanan} pesanan; ` +
    `hari ini (${hari_ini.tanggal}): ${formatRupiah(hari_ini.total_omzet)} ` +
    `dari ${hari_ini.jumlah_pesanan} pesanan; ` +
    `sisa pelunasan saat ini: ${formatRupiah(pembayaran.sisa_pelunasan)} ` +
    `(${pembayaran.pesanan_belum_lunas} pesanan belum lunas).`
  );
}
