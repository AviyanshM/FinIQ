import express from 'express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createAuth } from './lib/auth.js';
import { HttpError, errorHandler, rateLimit, securityHeaders } from './lib/http.js';
import { accountRoutes } from './routes/account.js';
import { adminRoutes } from './routes/admin.js';
import { advisorRoutes } from './routes/advisor.js';
import { alertRoutes } from './routes/alerts.js';
import { authRoutes } from './routes/auth.js';
import { cashflowRoutes } from './routes/cashflow.js';
import { goalRoutes } from './routes/goals.js';
import { portfolioRoutes } from './routes/portfolio.js';
import { marketRoutes } from './routes/market.js';
import { planRoutes } from './routes/plan.js';
import { simRoutes } from './routes/sim.js';
import { wealthRoutes } from './routes/wealth.js';
import { getSummary } from './services/summary.js';

/** Builds the Express app. Dependencies are injected so tests can use an in-memory database. */
export function createApp({ db, config }) {
  const auth = createAuth(db, config.jwtSecret);
  const context = { db, auth, config };
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use(securityHeaders(config));
  app.use('/api', rateLimit({ windowMs: 15 * 60_000, max: 1500 }), express.json({ limit: '512kb' }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', authRoutes(context));

  const protect = auth.authenticate;
  app.get('/api/summary', protect, (req, res) => res.json(getSummary(db, req.user)));
  app.use('/api/account', protect, accountRoutes(context));
  app.use('/api/portfolio', protect, portfolioRoutes(context));
  app.use('/api/cashflow', protect, cashflowRoutes(context));
  app.use('/api/goals', protect, goalRoutes(context));
  app.use('/api/wealth', protect, wealthRoutes(context));
  app.use('/api/plan', protect, planRoutes(context));
  app.use('/api/market', protect, marketRoutes(context));
  app.use('/api/sim', protect, simRoutes(context));
  app.use('/api/alerts', protect, alertRoutes(context));
  app.use('/api/advisor', protect, advisorRoutes(context));
  app.use('/api/admin', protect, adminRoutes(context));
  app.use('/api', () => {
    throw new HttpError(404, 'Not found');
  });

  // The API and the web app share one origin, so no CORS configuration exists.
  if (existsSync(config.webDir)) {
    app.use(express.static(config.webDir, { index: false }));
    app.get('/{*path}', (_req, res) => res.sendFile(join(config.webDir, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
