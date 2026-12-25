import { Router } from 'express';
import { z } from 'zod';
import { newId } from '../db.js';
import { HttpError, fields, mustChange, parse } from '../lib/http.js';
import { getSummary, userAccounts } from '../services/summary.js';
import { ACCOUNT_KINDS } from '../../shared/constants.js';

const optionalNumber = (max) => fields.optional(z.coerce.number().min(0, 'Cannot be negative').max(max));
const account = z.object({
  name: fields.text(80),
  kind: z.enum(Object.keys(ACCOUNT_KINDS)),
  balance: fields.moneyOrZero,
  rate: optionalNumber(100),
  payment: optionalNumber(1e13),
});

export function wealthRoutes({ db }) {
  const router = Router();

  router.get('/', (req, res) => {
    const { accounts, wealth, portfolio } = getSummary(db, req.user);
    res.json({ accounts, wealth, allocation: portfolio.allocation });
  });

  router.post('/accounts', (req, res) => {
    const a = parse(account, req.body);
    db.run('INSERT INTO accounts VALUES (?,?,?,?,?,?,?)', newId(), req.user.id, a.name, a.kind,
      a.balance, a.rate ?? 0, a.payment ?? 0);
    res.status(201).json({ ok: true });
  });

  router.put('/accounts/:id', (req, res) => {
    const current = userAccounts(db, req.user.id).find((a) => a.id === req.params.id);
    if (!current) throw new HttpError(404, 'Account not found');
    const data = parse(account.partial(), req.body);
    const next = { ...current, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) };
    db.run('UPDATE accounts SET name = ?, kind = ?, balance = ?, rate = ?, payment = ? WHERE id = ?',
      next.name, next.kind, next.balance, next.rate, next.payment, current.id);
    res.json({ ok: true });
  });

  router.delete('/accounts/:id', (req, res) => {
    mustChange(db.run('DELETE FROM accounts WHERE id = ? AND user_id = ?', req.params.id, req.user.id), 'Account');
    res.status(204).end();
  });

  return router;
}
