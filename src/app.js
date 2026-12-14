import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { requestId } from './middlewares/requestId.js';
import { generalLimiter } from './middlewares/rateLimit.js';
import { notFound } from './middlewares/notFound.js';
import { errorHandler } from './middlewares/errorHandler.js';
import docsRoutes from './modules/docs/docs.routes.js';
import v1Routes from './routes/index.js';

const app = express();

// Trust the first proxy (Vercel) so express-rate-limit sees the client IP.
app.set('trust proxy', 1);

app.use(helmet());
app.use(
  cors({
    origin(requestOrigin, callback) {
      if (!requestOrigin || env.corsOrigins.includes(requestOrigin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type'],
  })
);

const json100kb = express.json({ limit: '100kb' });

function isMultipartUploadPath(path) {
  return (
    path === '/api/v1/auth/me/avatar' ||
    /^\/api\/v1\/admin\/products\/\d+\/image$/.test(path) ||
    /^\/api\/v1\/admin\/testimonials\/\d+\/image$/.test(path) ||
    /^\/api\/v1\/admin\/(customers|categories|products|testimonials|orders)\/import$/.test(path)
  );
}

app.use((req, res, next) => {
  if (isMultipartUploadPath(req.path)) {
    return next();
  }
  return json100kb(req, res, next);
});
app.use(requestId);

if (env.NODE_ENV !== 'test') {
  app.use(morgan(':method :url :status :response-time ms'));
}

app.use('/', docsRoutes);
app.use('/api/v1', generalLimiter, v1Routes);

app.use(notFound);
app.use(errorHandler);

export default app;
