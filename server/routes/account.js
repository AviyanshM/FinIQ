import { Router } from 'express';
import { z } from 'zod';
import { password } from './auth.js';
import { hashPassword, publicUser, verifyPassword } from '../lib/auth.js';
import { HttpError, fields, parse } from '../lib/http.js';
import { userTrades } from '../services/portfolio.js';
import { userAccounts, userGoals } from '../services/summary.js';
import { CURRENCIES } from '../../shared/constants.js';

const profile = z.object({
  name: fields.text(80).optional(),
  currency: z.enum(Object.keys(CURRENCIES)).optional(),
  monthlyIncome: fields.clearable(z.coerce.number().positive().max(1e13)),
  moveThreshold: z.coerce.number().min(0.5).max(50).optional(),
});
const passwordChange = z.object({ current: z.string().min(1, 'Required'), next: password });

export function accountRoutes({ db, auth }) {
  const router = Router();

  router.patch('/', (req, res) => {
    const data = parse(profile, req.body);
    const u = req.user;
    db.run('UPDATE users SET name = ?, currency = ?, monthly_income = ?, move_threshold = ? WHERE id = ?',
      data.name ?? u.name,
      data.currency ?? u.currency,
      data.monthlyIncome === undefined ? u.monthly_income : data.monthlyIncome,
      data.moveThreshold ?? u.move_threshold,
      u.id);
    res.json(publicUser(db.get('SELECT * FROM users WHERE id = ?', u.id)));
  });

  router.put('/password', async (req, res) => {
    const data = parse(passwordChange, req.body);
    if (!(await verifyPassword(data.current, req.user.password_hash))) {
      throw new HttpError(400, 'Your current password is incorrect.');
    }
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(data.next), req.user.id);
    auth.revokeAll(req.user.id); // signs out every other device
    res.json({ token: auth.startSession(req, res, req.user.id) });
  });

  router.get('/export', (req, res) => {
    const id = req.user.id;
    res.attachment('finiq-export.json').json({
      exportedAt: new Date().toISOString(),
      note: 'Amounts are in INR.',
      profile: publicUser(req.user),
      trades: userTrades(db, id),
      expenses: db.all('SELECT day, category, description, amount FROM expenses WHERE user_id = ? ORDER BY day', id),
      budgets: db.all('SELECT category, amount FROM budgets WHERE user_id = ?', id),
      goals: userGoals(db, id),
      accounts: userAccounts(db, id),
      incomes: db.all('SELECT day, source, amount FROM incomes WHERE user_id = ? ORDER BY day', id),
      recurring: db.all('SELECT kind, label, amount, category, next_day AS nextDay FROM recurring WHERE user_id = ?', id),
      riskAnswers: JSON.parse(req.user.risk_answers ?? 'null'),
      simulator: JSON.parse(db.get('SELECT state FROM sims WHERE user_id = ?', id)?.state ?? 'null'),
    });
  });

  router.post('/delete', async (req, res) => {
    if (!(await verifyPassword(String(req.body?.password ?? ''), req.user.password_hash))) {
      throw new HttpError(400, 'Password is incorrect.');
    }
    const admins = db.get("SELECT count(*) AS n FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE'").n;
    if (req.user.role === 'ADMIN' && admins === 1) {
      throw new HttpError(400, 'You are the only administrator. Promote someone else first.');
    }
    db.transaction(() => {
      db.run('DELETE FROM trades WHERE user_id = ?', req.user.id);
      db.run('DELETE FROM users WHERE id = ?', req.user.id);
    });
    auth.endSession(req, res);
    res.status(204).end();
  });

  return router;
}
