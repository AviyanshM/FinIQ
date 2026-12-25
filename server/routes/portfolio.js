import { Router } from 'express';
import { z } from 'zod';
import { newId } from '../db.js';
import { HttpError, fields, mustChange, parse } from '../lib/http.js';
import { setPrice } from '../services/market.js';
import { getPortfolio, userTrades } from '../services/portfolio.js';
import { checkPrices } from '../services/alerts.js';
import { runRecurring } from '../services/recurring.js';
import { parseTrades } from '../../shared/trade-import.js';
import { ASSET_TYPES } from '../../shared/constants.js';
import { buildPositions } from '../../shared/portfolio.js';
import { addDays, toDay } from '../../shared/dates.js';

const trade = z.object({
  symbol: z.string().trim().toUpperCase().regex(/^[A-Z0-9.&_-]{1,20}$/, 'Use letters, numbers, . & _ or -'),
  name: fields.optional(fields.text(80)),
  type: fields.optional(z.enum(Object.keys(ASSET_TYPES))),
  side: z.enum(['BUY', 'SELL']),
  quantity: z.coerce.number().positive('Must be greater than 0').max(1e12),
  price: fields.money,
  day: fields.day,
});
const price = z.object({ price: fields.money });

export function portfolioRoutes({ db }) {
  const router = Router();

  router.get('/', (req, res) => {
    runRecurring(db, req.user.id);
    res.json(getPortfolio(db, req.user.id));
  });

  /** Shared catalogue plus the caller's own custom instruments. */
  router.get('/instruments', (req, res) => {
    res.json(db.all(
      `SELECT id, symbol, name, type, price FROM instruments
       WHERE owner_id IS NULL OR owner_id = ? ORDER BY symbol`, req.user.id));
  });

  /** Adds one trade. Must run inside a transaction. */
  const record = (userId, data) => {
      // One day of slack: the user's calendar can be ahead of the server's.
      if (data.day > addDays(toDay(), 1)) throw new HttpError(400, 'A trade cannot be dated in the future.');
    let instrument = db.get(
        `SELECT id FROM instruments WHERE symbol = ? AND (owner_id IS NULL OR owner_id = ?)
         ORDER BY owner_id IS NOT NULL LIMIT 1`, data.symbol, userId);
      if (!instrument) {
        if (data.side === 'SELL') throw new HttpError(400, `You do not hold ${data.symbol}.`);
        if (!data.name || !data.type) throw new HttpError(400, 'Add a name and type for a new symbol.');
        instrument = { id: newId() };
        db.run(`INSERT INTO instruments (id, owner_id, symbol, name, type, price, prev_close, updated_at)
          VALUES (?,?,?,?,?,?,?,?)`, instrument.id, userId,
          data.symbol, data.name, data.type, data.price, data.price, new Date().toISOString());
        setPrice(db, instrument.id, data.price);
      }
      const next = { instrumentId: instrument.id, side: data.side, quantity: data.quantity, price: data.price, day: data.day };
      buildPositions([...userTrades(db, userId), next]); // throws if a sell exceeds holdings
      db.run('INSERT INTO trades VALUES (?,?,?,?,?,?,?)', newId(), userId, instrument.id,
        data.side, data.quantity, data.price, data.day);
  };

  router.post('/trades', (req, res) => {
    const data = parse(trade, req.body);
    db.transaction(() => record(req.user.id, data));
    res.status(201).json({ ok: true });
  });

  /** Imports a broker trade book. Either every row is added or none is. */
  router.post('/import', (req, res) => {
    const { csv } = parse(z.object({ csv: z.string().min(1, 'The file is empty').max(400_000) }), req.body);
    let rows;
    try {
      rows = parseTrades(csv);
    } catch (error) {
      throw new HttpError(400, error.message);
    }
    if (!rows.length || rows.length > 2000) throw new HttpError(400, 'Import between 1 and 2000 trades at a time.');
    // Oldest first so that a sale never arrives before its purchase.
    rows.sort((a, b) => a.day.localeCompare(b.day) || a.side.localeCompare(b.side));
    db.transaction(() => {
      for (const row of rows) {
        const data = parse(trade, { ...row, name: row.symbol, type: 'STOCK' });
        record(req.user.id, data);
      }
    });
    res.status(201).json({ imported: rows.length });
  });

  router.delete('/trades/:id', (req, res) => {
    const rest = userTrades(db, req.user.id).filter((t) => t.id !== req.params.id);
    try {
      buildPositions(rest);
    } catch {
      throw new HttpError(400, 'Delete the later sale first; it depends on this purchase.');
    }
    mustChange(db.run('DELETE FROM trades WHERE id = ? AND user_id = ?', req.params.id, req.user.id), 'Trade');
    res.status(204).end();
  });

  router.put('/instruments/:id/price', (req, res) => {
    const data = parse(price, req.body);
    if (!db.get('SELECT 1 FROM instruments WHERE id = ? AND owner_id = ?', req.params.id, req.user.id)) {
      throw new HttpError(404, 'Only your own custom instruments can be repriced.');
    }
    setPrice(db, req.params.id, data.price);
    checkPrices(db);
    res.json({ ok: true });
  });

  return router;
}
