import { Router } from 'express';
import { getMarket } from '../services/quotes.js';

export function marketRoutes({ db }) {
  const router = Router();
  router.get('/', (_req, res) => res.json(getMarket(db)));
  return router;
}
