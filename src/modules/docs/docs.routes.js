import fs from 'node:fs';
import { Router } from 'express';

const htmlContent = fs.readFileSync(new URL('../../docs-ui/index.html', import.meta.url), 'utf8');
const cssContent = fs.readFileSync(new URL('../../docs-ui/styles.css', import.meta.url), 'utf8');
const jsContent = fs.readFileSync(new URL('../../docs-ui/app.js', import.meta.url), 'utf8');
const collectionContent = fs.readFileSync(
  new URL('../../../docs/postman_collection.json', import.meta.url),
  'utf8'
);

const router = Router();

function sendHtml(_req, res) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.status(200).send(htmlContent);
}

router.get('/', sendHtml);
router.get('/docs', sendHtml);

router.get('/docs/styles.css', (_req, res) => {
  res.setHeader('Content-Type', 'text/css; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.status(200).send(cssContent);
});

router.get('/docs/app.js', (_req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.status(200).send(jsContent);
});

router.get('/docs/collection.json', (_req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.status(200).send(collectionContent);
});

export default router;
