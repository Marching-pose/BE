export function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return 0;
  }
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function formatRupiah(value) {
  const rounded = roundMoney(value);
  const formatted = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 2,
  }).format(rounded);
  return `Rp ${formatted}`;
}
