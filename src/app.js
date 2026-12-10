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

app.use(express.json({ limit: '100kb' }));
app.use(requestId);

if (env.NODE_ENV !== 'test') {
  app.use(morgan(':method :url :status :response-time ms'));
}

app.use('/', docsRoutes);
app.use('/api/v1', generalLimiter, v1Routes);

app.use(notFound);
app.use(errorHandler);

export default app;
