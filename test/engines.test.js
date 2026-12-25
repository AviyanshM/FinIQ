import { test } from 'node:test';
import assert from 'node:assert/strict';
import { basketSeries, illustrativeHistory, stats } from '../shared/market.js';
import { BASKETS, INSTRUMENTS } from '../shared/catalog.js';
import { act, createSim, netWorth } from '../shared/sim.js';
import { currentMix, riskProfile } from '../shared/advice.js';
import { emi, payoff, sipValue } from '../shared/calculators.js';
import { parseTrades } from '../shared/trade-import.js';
import { nextMonthly } from '../shared/dates.js';

const start = () => createSim({
  seed: 5, month: '2026-12', cash: 200_000, income: 100_000, spending: 60_000,
  goals: [{ id: 'g', title: 'Trip', target: 50_000, saved: 0 }],
});

test('sample history ends at each instrument\'s assumed return', () => {
  const history = illustrativeHistory();
  for (const i of INSTRUMENTS) {
    assert.ok(Math.abs(stats(history[i.id]).annualReturn - i.model[0]) < 1e-9, i.id);
  }
  for (const b of BASKETS) {
    assert.ok(Math.abs(Object.values(b.weights).reduce((a, v) => a + v, 0) - 1) < 1e-9, b.id);
    assert.ok(basketSeries(b.weights, history).every((v) => v > 0));
  }
});

test('buying in the practice world moves money without creating any', () => {
  const sim = start();
  const next = act(sim, { type: 'buy', id: 'NIFTYBEES', amount: 50_000 });
  assert.equal(next.cash, 150_000);
  assert.ok(Math.abs(netWorth(next) - netWorth(sim)) < 1);
  assert.equal(sim.cash, 200_000, 'the input state is not mutated');
  assert.throws(() => act(sim, { type: 'buy', id: 'NIFTYBEES', amount: 1e9 }), RangeError);
  assert.throws(() => act(sim, { type: 'sell', id: 'TCS', amount: 1 }), RangeError);
});

test('the same choices always lead to the same future', () => {
  const run = () => act(act(start(), { type: 'goal', id: 'g', amount: 10_000 }), { type: 'advance', months: 24 });
  assert.deepEqual(run(), run());
  const sim = run();
  assert.equal(sim.history.length, 25);
  assert.equal(sim.goals[0].done, true);
  assert.ok(sim.cash >= 0);
});

test('running out of cash sells holdings, then borrows', () => {
  let sim = createSim({ seed: 1, month: '2026-12', cash: 10_000, income: 10_000, spending: 30_000 });
  sim = act(sim, { type: 'buy', id: 'LIQUIDBEES', amount: 10_000 });
  sim = act(sim, { type: 'advance', months: 6 });
  assert.deepEqual(sim.holdings, {});
  assert.ok(sim.debt > 0);
  assert.equal(sim.cash, 0);
});

test('risk answers map to a mix, and a short horizon stays cautious', () => {
  assert.equal(riskProfile({ horizon: 0, drop: 2, income: 2, experience: 2 }), 'cautious');
  assert.equal(riskProfile({ horizon: 2, drop: 2, income: 1, experience: 1 }), 'bold');
  assert.equal(riskProfile(null), null);
  const mix = currentMix([{ type: 'ETF', symbol: 'GOLDBEES', value: 25 }], [{ kind: 'BANK', balance: 75 }]);
  assert.equal(mix.GOLD, 25);
  assert.equal(mix.CASH, 75);
});

test('loan, SIP and debt payoff arithmetic', () => {
  assert.equal(Math.round(emi(1_000_000, 9, 240)), 8997);
  assert.equal(Math.round(emi(1200, 0, 12)), 100);
  assert.equal(sipValue(100, 0, 1), 1200);
  const debts = [{ balance: 1000, rate: 10, payment: 50 }, { balance: 3000, rate: 36, payment: 100 }];
  const avalanche = payoff(debts, 200, 'avalanche');
  const snowball = payoff(debts, 200, 'snowball');
  assert.ok(avalanche.interest < snowball.interest);
  assert.equal(payoff([{ balance: 1000, rate: 60, payment: 1 }], 0), null);
});

test('broker trade files are read, and bad rows are named', () => {
  const rows = parseTrades('tradingsymbol,trade_date,trade_type,quantity,price\nINFY-EQ,05-01-2026,buy,10,"1,500.50"');
  assert.deepEqual(rows[0], { symbol: 'INFY', side: 'BUY', quantity: 10, price: 1500.5, day: '2026-01-05' });
  assert.throws(() => parseTrades('symbol,date,side,quantity,price\nTCS,2026-01-01,HOLD,1,1'), /Row 2/);
  assert.throws(() => parseTrades('a,b\n1,2'), /missing/);
});

test('monthly dates clamp to the end of short months and recover', () => {
  assert.equal(nextMonthly('2026-01-31', 31), '2026-02-28');
  assert.equal(nextMonthly('2026-02-28', 31), '2026-03-31');
});
