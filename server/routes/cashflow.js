import { Router } from 'express';
import { z } from 'zod';
import { newId } from '../db.js';
import { HttpError, fields, mustChange, parse } from '../lib/http.js';
import { checkSpending } from '../services/alerts.js';
import { effectiveIncome, monthlySpend } from '../services/summary.js';
import { runRecurring } from '../services/recurring.js';
import { EXPENSE_CATEGORIES, RECURRING_KINDS } from '../../shared/constants.js';
import { addDays, monthOf, toDay } from '../../shared/dates.js';

const category = z.enum(Object.keys(EXPENSE_CATEGORIES));
const expense = z.object({
  amount: fields.money,
  category,
  description: fields.text(120),
  day: fields.optional(fields.day),
});
const income = z.object({ amount: fields.money, source: fields.text(80), day: fields.optional(fields.day) });
const schedule = z.object({
  kind: z.enum(Object.keys(RECURRING_KINDS)),
  label: fields.text(80),
  amount: fields.money,
  category: fields.optional(category),
  symbol: fields.optional(z.string().trim().toUpperCase().max(20)),
  start: fields.optional(fields.day),
});
const bulk = z.object({ rows: z.array(expense).min(1, 'No rows to import').max(2000) });
const budget = z.object({ amount: fields.moneyOrZero });
const monthQuery = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM').default(() => monthOf(toDay())),
});

export function cashflowRoutes({ db }) {
  const router = Router();
  const insert = (userId, e) =>
    db.run('INSERT INTO expenses VALUES (?,?,?,?,?,?)', newId(), userId, e.amount, e.category, e.description, e.day ?? toDay());

  router.get('/', (req, res) => {
    runRecurring(db, req.user.id);
    const { month } = parse(monthQuery, req.query);
    res.json({
      month,
      expenses: db.all(
        `SELECT id, amount, category, description, day FROM expenses
         WHERE user_id = ? AND day LIKE ? ORDER BY day DESC, rowid DESC`, req.user.id, `${month}-%`),
      budgets: Object.fromEntries(
        db.all('SELECT category, amount FROM budgets WHERE user_id = ?', req.user.id).map((b) => [b.category, b.amount])),
      trend: monthlySpend(db, req.user.id, month, 12),
      income: effectiveIncome(db, req.user, month),
      incomes: db.all(
        `SELECT id, amount, source, day FROM incomes WHERE user_id = ? AND day LIKE ?
         ORDER BY day DESC, rowid DESC`, req.user.id, `${month}-%`),
      recurring: db.all(
        `SELECT r.id, r.kind, r.label, r.amount, r.category, r.day_of_month AS dayOfMonth,
                r.next_day AS nextDay, i.symbol
         FROM recurring r LEFT JOIN instruments i ON i.id = r.instrument_id
         WHERE r.user_id = ? ORDER BY r.next_day`, req.user.id),
    });
  });

  router.get('/all', (req, res) => {
    res.json(db.all('SELECT day, category, description, amount FROM expenses WHERE user_id = ? ORDER BY day', req.user.id));
  });

  router.post('/', (req, res) => {
    insert(req.user.id, parse(expense, req.body));
    checkSpending(db, req.user.id);
    res.status(201).json({ ok: true });
  });

  router.post('/import', (req, res) => {
    const { rows } = parse(bulk, req.body);
    db.transaction(() => rows.forEach((row) => insert(req.user.id, row)));
    checkSpending(db, req.user.id);
    res.status(201).json({ imported: rows.length });
  });

  router.post('/incomes', (req, res) => {
    const data = parse(income, req.body);
    db.run('INSERT INTO incomes VALUES (?,?,?,?,?)', newId(), req.user.id, data.amount, data.source, data.day ?? toDay());
    res.status(201).json({ ok: true });
  });

  router.delete('/incomes/:id', (req, res) => {
    mustChange(db.run('DELETE FROM incomes WHERE id = ? AND user_id = ?', req.params.id, req.user.id), 'Income');
    res.status(204).end();
  });

  router.post('/recurring', (req, res) => {
    const data = parse(schedule, req.body);
    const start = data.start ?? toDay();
    if (start < addDays(toDay(), -366)) throw new HttpError(400, 'Start no more than a year back.');
    if (data.kind === 'EXPENSE' && !data.category) throw new HttpError(400, 'Choose a category.');
    let instrumentId = null;
    if (data.kind === 'INVEST') {
      instrumentId = db.get(
        'SELECT id FROM instruments WHERE symbol = ? AND (owner_id IS NULL OR owner_id = ?)',
        data.symbol ?? '', req.user.id)?.id;
      if (!instrumentId) throw new HttpError(400, 'Choose what to invest in.');
    }
    db.run('INSERT INTO recurring VALUES (?,?,?,?,?,?,?,?,?)', newId(), req.user.id, data.kind, data.label,
      data.amount, data.kind === 'EXPENSE' ? data.category : null, instrumentId, Number(start.slice(8)), start);
    runRecurring(db, req.user.id);
    checkSpending(db, req.user.id);
    res.status(201).json({ ok: true });
  });

  router.delete('/recurring/:id', (req, res) => {
    mustChange(db.run('DELETE FROM recurring WHERE id = ? AND user_id = ?', req.params.id, req.user.id), 'Schedule');
    res.status(204).end();
  });

  router.put('/budgets/:category', (req, res) => {
    const key = parse(category, req.params.category);
    const { amount } = parse(budget, req.body);
    if (amount) {
      db.run(`INSERT INTO budgets VALUES (?,?,?) ON CONFLICT DO UPDATE SET amount = excluded.amount`, req.user.id, key, amount);
      checkSpending(db, req.user.id);
    } else {
      db.run('DELETE FROM budgets WHERE user_id = ? AND category = ?', req.user.id, key);
    }
    res.json({ ok: true });
  });

  router.put('/:id', (req, res) => {
    const data = parse(expense.partial(), req.body);
    const current = db.get('SELECT * FROM expenses WHERE id = ? AND user_id = ?', req.params.id, req.user.id);
    if (!current) throw new HttpError(404, 'Expense not found');
    const next = { ...current, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) };
    db.run('UPDATE expenses SET amount = ?, category = ?, description = ?, day = ? WHERE id = ?',
      next.amount, next.category, next.description, next.day, current.id);
    checkSpending(db, req.user.id);
    res.json({ ok: true });
  });

  router.delete('/:id', (req, res) => {
    mustChange(db.run('DELETE FROM expenses WHERE id = ? AND user_id = ?', req.params.id, req.user.id), 'Expense');
    res.status(204).end();
  });

  return router;
}
