import { Router } from 'express';
import { z } from 'zod';
import { newId } from '../db.js';
import { HttpError, fields, mustChange, parse } from '../lib/http.js';
import { checkPrices } from '../services/alerts.js';

const watch = z.object({
  instrumentId: fields.text(60),
  direction: z.enum(['ABOVE', 'BELOW']),
  target: fields.money,
});

export function alertRoutes({ db }) {
  const router = Router();

  router.get('/', (req, res) => {
    res.json({
      alerts: db.all(
        `SELECT id, kind, message, is_read AS isRead, created_at AS createdAt
         FROM alerts WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 100`, req.user.id),
      watches: db.all(
        `SELECT w.id, w.direction, w.target, w.triggered_at AS triggeredAt, i.symbol, i.price
         FROM watches w JOIN instruments i ON i.id = w.instrument_id
         WHERE w.user_id = ? ORDER BY w.triggered_at IS NOT NULL, i.symbol`, req.user.id),
    });
  });

  router.get('/unread', (req, res) => {
    res.json(db.get('SELECT count(*) AS count FROM alerts WHERE user_id = ? AND is_read = 0', req.user.id));
  });

  router.post('/read', (req, res) => {
    db.run('UPDATE alerts SET is_read = 1 WHERE user_id = ?', req.user.id);
    res.json({ ok: true });
  });

  router.post('/watches', (req, res) => {
    const data = parse(watch, req.body);
    const found = db.get('SELECT 1 FROM instruments WHERE id = ? AND (owner_id IS NULL OR owner_id = ?)',
      data.instrumentId, req.user.id);
    if (!found) throw new HttpError(404, 'Instrument not found');
    db.run('INSERT INTO watches (id, user_id, instrument_id, direction, target) VALUES (?,?,?,?,?)',
      newId(), req.user.id, data.instrumentId, data.direction, data.target);
    checkPrices(db);
    res.status(201).json({ ok: true });
  });

  router.delete('/watches/:id', (req, res) => {
    mustChange(db.run('DELETE FROM watches WHERE id = ? AND user_id = ?', req.params.id, req.user.id), 'Price target');
    res.status(204).end();
  });

  router.delete('/:id', (req, res) => {
    mustChange(db.run('DELETE FROM alerts WHERE id = ? AND user_id = ?', req.params.id, req.user.id), 'Alert');
    res.status(204).end();
  });

  return router;
}
