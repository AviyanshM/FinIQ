import { newId } from '../db.js';
import { EXPENSE_CATEGORIES } from '../../shared/constants.js';
import { monthOf, toDay } from '../../shared/dates.js';

const inr = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;

/** Creates an alert unless one with the same key already exists for the user. */
export function raise(db, userId, kind, dedupeKey, message) {
  db.run('INSERT OR IGNORE INTO alerts (id, user_id, kind, message, dedupe_key) VALUES (?,?,?,?,?)',
    newId(), userId, kind, message, dedupeKey);
}

export function checkGoal(db, goal) {
  const percent = (goal.saved / goal.target) * 100;
  const milestone = [100, 75, 50].find((m) => percent >= m);
  if (!milestone) return;
  raise(db, goal.user_id, 'GOAL', `goal:${goal.id}:${milestone}`,
    milestone === 100 ? `${goal.title} is fully funded.` : `${goal.title} passed ${milestone}% of its target.`);
}

export function checkSpending(db, userId, today = toDay()) {
  const month = monthOf(today);
  const user = db.get('SELECT monthly_income FROM users WHERE id = ?', userId);
  const rows = db.all(
    'SELECT category, sum(amount) AS spent FROM expenses WHERE user_id = ? AND day LIKE ? GROUP BY category',
    userId, `${month}-%`,
  );
  const budgets = new Map(db.all('SELECT * FROM budgets WHERE user_id = ?', userId).map((b) => [b.category, b.amount]));
  for (const { category, spent } of rows) {
    const limit = budgets.get(category);
    if (limit && spent > limit) {
      raise(db, userId, 'BUDGET', `budget:${category}:${month}`,
        `${EXPENSE_CATEGORIES[category]} is over its ${inr(limit)} budget this month.`);
    }
  }
  const total = rows.reduce((s, r) => s + r.spent, 0);
  if (user.monthly_income && total > user.monthly_income) {
    raise(db, userId, 'BUDGET', `income:${month}`, `Spending this month (${inr(total)}) is above your income.`);
  }
}

/** Daily price moves on held instruments, and user-defined price targets. */
export function checkPrices(db, today = toDay()) {
  const held = db.all(`
    SELECT t.user_id, u.move_threshold, i.id, i.symbol, i.name, i.price, i.prev_close
    FROM trades t
    JOIN instruments i ON i.id = t.instrument_id
    JOIN users u ON u.id = t.user_id
    GROUP BY t.user_id, i.id
    HAVING sum(CASE t.side WHEN 'BUY' THEN t.quantity ELSE -t.quantity END) > 1e-9`);
  for (const h of held) {
    const change = ((h.price - h.prev_close) / h.prev_close) * 100;
    if (Math.abs(change) >= h.move_threshold) {
      raise(db, h.user_id, change > 0 ? 'UP' : 'DOWN', `move:${h.id}:${today}`,
        `${h.name} is ${change > 0 ? 'up' : 'down'} ${Math.abs(change).toFixed(1)}% today.`);
    }
  }

  const hit = db.all(`
    SELECT w.*, i.symbol, i.price FROM watches w JOIN instruments i ON i.id = w.instrument_id
    WHERE w.triggered_at IS NULL
      AND ((w.direction = 'ABOVE' AND i.price >= w.target) OR (w.direction = 'BELOW' AND i.price <= w.target))`);
  for (const w of hit) {
    raise(db, w.user_id, 'TARGET', `watch:${w.id}`,
      `${w.symbol} went ${w.direction.toLowerCase()} your target of ${inr(w.target)}.`);
    db.run('UPDATE watches SET triggered_at = ? WHERE id = ?', new Date().toISOString(), w.id);
  }
}
