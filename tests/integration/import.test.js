import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { buildXlsxBuffer } from '../helpers/xlsxFixture.js';

const mockQuery = vi.fn();
const mockWithTransaction = vi.fn();

vi.mock('../../src/db/pool.js', () => ({
  query: mockQuery,
  pool: { end: vi.fn() },
  withTransaction: mockWithTransaction,
}));

const { default: app } = await import('../../src/app.js');
const { env } = await import('../../src/config/env.js');

function signToken(sub, role) {
  return jwt.sign({ sub, role }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '1h',
  });
}

const adminUser = {
  id: 1,
  name: 'Owner',
  email: 'owner@example.test',
  phone_wa: '081234567890',
  role: 'admin',
  is_active: true,
};

describe('Admin Bulk Import (Excel .xlsx & CSV)', () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockWithTransaction.mockReset();
  });

  it('serves UTF-8 BOM CSV templates for all 5 admin entities', async () => {
    const adminToken = signToken(1, 'admin');
    const paths = [
      ['/api/v1/admin/customers/import/template', 'name,email,phone_wa'],
      ['/api/v1/admin/categories/import/template', 'name,slug,description'],
      ['/api/v1/admin/products/import/template', 'category,name,description'],
      ['/api/v1/admin/testimonials/import/template', 'author_name,author_role,institution_name'],
      ['/api/v1/admin/orders/import/template', 'order_code,order_date,customer_name'],
    ];

    for (const [path, expectedHeader] of paths) {
      mockQuery.mockResolvedValueOnce({ rows: [adminUser] });
      const res = await request(app)
        .get(path)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toContain('attachment; filename="template-import-');
      expect(res.text).toContain(expectedHeader);
    }
  });

  it('imports customers from .xlsx with leading-zero recovery, skip/upsert, admin email guard, and temporary_password', async () => {
    const adminToken = signToken(1, 'admin');
    const xlsxBuffer = buildXlsxBuffer([
      ['Name', 'Email', 'Phone WA', 'Institution Name', 'Province'],
      ['Budi Santoso', 'budi.new@sman1.sch.id', 81234567890, 'SMAN 1 Semarang', 'Jawa Tengah'],
      ['Existing User', 'existing@sman2.sch.id', '081234567892', 'SMAN 2 Solo', 'Jawa Tengah'],
      ['Owner Spoof', 'owner@example.test', '081234567899', 'Fake', 'DIY'],
      ['X', 'bad-email', '123', '', ''],
    ]);

    mockQuery
      .mockResolvedValueOnce({ rows: [adminUser] })
      .mockResolvedValueOnce({
        rows: [
          { id: 10, email: 'existing@sman2.sch.id', role: 'customer' },
          { id: 1, email: 'owner@example.test', role: 'admin' },
        ],
      })
      .mockResolvedValueOnce({ rows: [] });

    const res = await request(app)
      .post('/api/v1/admin/customers/import?mode=skip')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', xlsxBuffer, {
        filename: 'customers.xlsx',
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      format: 'xlsx',
      entity: 'customers',
      mode: 'skip',
      dry_run: false,
      total_rows: 4,
      created: 1,
      updated: 0,
      skipped: 1,
      failed: 2,
    });
    expect(res.body.data.created_accounts).toHaveLength(1);
    expect(res.body.data.created_accounts[0].email).toBe('budi.new@sman1.sch.id');
    expect(res.body.data.created_accounts[0].temporary_password).toBeTruthy();

    // Verify phone leading zero recovered to 081234567890 on INSERT
    expect(mockQuery.mock.calls[2][1][3]).toBe('081234567890');
  });

  it('supports customers dry_run=true and mode=upsert without creating passwords or mutating DB', async () => {
    const adminToken = signToken(1, 'admin');
    const csv = 'name,email,phone_wa\nSari,sari@smp3.sch.id,081234567893\n';

    mockQuery
      .mockResolvedValueOnce({ rows: [adminUser] })
      .mockResolvedValueOnce({ rows: [{ id: 12, email: 'sari@smp3.sch.id', role: 'customer' }] });

    const dryRes = await request(app)
      .post('/api/v1/admin/customers/import?mode=upsert&dry_run=true')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', Buffer.from(csv, 'utf8'), {
        filename: 'customers.csv',
        contentType: 'text/csv',
      });

    expect(dryRes.status).toBe(200);
    expect(dryRes.body.data).toMatchObject({
      format: 'csv',
      mode: 'upsert',
      dry_run: true,
      total_rows: 1,
      created: 0,
      updated: 1,
      skipped: 0,
      failed: 0,
    });
    expect(mockQuery).toHaveBeenCalledTimes(2);
  });

  it('imports categories from semicolon CSV with mode=upsert', async () => {
    const adminToken = signToken(1, 'admin');
    const csv = 'nama;slug;deskripsi\nAlat Musik;alat-musik;Update deskripsi\nBendera;;Kategori bendera\n';

    mockQuery
      .mockResolvedValueOnce({ rows: [adminUser] })
      .mockResolvedValueOnce({ rows: [{ id: 2, slug: 'alat-musik' }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    const res = await request(app)
      .post('/api/v1/admin/categories/import?mode=upsert')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', Buffer.from(csv, 'utf8'), {
        filename: 'categories.csv',
        contentType: 'text/csv',
      });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      format: 'csv',
      entity: 'categories',
      created: 1,
      updated: 1,
      skipped: 0,
      failed: 0,
    });
  });

  it('imports products from CSV, resolving categories by slug/name and reporting unknown category errors', async () => {
    const adminToken = signToken(1, 'admin');
    const csv = [
      'category,name,base_price,default_material,is_available',
      'alat-musik,Tenor Trio Set,Rp 2.450.000,Aluminium,ya',
      'tidak-ada,Produk Gagal,100000,Kain,true',
    ].join('\n');

    mockQuery
      .mockResolvedValueOnce({ rows: [adminUser] })
      .mockResolvedValueOnce({ rows: [{ id: 1, name: 'Alat Musik', slug: 'alat-musik' }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    const res = await request(app)
      .post('/api/v1/admin/products/import')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', Buffer.from(csv, 'utf8'), {
        filename: 'products.csv',
        contentType: 'text/csv',
      });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      entity: 'products',
      total_rows: 2,
      created: 1,
      failed: 1,
    });
    expect(res.body.data.errors[0]).toMatchObject({ row: 3, field: 'category' });
    expect(mockQuery.mock.calls[3][1][3]).toBe(2450000);
  });

  it('imports testimonials from CSV with rating and date validation', async () => {
    const adminToken = signToken(1, 'admin');
    const csv = [
      'author_name,institution_name,rating,content,event_date',
      'Dewi,SMAN 4 Bandung,5,"Hasil pengerjaan sangat bagus dan rapi",15/11/2026',
      'Rudi,SMP 2,9,"Rating tidak valid",2026-11-15',
    ].join('\n');

    mockQuery
      .mockResolvedValueOnce({ rows: [adminUser] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    const res = await request(app)
      .post('/api/v1/admin/testimonials/import')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', Buffer.from(csv, 'utf8'), {
        filename: 'testimonials.csv',
        contentType: 'text/csv',
      });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      entity: 'testimonials',
      total_rows: 2,
      created: 1,
      failed: 1,
    });
    expect(res.body.data.errors[0]).toMatchObject({ row: 3, field: 'rating' });
  });

  it('imports orders from .xlsx enforcing BR-03 payment requirement and recording payments & logs', async () => {
    const adminToken = signToken(1, 'admin');
    const xlsxBuffer = buildXlsxBuffer([
      ['customer_email', 'order_code', 'product_name', 'quantity', 'unit_price', 'order_status', 'paid_amount'],
      ['budi@sman1.sch.id', 'MP-IMP-001', 'Snare Drum 14"', 2, 1500000, 'selesai', 3000000],
      ['budi@sman1.sch.id', 'MP-IMP-002', 'Tenor Drum', 1, 1000000, 'dalam_produksi', 0],
    ]);

    const clientQuery = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ id: 88, order_code: 'MP-IMP-001' }] })
      .mockResolvedValueOnce({ rows: [{ id: 201 }] })
      .mockResolvedValueOnce({ rows: [{ id: 301 }] })
      .mockResolvedValueOnce({ rows: [] });

    mockQuery
      .mockResolvedValueOnce({ rows: [adminUser] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: 5,
            name: 'Budi Santoso',
            institution_name: 'SMAN 1 Semarang',
            email: 'budi@sman1.sch.id',
            phone_wa: '081234567890',
            address: 'Jl. Menteri Supeno No. 1, Semarang',
            province: 'Jawa Tengah',
            is_active: true,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ id: 1, name: 'Alat Musik', slug: 'alat-musik' }] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: 1,
            category_id: 1,
            name: 'Snare Drum 14"',
            base_price: 1500000,
            default_material: 'Stainless steel',
            default_size_info: '14 inch',
            category_name: 'Alat Musik',
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] });

    mockWithTransaction.mockImplementationOnce(async (fn) => fn({ query: clientQuery }));

    const res = await request(app)
      .post('/api/v1/admin/orders/import')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', xlsxBuffer, {
        filename: 'orders.xlsx',
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      format: 'xlsx',
      entity: 'orders',
      total_rows: 2,
      created: 1,
      failed: 1,
      payments_created: 1,
    });
    expect(res.body.data.errors[0]).toMatchObject({ row: 3, field: 'paid_amount' });
    expect(clientQuery.mock.calls[0][1][14]).toBe(true); // isCompleted -> completed_at populated
    expect(clientQuery.mock.calls[2][0]).toContain('INSERT INTO payments');
    expect(clientQuery.mock.calls[2][1][3]).toBe('transfer');
    expect(clientQuery.mock.calls[3][0]).toContain('INSERT INTO order_status_logs');
  });

  it('imports all-in-one historical sales CSV (data_asli.csv format) syncing customer, category, product, order, payment & logs', async () => {
    const adminToken = signToken(1, 'admin');
    const csv = [
      'ID_Pesanan,Tanggal,Nama_Pelanggan,Kategori_Pelanggan,Alamat,No_HP,Kategori_Produk,Item_Pesanan,Jumlah,Detail_Custom,Harga_Satuan,Total_Harga,Status_Pembayaran,Keterangan_Order,Momen_Kebutuhan,Wilayah,Sumber_Data',
      'MP-2025-001,2025-01-03,Siti Aminah (TK ABA Karangkajen),Sekolah TK,"Jl. Sisingamangaraja No. 45, Yogyakarta",0812-2345-XXXX,Kostum & Atribut Tim,Baju Seragam Drumband,17,"Ukuran TK, Biru-Kuning",168000,2856000,Lunas,Baru,Inventaris,D.I. Yogyakarta,Asli',
      'MP-2025-002,2025-01-07,Siti Aminah (TK ABA Karangkajen),Sekolah TK,"Jl. Sisingamangaraja No. 45, Yogyakarta",0812-2345-XXXX,Kostum & Atribut Tim,Topi / Shako Drumband,16,"Ukuran TK, Biru-Kuning",48000,768000,Lunas,Repeat Order,Inventaris,D.I. Yogyakarta,Asli',
    ].join('\n');

    const clientQuery = vi
      .fn()
      // 1 new customer
      .mockResolvedValueOnce({
        rows: [
          {
            id: 77,
            name: 'Siti Aminah',
            institution_name: 'TK ABA Karangkajen',
            email: 'siti-aminah-tk-aba-karangkajen@import.marchingpose.local',
            phone_wa: '0812-2345-XXXX',
            address: 'Jl. Sisingamangaraja No. 45, Yogyakarta',
            province: 'D.I. Yogyakarta',
          },
        ],
      })
      // 1 new category
      .mockResolvedValueOnce({ rows: [{ id: 12, name: 'Kostum & Atribut Tim', slug: 'kostum-atribut-tim' }] })
      // 2 new products
      .mockResolvedValueOnce({ rows: [{ id: 51, name: 'Baju Seragam Drumband' }] })
      .mockResolvedValueOnce({ rows: [{ id: 52, name: 'Topi / Shako Drumband' }] })
      // Order 1 + item + payment + log
      .mockResolvedValueOnce({ rows: [{ id: 501, order_code: 'MP-2025-001' }] })
      .mockResolvedValueOnce({ rows: [{ id: 601 }] })
      .mockResolvedValueOnce({ rows: [{ id: 701 }] })
      .mockResolvedValueOnce({ rows: [] })
      // Order 2 + item + payment + log
      .mockResolvedValueOnce({ rows: [{ id: 502, order_code: 'MP-2025-002' }] })
      .mockResolvedValueOnce({ rows: [{ id: 602 }] })
      .mockResolvedValueOnce({ rows: [{ id: 702 }] })
      .mockResolvedValueOnce({ rows: [] });

    mockQuery
      .mockResolvedValueOnce({ rows: [adminUser] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    mockWithTransaction.mockImplementationOnce(async (fn) => fn({ query: clientQuery }));

    const res = await request(app)
      .post('/api/v1/admin/orders/import')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', Buffer.from(csv, 'utf8'), {
        filename: 'data_asli.csv',
        contentType: 'text/csv',
      });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      format: 'csv',
      entity: 'orders',
      total_rows: 2,
      created: 2,
      skipped: 0,
      failed: 0,
      customers_created: 1,
      categories_created: 1,
      products_created: 2,
      payments_created: 2,
    });

    // Verify historical date preserved on orders, payments, and repeat link on Order 2
    const order1Params = clientQuery.mock.calls[4][1];
    expect(order1Params[0]).toBe('MP-2025-001');
    expect(order1Params[13]).toBe('selesai');
    expect(order1Params[15]).toBe('2025-01-03T12:00:00+07:00');
    const order2Params = clientQuery.mock.calls[8][1];
    expect(order2Params[2]).toBe(501); // repeated_from_order_id -> Order 1
    expect(order2Params[15]).toBe('2025-01-07T12:00:00+07:00');
    expect(clientQuery.mock.calls[6][1][3]).toBe('transfer');
    expect(clientQuery.mock.calls[6][1][4]).toBe('2025-01-03T12:00:00+07:00');
  });
});
