import { roundMoney } from './money.js';

const REGION_VARIANTS = [
  [
    'D.I. Yogyakarta',
    ['di yogyakarta', 'daerah istimewa yogyakarta', 'yogyakarta', 'diy', 'jogja', 'jogjakarta'],
  ],
  [
    'Jawa Non-DIY',
    [
      'dki jakarta',
      'jakarta',
      'dki',
      'banten',
      'jawa barat',
      'jabar',
      'jawa tengah',
      'jateng',
      'jawa timur',
      'jatim',
    ],
  ],
  [
    'Sumatera',
    [
      'aceh',
      'nanggroe aceh darussalam',
      'nad',
      'sumatera utara',
      'sumatra utara',
      'sumut',
      'sumatera barat',
      'sumatra barat',
      'sumbar',
      'riau',
      'kepulauan riau',
      'kep riau',
      'kepri',
      'jambi',
      'sumatera selatan',
      'sumatra selatan',
      'sumsel',
      'kepulauan bangka belitung',
      'bangka belitung',
      'babel',
      'bengkulu',
      'lampung',
    ],
  ],
  [
    'Kalimantan',
    [
      'kalimantan barat',
      'kalbar',
      'kalimantan tengah',
      'kalteng',
      'kalimantan selatan',
      'kalsel',
      'kalimantan timur',
      'kaltim',
      'kalimantan utara',
      'kalut',
      'kaltara',
    ],
  ],
  [
    'Sulawesi',
    [
      'sulawesi utara',
      'sulut',
      'gorontalo',
      'sulawesi tengah',
      'sulteng',
      'sulawesi barat',
      'sulbar',
      'sulawesi selatan',
      'sulsel',
      'sulawesi tenggara',
      'sultra',
    ],
  ],
  ['Bali & Nusa Tenggara', ['bali', 'nusa tenggara barat', 'ntb', 'nusa tenggara timur', 'ntt']],
  [
    'Maluku & Papua',
    [
      'maluku',
      'maluku utara',
      'malut',
      'papua',
      'papua barat',
      'papua barat daya',
      'papua tengah',
      'papua pegunungan',
      'papua selatan',
    ],
  ],
];

function normalizeRegionKey(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/\s+/g, ' ');
}

const PROVINCE_TO_REGION = new Map(
  REGION_VARIANTS.flatMap(([region, names]) => [
    [normalizeRegionKey(region), region],
    ...names.map((name) => [name, region]),
  ])
);

export function mapProvinceToRegion(province) {
  if (!province || !String(province).trim()) {
    return 'Tidak diketahui';
  }

  const normalized = normalizeRegionKey(province);

  return PROVINCE_TO_REGION.get(normalized) ?? 'Lainnya';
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
    current.total_omzet = Math.round(current.total_omzet + Math.round(roundMoney(row.total_omzet ?? 0)));
    buckets.set(wilayah, current);
  }

  return [...buckets.values()].sort(
    (a, b) => b.total_omzet - a.total_omzet || a.wilayah.localeCompare(b.wilayah)
  );
}
