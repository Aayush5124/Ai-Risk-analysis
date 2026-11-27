import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { storeKind } from './db/index.js';
import { requireAuth } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import childRoutes from './routes/children.js';
import demoRoutes from './routes/demo.js';
import sessionRoutes from './routes/sessions.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  app.use(helmet({
    hsts: { maxAge: 31536000, includeSubDomains: true },
    crossOriginResourcePolicy: { policy: 'same-site' },
  }));
  app.use(cors({ origin: config.corsOrigin, credentials: false }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/v1/health', async (_req, res) => {
    let inference = 'down';
    try {
      const r = await fetch(`${config.inferenceUrl}/health`, { signal: AbortSignal.timeout(2000) });
      const b = await r.json();
      inference = b.models_loaded ? 'ok' : 'starting';
    } catch { /* unreachable */ }
    res.json({ status: 'ok', store: storeKind(), inference });
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/children', childRoutes);
  app.use('/api/v1/sessions', sessionRoutes);
  app.use('/api/v1/demo', demoRoutes);

  app.get('/api/v1/model', requireAuth, async (_req, res) => {
    try {
      const r = await fetch(`${config.inferenceUrl}/internal/v1/model`, {
        headers: { 'X-Internal-Token': config.internalToken },
        signal: AbortSignal.timeout(5000),
      });
      res.status(r.status).json(await r.json());
    } catch {
      res.status(503).json({ error: 'inference_unavailable', message: 'Model service is not reachable.' });
    }
  });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'not_found' }));

  // Express 5 forwards async errors here
  app.use((err, _req, res, _next) => {
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'bad_json' });
    console.error(err);
    return res.status(500).json({ error: 'internal', message: 'Something went wrong.' });
  });
  return app;
}
