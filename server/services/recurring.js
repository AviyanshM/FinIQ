import { newId } from '../db.js';
import { nextMonthly, toDay } from '../../shared/dates.js';

const MAX_CATCH_UP = 24;

/**
 * Records every scheduled item that has come due. Safe to call often: each run
 * moves `next_day` forward in the same transaction that writes the entry.
 */
export function runRecurring(db, userId, today = toDay()) {
  const due = db.all('SELECT * FROM recurring WHERE user_id = ? AND next_day <= ?', userId, today);
  if (!due.length) return;
  db.transaction(() => {
    for (const item of due) {
      let day = item.next_day;
      for (let i = 0; day <= today && i < MAX_CATCH_UP; i++) {
        apply(db, item, day);
        day = nextMonthly(day, item.day_of_month);
      }
      db.run('UPDATE recurring SET next_day = ? WHERE id = ?', day, item.id);
    }
  });
}

function apply(db, item, day) {
  if (item.kind === 'EXPENSE') {
    db.run('INSERT INTO expenses VALUES (?,?,?,?,?,?)', newId(), item.user_id, item.amount, item.category, item.label, day);
  } else if (item.kind === 'INCOME') {
    db.run('INSERT INTO incomes VALUES (?,?,?,?,?)', newId(), item.user_id, item.amount, item.label, day);
  } else {
    // Buys at the last close on or before the due day.
    const price = db.get('SELECT close FROM closes WHERE instrument_id = ? AND day <= ? ORDER BY day DESC LIMIT 1',
      item.instrument_id, day)?.close
      ?? db.get('SELECT price FROM instruments WHERE id = ?', item.instrument_id).price;
    db.run('INSERT INTO trades VALUES (?,?,?,?,?,?,?)', newId(), item.user_id, item.instrument_id,
      'BUY', Math.round((item.amount / price) * 1e6) / 1e6, price, day);
  }
}
