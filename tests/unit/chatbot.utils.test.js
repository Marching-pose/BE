import { describe, it, expect, vi } from 'vitest';
import { groupSalesByRegion, mapProvinceToRegion } from '../../src/utils/region.js';
import { buildOwnerFallbackReply } from '../../src/modules/reports/reports.helpers.js';
import { createGenaiClient } from '../../src/integrations/genaiClient.js';

describe('region mapping & grouping', () => {
  it('maps all 7 DS regions, abbreviations, empty/null, and unrecognized provinces accurately', () => {
    expect(mapProvinceToRegion('D.I. Yogyakarta')).toBe('D.I. Yogyakarta');
    expect(mapProvinceToRegion('DI Yogyakarta')).toBe('D.I. Yogyakarta');
    expect(mapProvinceToRegion('Daerah Istimewa Yogyakarta')).toBe('D.I. Yogyakarta');

    for (const prov of ['DKI Jakarta', 'Banten', 'Jawa Barat', 'Jawa Tengah', 'Jawa Timur']) {
      expect(mapProvinceToRegion(prov)).toBe('Jawa Non-DIY');
    }

    expect(mapProvinceToRegion('Sumatera Utara')).toBe('Sumatera');
    expect(mapProvinceToRegion('Kalimantan Timur')).toBe('Kalimantan');
    expect(mapProvinceToRegion('Kaltim')).toBe('Kalimantan');
    expect(mapProvinceToRegion('Sulawesi Selatan')).toBe('Sulawesi');
    expect(mapProvinceToRegion('Sulsel')).toBe('Sulawesi');
    expect(mapProvinceToRegion('Bali')).toBe('Bali & Nusa Tenggara');
    expect(mapProvinceToRegion('NTB')).toBe('Bali & Nusa Tenggara');
    expect(mapProvinceToRegion('NTT')).toBe('Bali & Nusa Tenggara');
    expect(mapProvinceToRegion('Maluku Utara')).toBe('Maluku & Papua');
    expect(mapProvinceToRegion('Papua Barat Daya')).toBe('Maluku & Papua');

    expect(mapProvinceToRegion(null)).toBe('Tidak diketahui');
    expect(mapProvinceToRegion('   ')).toBe('Tidak diketahui');
    expect(mapProvinceToRegion('Luar Negeri')).toBe('Lainnya');
  });

  it('groups sales by region with integer totals, sorts by total_omzet desc, and omits 0-order buckets', () => {
    const grouped = groupSalesByRegion([
      { shipping_province: 'D.I. Yogyakarta', jumlah_pesanan: 3, total_omzet: 4200000.4 },
      { shipping_province: 'Jawa Tengah', jumlah_pesanan: 4, total_omzet: 5200000 },
      { shipping_province: 'Jawa Timur', jumlah_pesanan: 2, total_omzet: 3000000 },
      { shipping_province: 'Bali', jumlah_pesanan: 0, total_omzet: 0 },
    ]);

    expect(grouped).toEqual([
      { wilayah: 'Jawa Non-DIY', jumlah_pesanan: 6, total_omzet: 8200000 },
      { wilayah: 'D.I. Yogyakarta', jumlah_pesanan: 3, total_omzet: 4200000 },
    ]);

    const totalOrders = grouped.reduce((sum, r) => sum + r.jumlah_pesanan, 0);
    const totalOmzet = grouped.reduce((sum, r) => sum + r.total_omzet, 0);
    expect(totalOrders).toBe(9);
    expect(totalOmzet).toBe(12400000);
  });
});

describe('buildOwnerFallbackReply', () => {
  it('formats deterministic summary without em dashes', () => {
    const reply = buildOwnerFallbackReply({
      bulan_ini: { periode: '2026-12', jumlah_pesanan: 9, total_omzet: 12400000 },
      bulan_lalu: { periode: '2026-11', jumlah_pesanan: 37, total_omzet: 48250000 },
      hari_ini: { tanggal: '2026-12-10', jumlah_pesanan: 2, total_omzet: 1850000 },
      pembayaran: { pesanan_belum_lunas: 6, sisa_pelunasan: 15600000 },
    });

    expect(reply).toContain('Rp 12.400.000');
    expect(reply).toContain('9 pesanan');
    expect(reply).toContain('Rp 48.250.000');
    expect(reply).toContain('Rp 15.600.000');
    expect(reply).not.toContain('—');
  });
});

describe('createGenaiClient', () => {
  it('operates in mock mode when baseURL is empty', async () => {
    const client = createGenaiClient({ baseURL: '', enabled: true });
    const cust = await client.chatCustomer({ message: 'Halo', session_id: 's1' });
    expect(cust.route).toBe('mock');
    expect(cust.answer).toBeTruthy();

    const owner = await client.chatOwner({
      question: 'Omzet?',
      sales_context: { bulan_ini: { periode: '2026-12', jumlah_pesanan: 5 } },
    });
    expect(owner.answer).toContain('5 pesanan');
  });

  it('maps 401, 422, 429, 503, 504, timeout, network, and non-JSON responses', async () => {
    const cases = [
      [{ response: { status: 401 } }, 'GENAI_UNAUTHORIZED'],
      [{ response: { status: 422 } }, 'GENAI_BAD_REQUEST'],
      [{ response: { status: 429 } }, 'GENAI_RATE_LIMITED'],
      [{ response: { status: 503 } }, 'GENAI_UNAVAILABLE'],
      [{ response: { status: 504 } }, 'GENAI_TIMEOUT'],
      [{ code: 'ECONNABORTED' }, 'GENAI_TIMEOUT'],
      [{ message: 'connect ECONNREFUSED' }, 'GENAI_NETWORK'],
    ];

    for (const [errObj, expectedCode] of cases) {
      const httpClient = { post: vi.fn().mockRejectedValueOnce(errObj) };
      const client = createGenaiClient({
        baseURL: 'https://genai.example.test',
        apiKey: 'secret-key',
        enabled: true,
        httpClient,
      });

      await expect(
        client.chatCustomer({ message: 'Tes', session_id: 's1' })
      ).rejects.toMatchObject({
        status: 503,
        code: 'AI_SERVICE_UNAVAILABLE',
        details: { error_code: expectedCode },
      });
    }

    const htmlClient = {
      post: vi.fn().mockResolvedValueOnce({ data: '<html>502 Bad Gateway</html>' }),
    };
    const invalidClient = createGenaiClient({
      baseURL: 'https://genai.example.test',
      apiKey: 'secret-key',
      enabled: true,
      httpClient: htmlClient,
    });
    await expect(
      invalidClient.chatCustomer({ message: 'Tes', session_id: 's1' })
    ).rejects.toMatchObject({
      details: { error_code: 'GENAI_INVALID_RESPONSE' },
    });
  });
});
