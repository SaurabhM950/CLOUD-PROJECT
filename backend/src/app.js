import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createTenantsRouter } from './routes/tenants.js';
import { createFilesRouter } from './routes/files.js';
import { createShareRouter } from './routes/share.js';
import { errorHandler } from './middleware/errorHandler.js';

export function createApp({ db, storage }) {
  const app = express();
  app.set('trust proxy', 1);

  // Security headers (relaxed cross-origin resource policy so frontend can preview images/PDFs)
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false,
    })
  );

  // CORS configuration
  const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        // Allow server-to-server requests (curl, evaluators, Postman)
        if (!origin || allowedOrigins.includes('*')) {
          return callback(null, true);
        }
        const normalized = origin.replace(/\/+$/, '');
        if (
          allowedOrigins.includes(normalized) ||
          /^https:\/\/[a-z0-9-]+\.(vercel|netlify)\.app$/i.test(normalized) ||
          /^http:\/\/localhost:\d+$/i.test(normalized)
        ) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} is not allowed by CORS policy.`));
      },
      credentials: true,
      exposedHeaders: ['Content-Disposition', 'X-Share-Expires-At'],
    })
  );

  // Basic rate limiting on auth endpoints
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please try again in a few minutes.' },
  });

  app.use(express.json({ limit: '1mb' }));

  // Mandatory /health and public /api/config
  app.use(createHealthRouter());

  // Public expiring share links: GET /s/:token
  app.use(createShareRouter(db, storage));

  // REST API routes
  app.use('/api/auth', authLimiter, createAuthRouter(db));
  app.use('/api/tenants', createTenantsRouter(db));
  app.use('/api/files', createFilesRouter(db, storage));

  // Root info endpoint
  app.get('/', (_req, res) => {
    res.json({
      service: 'CampusDrive API',
      problem: 3,
      health: '/health',
      docs: '/api/config',
    });
  });

  // 404 fallback
  app.use((req, res) => {
    res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
  });

  // Central error handler
  app.use(errorHandler);

  return app;
}
