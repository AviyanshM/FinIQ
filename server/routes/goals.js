import { Router } from 'express';
import { z } from 'zod';
import { newId } from '../db.js';
import { HttpError, fields, mustChange, parse } from '../lib/http.js';
import { checkGoal } from '../services/alerts.js';
import { userGoals } from '../services/summary.js';
import { GOAL_CATEGORIES } from '../../shared/constants.js';

const goal = z.object({
  title: fields.text(80),
  category: z.enum(Object.keys(GOAL_CATEGORIES)),
  target: fields.money,
  saved: fields.optional(fields.moneyOrZero),
  targetDay: fields.clearable(fields.day),
});
const movement = z.object({ amount: z.coerce.number().refine((n) => n !== 0, 'Enter an amount').min(-1e13).max(1e13) });

export function goalRoutes({ db }) {
  const router = Router();
  const find = (req) => {
    const row = db.get('SELECT * FROM goals WHERE id = ? AND user_id = ?', req.params.id, req.user.id);
    if (!row) throw new HttpError(404, 'Goal not found');
    return row;
  };
  const save = (g) => {
    db.run('UPDATE goals SET title = ?, category = ?, target = ?, saved = ?, target_day = ? WHERE id = ?',
      g.title, g.category, g.target, g.saved, g.target_day, g.id);
    checkGoal(db, g);
  };

  router.get('/', (req, res) => res.json(userGoals(db, req.user.id)));

  router.post('/', (req, res) => {
    const data = parse(goal, req.body);
    const row = { id: newId(), user_id: req.user.id, ...data, saved: data.saved ?? 0 };
    db.run('INSERT INTO goals VALUES (?,?,?,?,?,?,?)',
      row.id, row.user_id, row.title, row.category, row.target, row.saved, row.targetDay ?? null);
    checkGoal(db, row);
    res.status(201).json({ ok: true });
  });

  router.put('/:id', (req, res) => {
    const current = find(req);
    const data = parse(goal.partial(), req.body);
    save({
      ...current,
      title: data.title ?? current.title,
      category: data.category ?? current.category,
      target: data.target ?? current.target,
      saved: data.saved ?? current.saved,
      target_day: data.targetDay === undefined ? current.target_day : data.targetDay,
    });
    res.json({ ok: true });
  });

  /** Positive amounts add money, negative amounts withdraw it. */
  router.post('/:id/funds', (req, res) => {
    const current = find(req);
    const { amount } = parse(movement, req.body);
    if (current.saved + amount < -0.005) throw new HttpError(400, 'You cannot withdraw more than is saved.');
    save({ ...current, saved: Math.max(0, current.saved + amount) });
    res.json({ ok: true });
  });

  router.delete('/:id', (req, res) => {
    mustChange(db.run('DELETE FROM goals WHERE id = ? AND user_id = ?', req.params.id, req.user.id), 'Goal');
    res.status(204).end();
  });

  return router;
}
