import { randomInt } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../lib/http.js';
import { currentTrend, getMarket } from '../services/quotes.js';
import { getSummary } from '../services/summary.js';
import { BY_ID } from '../../shared/catalog.js';
import { ACCOUNT_KINDS } from '../../shared/constants.js';
import { monthOf } from '../../shared/dates.js';
import { act, createSim } from '../../shared/sim.js';

const action = z.object({
  type: z.enum(['buy', 'sell', 'sip', 'goal', 'repay', 'advance']),
  id: z.string().max(60).optional(),
  amount: z.coerce.number().min(0).max(1e13).optional(),
  months: z.coerce.number().int().min(1).max(120).optional(),
});

/** Builds a practice world from a copy of the user's real position. */
function fromLedger(db, user) {
  const summary = getSummary(db, user);
  const market = getMarket(db);
  const { accounts, wealth, spending, goals, portfolio } = summary;
  const assumed = [];
  const income = spending.income || 60000;
  if (!spending.income) assumed.push('a monthly income of ₹60,000, because none is recorded');
  const spend = spending.average || Math.round(income * 0.65);
  if (!spending.average) assumed.push('spending of 65% of income, because none is recorded');
  if (!accounts.length) assumed.push('three months of income as starting cash, because no balances are added');

  const tradable = portfolio.holdings.filter((h) => BY_ID[h.symbol] && !h.custom);
  const debts = accounts.filter((a) => ACCOUNT_KINDS[a.kind].debt);
  const fixed = accounts.filter((a) => !ACCOUNT_KINDS[a.kind].debt && !ACCOUNT_KINDS[a.kind].liquid);
  const debt = wealth.debts;
  const other = fixed.reduce((s, a) => s + a.balance, 0)
    + portfolio.totals.value - tradable.reduce((s, h) => s + h.value, 0);
  if (other > 0) assumed.push('property, crypto and funds outside the practice market keep a fixed value');

  return createSim({
    seed: randomInt(1, 1_000_000),
    month: monthOf(summary.today),
    // Money set aside for goals sits in the goals, not in spendable cash.
    cash: accounts.length ? Math.max(0, wealth.liquid - wealth.earmarked) : income * 3,
    income,
    spending: spend,
    debt,
    debtRate: debt ? debts.reduce((s, a) => s + a.balance * a.rate, 0) / debt / 100 : 0,
    emi: debts.reduce((s, a) => s + a.payment, 0),
    other,
    holdings: tradable.map((h) => ({ id: h.symbol, value: h.value })),
    goals,
    prices: Object.fromEntries(market.filter((m) => m.priceInr).map((m) => [m.id, m.priceInr])),
    regime: currentTrend(market),
    assumed,
  });
}

export function simRoutes({ db }) {
  const router = Router();
  const load = (userId) => JSON.parse(db.get('SELECT state FROM sims WHERE user_id = ?', userId)?.state ?? 'null');
  const save = (userId, state) =>
    db.run('INSERT INTO sims VALUES (?,?) ON CONFLICT DO UPDATE SET state = excluded.state', userId, JSON.stringify(state));

  router.get('/', (req, res) => res.json({ sim: load(req.user.id) }));

  router.post('/new', (req, res) => {
    const sim = fromLedger(db, req.user);
    save(req.user.id, sim);
    res.status(201).json({ sim });
  });

  router.post('/action', (req, res) => {
    const current = load(req.user.id) ?? fromLedger(db, req.user);
    const sim = act(current, parse(action, req.body)); // RangeError becomes a 400
    save(req.user.id, sim);
    res.json({ sim });
  });

  return router;
}
