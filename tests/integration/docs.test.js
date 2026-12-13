import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';

vi.mock('../../src/db/pool.js', () => ({
  query: vi.fn(),
  pool: { end: vi.fn() },
  withTransaction: vi.fn(),
}));

const { default: app } = await import('../../src/app.js');

describe('API Explorer Dashboard (/ & /docs)', () => {
  it('GET / and GET /docs return CSP-safe HTML without inline scripts or handlers', async () => {
    for (const path of ['/', '/docs']) {
      const res = await request(app).get(path);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.text).toContain('Marching Pose API');
      expect(res.text).toContain('id="guide-banner"');
      expect(res.text).toContain('id="tutorial-modal"');
      expect(res.text).toContain('id="open-guide-btn"');
      expect(res.text).toContain('id="body-form-container"');
      expect(res.text).toContain('data-body-mode="form"');
      expect(res.text).toContain('/docs/styles.css');
      expect(res.text).toContain('/docs/app.js');
      expect(res.text).not.toMatch(/<script(?![^>]*\bsrc=)/i);
      expect(res.text).not.toMatch(/\sonclick=/i);
    }
  });

  it('GET /docs/styles.css and /docs/app.js return CSS and JS assets', async () => {
    const cssRes = await request(app).get('/docs/styles.css');
    expect(cssRes.status).toBe(200);
    expect(cssRes.headers['content-type']).toContain('text/css');

    const jsRes = await request(app).get('/docs/app.js');
    expect(jsRes.status).toBe(200);
    expect(jsRes.headers['content-type']).toContain('application/javascript');
    expect(jsRes.text).toContain('/docs/collection.json');
    expect(jsRes.text).toContain('formdata');
  });

  it('GET /docs/collection.json returns the 10-folder Postman collection with file upload formdata', async () => {
    const res = await request(app).get('/docs/collection.json');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body.info.name).toBe('Marching Pose API (v1)');
    expect(res.body.item).toHaveLength(10);

    const authFolder = res.body.item.find((f) => f.name === '02 Auth');
    const avatarReq = authFolder.item.find((i) => i.name === 'Upload Profile Avatar');
    expect(avatarReq.request.body.mode).toBe('formdata');
    expect(avatarReq.request.body.formdata[0]).toMatchObject({ key: 'avatar', type: 'file' });
  });
});
