import { roundMoney } from './money.js';

const DIY_VARIANTS = new Set([
  'di yogyakarta',
  'daerah istimewa yogyakarta',
  'yogyakarta',
  'diy',
]);

const JAVA_NON_DIY = new Set([
  'dki jakarta',
  'jakarta',
  'banten',
  'jawa barat',
  'jawa tengah',
  'jawa timur',
]);

export function mapProvinceToRegion(province) {
  if (!province || !String(province).trim()) {
    return 'Tidak diketahui';
  }

  const normalized = String(province)
    .trim()
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/\s+/g, ' ');

  if (DIY_VARIANTS.has(normalized)) {
    return 'D.I. Yogyakarta';
  }
  if (JAVA_NON_DIY.has(normalized)) {
    return 'Jawa Non-DIY';
  }
  return 'Luar Jawa';
}

export function groupSalesByRegion(rows = []) {
  const buckets = new Map();

  for (const row of rows) {
    const count = Number(row.jumlah_pesanan ?? 0);
    if (count <= 0) {
      continue;
    }

    const wilayah = mapProvinceToRegion(row.shipping_province);
    const current = buckets.get(wilayah) || { wilayah, jumlah_pesanan: 0, total_omzet: 0 };
    current.jumlah_pesanan += count;
    current.total_omzet = roundMoney(current.total_omzet + roundMoney(row.total_omzet ?? 0));
    buckets.set(wilayah, current);
  }

  return [...buckets.values()].sort(
    (a, b) => b.total_omzet - a.total_omzet || a.wilayah.localeCompare(b.wilayah)
  );
}
