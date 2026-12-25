import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../lib/http.js';
import { getSummary } from '../services/summary.js';
import { QUESTIONS } from '../../shared/advice.js';

const answer = z.coerce.number().int().min(0).max(2);
const answers = z.object(Object.fromEntries(QUESTIONS.map((q) => [q.id, answer])));

export function planRoutes({ db }) {
  const router = Router();

  router.get('/', (req, res) => {
    res.json({ ...getSummary(db, req.user).plan, answers: JSON.parse(req.user.risk_answers ?? 'null') });
  });

  router.put('/', (req, res) => {
    db.run('UPDATE users SET risk_answers = ? WHERE id = ?', JSON.stringify(parse(answers, req.body)), req.user.id);
    res.json({ ok: true });
  });

  return router;
}
