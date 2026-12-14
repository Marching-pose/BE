import { describe, it, expect } from 'vitest';
import { mapProvinceToRegion } from '../../src/utils/region.js';
import {
  buildCsvTemplate,
  normalizeHeader,
  normalizeIndoPhoneCell,
  parseBooleanCell,
  parseCsvMatrix,
  parseDateCell,
  parseMoneyCell,
  parseSpreadsheetUpload,
} from '../../src/utils/spreadsheetImport.js';
import { buildXlsxBuffer } from '../helpers/xlsxFixture.js';

describe('spreadsheetImport utility', () => {
  it('parses RFC-4180 CSV with BOM, quoted commas, and semicolon delimiter (ID locale)', () => {
    const commaCsv = '\uFEFFname,email,address\n"Budi, S.Pd",budi@test.id,"Jl. ""Merdeka"", Semarang"\n';
    expect(parseCsvMatrix(commaCsv)).toEqual([
      ['name', 'email', 'address'],
      ['Budi, S.Pd', 'budi@test.id', 'Jl. "Merdeka", Semarang'],
    ]);

    const semiCsv = 'nama;email;harga\nSnare Drum;drum@test.id;Rp 1.500.000\n';
    expect(parseCsvMatrix(semiCsv)).toEqual([
      ['nama', 'email', 'harga'],
      ['Snare Drum', 'drum@test.id', 'Rp 1.500.000'],
    ]);
  });

  it('parses real .xlsx buffers via parseSpreadsheetUpload and rejects legacy .xls / invalid buffers', async () => {
    const xlsxBuf = buildXlsxBuffer([
      ['Name', 'Email', 'Phone WA', 'Base Price'],
      ['Budi Santoso', 'budi@sman1.sch.id', 81234567890, 1500000],
    ]);

    const form = new FormData();
    form.append(
      'file',
      new Blob([xlsxBuf], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
      'customers.xlsx'
    );
    const reqRes = new Response(form);
    const rawBody = Buffer.from(await reqRes.arrayBuffer());

    const parsed = await parseSpreadsheetUpload({
      headers: { 'content-type': reqRes.headers.get('content-type') },
      body: rawBody,
    });

    expect(parsed.format).toBe('xlsx');
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].values).toEqual({
      name: 'Budi Santoso',
      email: 'budi@sman1.sch.id',
      phone_wa: '81234567890',
      base_price: '1500000',
    });

    const legacyReq = {
      headers: { 'content-type': 'text/csv' },
      body: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0x00]),
    };
    await expect(parseSpreadsheetUpload(legacyReq)).rejects.toThrow(/Format \.xls lama/);

    await expect(
      parseSpreadsheetUpload({
        headers: { 'content-type': 'text/csv' },
        body: Buffer.from('a\x00b'),
      })
    ).rejects.toThrow(/Format file harus \.xlsx atau \.csv/);
  });

  it('normalizes headers, Indonesian phones (recovering dropped leading 0), money, booleans, and dates', () => {
    expect(normalizeHeader('Nama Instansi / Sekolah')).toBe('nama_instansi_sekolah');

    expect(normalizeIndoPhoneCell('81234567890')).toBe('081234567890');
    expect(normalizeIndoPhoneCell('+62 812-3456-7890')).toBe('+6281234567890');
    expect(normalizeIndoPhoneCell('12345')).toBeNull();

    expect(parseMoneyCell('Rp 1.500.000')).toBe(1500000);
    expect(parseMoneyCell('Rp 2,750,000.50')).toBe(2750000.5);
    expect(parseMoneyCell('-500')).toBeNaN();

    expect(parseBooleanCell('ya')).toBe(true);
    expect(parseBooleanCell('tidak')).toBe(false);
    expect(parseBooleanCell('maybe')).toBeNull();

    expect(parseDateCell('2026-11-15')).toBe('2026-11-15');
    expect(parseDateCell('15/11/2026')).toBe('2026-11-15');
    expect(parseDateCell('2026-02-30')).toBe(false);

    const csv = buildCsvTemplate(['name', 'note'], [{ name: 'Budi', note: 'Satu, dua' }]);
    expect(csv.startsWith('\uFEFFname,note\n')).toBe(true);
    expect(csv).toContain('Budi,"Satu, dua"');

    for (const region of [
      'D.I. Yogyakarta',
      'Jawa Non-DIY',
      'Sumatera',
      'Kalimantan',
      'Sulawesi',
      'Bali & Nusa Tenggara',
      'Maluku & Papua',
    ]) {
      expect(mapProvinceToRegion(region)).toBe(region);
    }
  });
});
