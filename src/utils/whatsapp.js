import { formatRupiah, roundMoney } from './money.js';

export function calculateEstimate(items, paymentScheme) {
  const estimated_total = roundMoney(
    items.reduce(
      (sum, item) => sum + roundMoney((Number(item.unit_price_snapshot) || 0) * item.quantity),
      0
    )
  );
  const estimated_dp_amount = paymentScheme === 'dp_50' ? roundMoney(estimated_total * 0.5) : 0;

  return { estimated_total, estimated_dp_amount };
}

export function normalizeWhatsAppNumber(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) {
    return '';
  }
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  return digits;
}

export function buildOrderMessage({ order, items, customer }) {
  const orderIdLine = order.order_code || '(dibuat setelah pesanan disimpan)';
  const customerName = customer?.name || order.recipient_name || '';
  const institutionName = String(
    order.institution_name || customer?.institution_name || ''
  ).trim();
  const customerLabel =
    customerName && institutionName
      ? `${customerName} (${institutionName})`
      : institutionName || customerName;
  const addressLine = order.shipping_province
    ? `${order.shipping_address}, ${order.shipping_province}`
    : order.shipping_address;
  const schemeLabel = order.payment_scheme === 'dp_50' ? 'DP 50%' : 'Pelunasan Penuh';

  const itemLines = items.map((item, idx) => {
    const lines = [`${idx + 1}. ${item.product_name_snapshot} - ${item.quantity} pcs`];
    if (item.material_spec || item.size_spec) {
      lines.push(`   Bahan: ${item.material_spec || '-'} | Ukuran: ${item.size_spec || '-'}`);
    }
    if (item.customer_notes) {
      lines.push(`   Catatan: ${item.customer_notes}`);
    }
    return lines.join('\n');
  });

  const sections = [
    'Halo Marching Pose, saya ingin konfirmasi pesanan berikut:',
    '',
    `*Order ID:* ${orderIdLine}`,
    `*Pemesan / Instansi:* ${customerLabel}`,
    `*Penerima:* ${order.recipient_name} - ${order.recipient_phone}`,
    `*Alamat Kirim:* ${addressLine}`,
    '',
    '*Rincian Pesanan:*',
    itemLines.join('\n'),
    '',
    `*Skema Pembayaran:* ${schemeLabel}`,
    `*Estimasi Total:* ${formatRupiah(order.estimated_total)} (belum final, menunggu kesepakatan harga)`,
  ];

  if (order.payment_scheme === 'dp_50') {
    sections.push(`*Estimasi DP:* ${formatRupiah(order.estimated_dp_amount)}`);
  }

  sections.push('', 'Mohon konfirmasi spesifikasi dan harga. Terima kasih.');
  return sections.join('\n');
}

export function buildWaUrl(number, message) {
  const normalized = normalizeWhatsAppNumber(number);
  if (!normalized) {
    return null;
  }
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}
