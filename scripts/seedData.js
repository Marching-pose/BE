import { roundMoney } from '../src/utils/money.js';
import { formatJakartaYYMMDD } from '../src/utils/orderCode.js';
import { buildOrderMessage, calculateEstimate } from '../src/utils/whatsapp.js';
import { computePaymentStatus } from '../src/modules/orders/orderStatus.js';

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const CODE_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;

export function shouldBlockProductionSeed(nodeEnv, argv = []) {
  return nodeEnv === 'production' && !argv.includes('--force');
}

export function validateSeedAdminEnv(rawEnv = {}) {
  const name = (rawEnv.SEED_ADMIN_NAME || 'Owner Marching Pose').trim();
  const email = (rawEnv.SEED_ADMIN_EMAIL || 'owner@example.test').trim().toLowerCase();
  const password = rawEnv.SEED_ADMIN_PASSWORD || '';

  if (!PASSWORD_REGEX.test(password)) {
    throw new Error(
      'SEED_ADMIN_PASSWORD wajib diisi minimal 8 karakter dan mengandung huruf serta angka'
    );
  }

  return { name, email, password };
}

export const SEED_CATEGORIES = [
  {
    name: 'Alat Musik Drumband',
    slug: 'alat-musik-drumband',
    description: 'Instrumen perkusi dan melodi standar drumband maupun marching band.',
  },
  {
    name: 'Seragam Drumband',
    slug: 'seragam-drumband',
    description: 'Seragam pasukan, kostum mayoret, topi shako, dan sepatu marching.',
  },
  {
    name: 'Aksesoris',
    slug: 'aksesoris',
    description: 'Perlengkapan pendukung seperti stik, harness, head drum, dan tas.',
  },
];

export const SEED_PRODUCTS = [
  {
    category_slug: 'alat-musik-drumband',
    name: 'Snare Drum 14"',
    description: 'Snare drum marching ukuran 14 inch untuk satuan tingkat SMP/SMA.',
    base_price: 1500000,
    default_material: 'Stainless steel',
    default_size_info: '14 inch',
    image_url: 'https://images.unsplash.com/photo-1519892300165-cb5542fb47c7?auto=format&fit=crop&w=800&q=80',
    is_available: true,
  },
  {
    category_slug: 'alat-musik-drumband',
    name: 'Bass Drum 24"',
    description: 'Bass drum ukuran 24 inch lengkap dengan pemukul standar.',
    base_price: 2400000,
    default_material: 'Kayu lapis & alumunium rim',
    default_size_info: '24 inch',
    image_url: 'https://images.unsplash.com/photo-1543443258-92b04ad5ec6b?auto=format&fit=crop&w=800&q=80',
    is_available: true,
  },
  {
    category_slug: 'alat-musik-drumband',
    name: 'Tenor Drum Quarto',
    description: 'Set tenor drum 4 tom untuk formasi perkusi marching band.',
    base_price: 3800000,
    default_material: 'Fiberglass & steel rim',
    default_size_info: '8-10-12-13 inch',
    image_url: 'https://images.unsplash.com/photo-1461784121038-f088ca1e7714?auto=format&fit=crop&w=800&q=80',
    is_available: true,
  },
  {
    category_slug: 'alat-musik-drumband',
    name: 'Cymbal Marching 16"',
    description: 'Sepasang cymbal marching 16 inch dengan tali pegangan kulit.',
    base_price: 1250000,
    default_material: 'Brass alloy',
    default_size_info: '16 inch',
    image_url: 'https://images.unsplash.com/photo-1524230659092-07f99a75c013?auto=format&fit=crop&w=800&q=80',
    is_available: true,
  },
  {
    category_slug: 'alat-musik-drumband',
    name: 'Bell Lyra Standar',
    description: 'Bell lyra dengan bilah nada jernih dan rangka aluminium ringan.',
    base_price: 950000,
    default_material: 'Aluminium alloy',
    default_size_info: '27 bilah nada',
    image_url: 'https://images.unsplash.com/photo-1511192336575-5a79af67a629?auto=format&fit=crop&w=800&q=80',
    is_available: true,
  },
  {
    category_slug: 'alat-musik-drumband',
    name: 'Melodika Marching',
    description: 'Melodika 32 tuts lengkap dengan selang tiup dan tas pelindung.',
    base_price: 350000,
    default_material: 'ABS food grade',
    default_size_info: '32 tuts',
    image_url: 'https://images.unsplash.com/photo-1520523839897-bd0b52f945a0?auto=format&fit=crop&w=800&q=80',
    is_available: true,
  },
  {
    category_slug: 'seragam-drumband',
    name: 'Seragam Pasukan Drumband',
    description: 'Satu set jas, celana atau rok, serta ikat pinggang bordir custom.',
    base_price: 420000,
    default_material: 'American drill & bordir komputer',
    default_size_info: 'S / M / L / XL',
    image_url: 'https://images.unsplash.com/photo-1514320291840-2e0a9bf2a9ae?auto=format&fit=crop&w=800&q=80',
    is_available: true,
  },
  {
    category_slug: 'seragam-drumband',
    name: 'Kostum Mayoret Custom',
    description: 'Kostum mayoret desain custom sesuai warna identitas sekolah (harga via negosiasi).',
    base_price: null,
    default_material: 'Satin bridal & payet',
    default_size_info: 'Custom ukuran badan',
    image_url: 'https://images.unsplash.com/photo-1507838153414-b4b713384a76?auto=format&fit=crop&w=800&q=80',
    is_available: true,
  },
  {
    category_slug: 'seragam-drumband',
    name: 'Topi Shako & Bulu',
    description: 'Topi shako drumband lengkap dengan hiasan bulu dan tali dagu.',
    base_price: 165000,
    default_material: 'Fiber lapis kain beludru',
    default_size_info: 'All size (adjustable)',
    image_url: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=800&q=80',
    is_available: true,
  },
  {
    category_slug: 'seragam-drumband',
    name: 'Sepatu Marching Band',
    description: 'Sepatu laras putih lentur untuk latihan maupun lomba drumband.',
    base_price: 185000,
    default_material: 'Kulit sintetis & sol karet',
    default_size_info: '36 - 44',
    image_url: 'https://images.unsplash.com/photo-1460353581641-37baddab0fa2?auto=format&fit=crop&w=800&q=80',
    is_available: true,
  },
  {
    category_slug: 'aksesoris',
    name: 'Stik Snare Maple',
    description: 'Sepasang stik snare drum seimbang untuk pemain pemula hingga lomba.',
    base_price: 65000,
    default_material: 'Kayu maple',
    default_size_info: '5B standar',
    image_url: 'https://images.unsplash.com/photo-1571327073757-71d13c24de30?auto=format&fit=crop&w=800&q=80',
    is_available: true,
  },
  {
    category_slug: 'aksesoris',
    name: 'Harness Aluminium',
    description: 'Carrier harness empuk untuk menopang snare, tenor, atau bass drum.',
    base_price: 480000,
    default_material: 'Aluminium & busa EVA',
    default_size_info: 'Adjustable SD/SMP/SMA',
    image_url: 'https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?auto=format&fit=crop&w=800&q=80',
    is_available: true,
  },
  {
    category_slug: 'aksesoris',
    name: 'Head Snare Drum 14"',
    description: 'Kulit drum pengganti ukuran 14 inch tahan pukulan keras.',
    base_price: 140000,
    default_material: 'Mylar coated',
    default_size_info: '14 inch',
    image_url: 'https://images.unsplash.com/photo-1588032786045-59cefda005c0?auto=format&fit=crop&w=800&q=80',
    is_available: true,
  },
];

const CUSTOMER_PROVINCES = [
  'D.I. Yogyakarta',
  'Jawa Tengah',
  'Jawa Timur',
  'Jawa Barat',
  'DKI Jakarta',
  'Banten',
  'Sumatera Utara',
  'Kalimantan Timur',
  'Sulawesi Selatan',
];

export const SEED_CUSTOMERS = Array.from({ length: 18 }, (_, index) => {
  const num = String(index + 1).padStart(2, '0');
  const province = CUSTOMER_PROVINCES[index % CUSTOMER_PROVINCES.length];
  return {
    name: `Pembina Contoh ${num}`,
    institution_name: `SMAN Contoh ${num}`,
    email: `pelanggan${num}@example.test`,
    phone_wa: `0812000001${num}`,
    address: `Jl. Pendidikan Contoh No. ${index + 10}, ${province}`,
    province,
  };
});

export const SEED_TESTIMONIALS = [
  {
    author_name: 'Ibu Sri Wahyuni, S.Pd.AUD',
    author_role: 'Kepala Sekolah & Pembina TK ABA Karanganyar',
    institution_name: 'TK ABA Karanganyar',
    rating: 5,
    content:
      'Kostum mayoret dan seragam pasukan sangat pas untuk anak-anak, warnanya cerah dan mencolok di jalanan pawai. Alat drumband ringan dan nyaman dipakai anak TK saat parade keliling. Terima kasih Ibu Nur Herwiyanti!',
    image_url: '/testimonials/testi-aba-karanganyar.jpg',
    event_date: 'Agustus 2024',
    is_published: true,
  },
  {
    author_name: 'Drs. Prasetyo Wibowo, M.Pd',
    author_role: 'Penanggung Jawab Kontingen Marching Band',
    institution_name: 'Kejuaraan Drumband Tingkat Pelajar DIY',
    rating: 5,
    content:
      'Kualitas suara snare drum, bass, dan bell lyra sangat jernih dan harmonis di arena GOR kejuaraan. SPK resmi, kuitansi BOS, dan pengiriman armada tepat waktu tanpa kendala. Sangat terpercaya dan profesional!',
    image_url: '/testimonials/testi-kejuaraan-arena.jpg',
    event_date: 'September 2024',
    is_published: true,
  },
  {
    author_name: 'Bunda Dian & Ananda Kirana',
    author_role: 'Konsumen Langsung & Mayoret Cilik',
    institution_name: 'Pelanggan Setia Workshop Marching Pose Jogja',
    rating: 5,
    content:
      'Pelayanan di workshop ramah sekali! Fitting tongkat baton mayoret dan kostum dibantu langsung sampai pas dan nyaman. Anak saya jadi makin percaya diri saat tampil lomba. Sukses terus untuk Marching Pose Jogja!',
    image_url: '/testimonials/testi-marchingpose-konsumen.jpg',
    event_date: 'Oktober 2024',
    is_published: true,
  },
  {
    author_name: 'Ibu Ratna Sari, S.Pd',
    author_role: 'Pembina Ekstrakurikuler & Koordinator Parade',
    institution_name: 'Kontingen Parade FYBI (Federasi Youth Band Indonesia)',
    rating: 5,
    content:
      'Seragam merah hitam beraksen emas dan topi shako bulu kuning terlihat sangat gagah di jalanan parade. Jahitan rapi, ukuran pas untuk seluruh pasukan dan mayoret, benar-benar memukau penonton!',
    image_url: '/testimonials/testi-parade-fybi.jpg',
    event_date: 'November 2024',
    is_published: true,
  },
  {
    author_name: 'Bpk. Ahmad Fauzi',
    author_role: 'Pelatih & Official Kontingen Cilik',
    institution_name: 'Kontingen Drumband Cilik Kejuaraan KORMI / IDCA',
    rating: 5,
    content:
      'Setelan seragam biru putih dan instrumen drumband anak sangat ringan, ergonomis, dan suaranya mantap di arena GOR. Anak-anak tampil percaya diri dan kompak dari awal sampai akhir!',
    image_url: '/testimonials/testi-arena-biru.jpg',
    event_date: 'Desember 2024',
    is_published: true,
  },
  {
    author_name: 'Ibu Nurul Hidayah, S.Pd.AUD',
    author_role: 'Kepala Sekolah TK Annur',
    institution_name: 'Kontingen TK Annur Yogyakarta',
    rating: 5,
    content:
      'Mulai dari kostum pasukan hijau-oranye, mayoret putih-merah, sampai kostum penari adat semuanya lengkap dan nyaman dipakai anak TK. Pelayanan Ibu Nur sangat sabar dan membantu!',
    image_url: '/testimonials/testi-tk-annur.jpg',
    event_date: 'Januari 2025',
    is_published: true,
  },
];

export const SEED_CHATBOT_LOGS = [
  {
    session_id: 'seed-session-001',
    actor_role: 'guest',
    user_message: 'Harga snare drum 14 inch berapa ya?',
    bot_reply: 'Estimasi awal Snare Drum 14" adalah Rp 1.500.000. Harga final disepakati via WhatsApp.',
    topic_category: 'catalog',
    intent: 'tanya_produk',
    intent_confidence: 0.94,
    route: 'rag',
    handoff: false,
    fallback: false,
    sources: ['katalog_produk'],
    status: 'ok',
    error_code: null,
    latency_ms: 420,
  },
  {
    session_id: 'seed-session-002',
    actor_role: 'guest',
    user_message: 'Jam operasional toko hari apa saja?',
    bot_reply: 'Untuk jam operasional pasti dan kunjungan workshop, silakan hubungi owner lewat WhatsApp.',
    topic_category: 'operating_hours',
    intent: 'tanya_operasional',
    intent_confidence: 0.89,
    route: 'rag',
    handoff: true,
    fallback: false,
    sources: ['info_toko'],
    status: 'ok',
    error_code: null,
    latency_ms: 380,
  },
  {
    session_id: 'seed-session-003',
    actor_role: 'customer',
    user_message: 'Bagaimana cara pesan seragam drumband custom?',
    bot_reply: 'Pilih produk di katalog, kirim formulir pesanan untuk estimasi awal, lalu lanjutkan konfirmasi ke WhatsApp owner.',
    topic_category: 'order_flow',
    intent: 'tanya_pemesanan',
    intent_confidence: 0.91,
    route: 'rag',
    handoff: false,
    fallback: false,
    sources: ['alur_pesan'],
    status: 'ok',
    error_code: null,
    latency_ms: 510,
  },
  {
    session_id: 'seed-session-004',
    actor_role: 'guest',
    user_message: 'Saya mau komplain ukuran topi kemarin kurang pas.',
    bot_reply: 'Mohon maaf atas ketidaknyamanannya. Silakan hubungi langsung owner Marching Pose melalui WhatsApp untuk tindak lanjut.',
    topic_category: 'fallback_wa',
    intent: 'komplain',
    intent_confidence: 0.96,
    route: 'handoff',
    handoff: true,
    fallback: false,
    sources: [],
    status: 'ok',
    error_code: null,
    latency_ms: 350,
  },
  {
    session_id: 'seed-session-005',
    actor_role: 'customer',
    user_message: 'Bisa kirim ke luar Jawa?',
    bot_reply: 'Pengiriman melayani wilayah Jawa dan luar Jawa sesuai kesepakatan ekspedisi bersama owner.',
    topic_category: 'order_flow',
    intent: 'tanya_pengiriman',
    intent_confidence: 0.87,
    route: 'rag',
    handoff: false,
    fallback: false,
    sources: ['info_toko'],
    status: 'ok',
    error_code: null,
    latency_ms: 460,
  },
  {
    session_id: 'seed-session-006',
    actor_role: 'guest',
    user_message: 'Apakah bisa bayar DP dulu 50%?',
    bot_reply: 'Ya, tersedia skema DP 50% atau pelunasan penuh setelah harga final disepakati.',
    topic_category: 'order_flow',
    intent: 'tanya_pembayaran',
    intent_confidence: 0.93,
    route: 'rag',
    handoff: false,
    fallback: false,
    sources: ['pembayaran'],
    status: 'ok',
    error_code: null,
    latency_ms: 390,
  },
  {
    session_id: 'seed-session-007',
    actor_role: 'guest',
    user_message: 'Halo, stok bass drum masih ada?',
    bot_reply: 'Maaf, asisten sedang tidak dapat menjawab. Silakan hubungi owner Marching Pose lewat WhatsApp.',
    topic_category: 'fallback_wa',
    intent: null,
    intent_confidence: null,
    route: 'fallback',
    handoff: true,
    fallback: true,
    sources: [],
    status: 'fallback',
    error_code: 'GENAI_TIMEOUT',
    latency_ms: 15000,
  },
  {
    session_id: 'seed-session-008',
    actor_role: 'admin',
    user_message: 'Bagaimana ringkasan omzet bulan ini dibanding bulan lalu?',
    bot_reply: 'Ringkasan omzet bulan ini dan bulan lalu dihitung langsung dari data pesanan non-batal di database.',
    topic_category: null,
    intent: 'owner_sales_summary',
    intent_confidence: 0.98,
    route: 'owner_rag',
    handoff: false,
    fallback: false,
    sources: ['sales_context'],
    status: 'ok',
    error_code: null,
    latency_ms: 680,
  },
];

function createPrng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function toWibStartOfDayMs(year, month0, day) {
  return Date.UTC(year, month0, day, 0, 0, 0, 0) - WIB_OFFSET_MS;
}

function getWibDateParts(date) {
  const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month0: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
  };
}

function pickUniqueOrderCode(rng, date, usedCodes) {
  const yymmdd = formatJakartaYYMMDD(date);
  for (let attempt = 0; attempt < 50; attempt += 1) {
    let suffix = '';
    for (let i = 0; i < 4; i += 1) {
      suffix += CODE_CHARSET[Math.floor(rng() * CODE_CHARSET.length)];
    }
    const code = `MP-${yymmdd}-${suffix}`;
    if (!usedCodes.has(code)) {
      usedCodes.add(code);
      return code;
    }
  }
  throw new Error('Failed to generate unique synthetic order code');
}

function pickTimeInRange(rng, startMs, endMs) {
  const safeEnd = Math.max(startMs, endMs);
  if (safeEnd === startMs) {
    return new Date(startMs);
  }
  return new Date(startMs + Math.floor(rng() * (safeEnd - startMs)));
}

export function generateSyntheticOrders({
  now = new Date(),
  count = 180,
  customers = SEED_CUSTOMERS,
  products = SEED_PRODUCTS,
} = {}) {
  const rng = createPrng(20261210);
  const nowMs = now.getTime();
  const { year, month0, day } = getWibDateParts(now);

  const todayStartMs = toWibStartOfDayMs(year, month0, day);
  const currentMonthStartMs = toWibStartOfDayMs(year, month0, 1);
  const prevMonthStartMs = toWibStartOfDayMs(year, month0 - 1, 1);
  const historyStartMs = toWibStartOfDayMs(year, month0 - 8, 1);

  const provincePool = [
    'D.I. Yogyakarta',
    'D.I. Yogyakarta',
    'Jawa Tengah',
    'Jawa Tengah',
    'Jawa Timur',
    'Jawa Barat',
    'DKI Jakarta',
    'Banten',
    'Sumatera Utara',
    'Kalimantan Timur',
    'Sulawesi Selatan',
    null,
  ];
  const methods = ['transfer', 'tunai', 'qris', 'lainnya'];
  const usedCodes = new Set();
  const orders = [];

  for (let idx = 0; idx < count; idx += 1) {
    let createdAt;
    if (idx < 3) {
      createdAt = pickTimeInRange(rng, todayStartMs, nowMs);
    } else if (idx < 25) {
      createdAt = pickTimeInRange(rng, currentMonthStartMs, nowMs);
    } else if (idx < 50) {
      createdAt = pickTimeInRange(rng, prevMonthStartMs, currentMonthStartMs - 60_000);
    } else {
      createdAt = pickTimeInRange(rng, historyStartMs, prevMonthStartMs - 60_000);
    }

    const createdMs = createdAt.getTime();
    const customer = customers[idx % customers.length];
    const shippingProvince = provincePool[idx % provincePool.length];
    const paymentScheme = idx % 3 === 0 ? 'full_payment' : 'dp_50';

    const itemCount = 1 + (idx % 3);
    const chosenIndices = new Set();
    const items = [];
    while (items.length < itemCount) {
      const pIdx = Math.floor(rng() * products.length);
      if (chosenIndices.has(pIdx)) {
        continue;
      }
      chosenIndices.add(pIdx);
      const product = products[pIdx];
      const quantity = 1 + Math.floor(rng() * 15);
      const unitPrice = roundMoney(product.base_price ?? 0);
      items.push({
        product_name: product.name,
        product_name_snapshot: product.name,
        category_name_snapshot: product.category_slug,
        quantity,
        material_spec: product.default_material,
        size_spec: product.default_size_info,
        customer_notes: idx % 4 === 0 ? 'Mohon sesuaikan warna sekolah' : null,
        unit_price_snapshot: unitPrice,
        subtotal_snapshot: roundMoney(unitPrice * quantity),
      });
    }

    const { estimated_total, estimated_dp_amount } = calculateEstimate(items, paymentScheme);
    const orderCode = pickUniqueOrderCode(rng, createdAt, usedCodes);

    let orderStatus;
    if (idx === 0) {
      orderStatus = 'menunggu_dp';
    } else if (idx === 1) {
      orderStatus = 'dalam_produksi';
    } else if (idx === 2) {
      orderStatus = 'selesai';
    } else if (idx % 12 === 0) {
      orderStatus = 'dibatalkan';
    } else if (idx < 25) {
      const recentStatuses = ['menunggu_dp', 'dalam_produksi', 'siap_kirim', 'selesai'];
      orderStatus = recentStatuses[idx % recentStatuses.length];
    } else {
      const olderStatuses = ['selesai', 'selesai', 'selesai', 'siap_kirim', 'dalam_produksi'];
      orderStatus = olderStatuses[idx % olderStatuses.length];
    }

    // Replace negotiable 0-price items with agreed price once order moves past negotiation.
    const negotiatedTotalBase = items.reduce((sum, item) => {
      const agreedPrice = item.unit_price_snapshot > 0 ? item.unit_price_snapshot : 850000;
      return sum + roundMoney(agreedPrice * item.quantity);
    }, 0);

    let finalTotal = null;
    if (orderStatus === 'menunggu_dp') {
      finalTotal = idx % 2 === 0 ? roundMoney(negotiatedTotalBase) : null;
    } else if (orderStatus === 'dibatalkan') {
      finalTotal = idx % 2 === 0 ? roundMoney(negotiatedTotalBase) : null;
    } else {
      finalTotal = roundMoney(negotiatedTotalBase);
    }

    const payments = [];
    let completedAt = null;
    const maxOffsetMs = Math.max(0, nowMs - createdMs);

    if (orderStatus === 'dalam_produksi') {
      const dpAmount = roundMoney(finalTotal * 0.5);
      const paidAt = new Date(createdMs + Math.floor(Math.min(maxOffsetMs, 2 * 86400_000) * 0.5));
      payments.push({
        amount: dpAmount,
        payment_type: 'dp',
        method: methods[idx % methods.length],
        paid_at: paidAt,
        note: 'DP produksi',
      });
    } else if (orderStatus === 'siap_kirim') {
      const isFullyPaid = idx % 2 === 0;
      const dpAmount = isFullyPaid ? roundMoney(finalTotal * 0.5) : roundMoney(finalTotal * 0.5);
      const dpDate = new Date(createdMs + Math.floor(Math.min(maxOffsetMs, 3 * 86400_000) * 0.3));
      payments.push({
        amount: dpAmount,
        payment_type: 'dp',
        method: methods[idx % methods.length],
        paid_at: dpDate,
        note: 'DP awal',
      });
      if (isFullyPaid) {
        const rest = roundMoney(finalTotal - dpAmount);
        const fullDate = new Date(
          Math.min(nowMs, dpDate.getTime() + Math.floor(Math.max(0, nowMs - dpDate.getTime()) * 0.5))
        );
        payments.push({
          amount: rest,
          payment_type: 'pelunasan',
          method: methods[(idx + 1) % methods.length],
          paid_at: fullDate,
          note: 'Pelunasan sebelum kirim',
        });
      }
    } else if (orderStatus === 'selesai') {
      if (paymentScheme === 'full_payment') {
        const paidAt = new Date(createdMs + Math.floor(Math.min(maxOffsetMs, 2 * 86400_000) * 0.4));
        payments.push({
          amount: finalTotal,
          payment_type: 'pelunasan',
          method: methods[idx % methods.length],
          paid_at: paidAt,
          note: 'Pembayaran penuh',
        });
      } else {
        const dpAmount = roundMoney(finalTotal * 0.5);
        const restAmount = roundMoney(finalTotal - dpAmount);
        const dpAt = new Date(createdMs + Math.floor(Math.min(maxOffsetMs, 2 * 86400_000) * 0.3));
        const pelunasanAt = new Date(
          Math.min(nowMs, dpAt.getTime() + Math.floor(Math.max(0, nowMs - dpAt.getTime()) * 0.5))
        );
        payments.push(
          {
            amount: dpAmount,
            payment_type: 'dp',
            method: methods[idx % methods.length],
            paid_at: dpAt,
            note: 'Pembayaran DP 50%',
          },
          {
            amount: restAmount,
            payment_type: 'pelunasan',
            method: methods[(idx + 1) % methods.length],
            paid_at: pelunasanAt,
            note: 'Pelunasan pesanan selesai',
          }
        );
      }

      const lastPaidMs = payments[payments.length - 1].paid_at.getTime();
      const targetCompleteMs = createdMs + (7 + (idx % 14)) * 86400_000;
      completedAt = new Date(Math.max(lastPaidMs, Math.min(nowMs, targetCompleteMs)));
    }

    const paidAmount = roundMoney(payments.reduce((sum, p) => sum + p.amount, 0));
    const paymentStatus = computePaymentStatus(paidAmount, finalTotal);
    const waMessage = buildOrderMessage({
      order: {
        order_code: orderCode,
        recipient_name: customer.name,
        recipient_phone: customer.phone_wa,
        shipping_address: customer.address,
        shipping_province: shippingProvince,
        payment_scheme: paymentScheme,
        estimated_total,
        estimated_dp_amount,
      },
      items,
      customer,
    });

    orders.push({
      order_code: orderCode,
      customer_email: customer.email,
      recipient_name: customer.name,
      recipient_phone: customer.phone_wa,
      shipping_address: customer.address,
      shipping_province: shippingProvince,
      payment_scheme: paymentScheme,
      estimated_total,
      estimated_dp_amount,
      final_total: finalTotal,
      paid_amount: paidAmount,
      payment_status: paymentStatus,
      order_status: orderStatus,
      wa_message_template: waMessage,
      wa_redirected_at: idx % 3 === 0 ? createdAt : null,
      admin_notes: '[SYNTHETIC_SEED] Data transaksi sintetis untuk demo dan evaluasi',
      confirmed_by_admin: finalTotal !== null,
      completed_at: completedAt,
      created_at: createdAt,
      updated_at: completedAt || createdAt,
      items,
      payments,
    });
  }

  return orders;
}
