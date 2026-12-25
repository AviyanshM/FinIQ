import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPositions, valueSeries, xirr } from '../shared/portfolio.js';
import { forecast, goalPlan, healthScore } from '../shared/planning.js';
import { parseCsv, toCsv } from '../shared/csv.js';
import { addDays, addMonths } from '../shared/dates.js';

const buy = (day, quantity, price) => ({ instrumentId: 'a', side: 'BUY', day, quantity, price });
const sell = (day, quantity, price) => ({ ...buy(day, quantity, price), side: 'SELL' });

test('average cost and realised gain', () => {
  const p = buildPositions([buy('2026-01-01', 10, 100), buy('2026-02-01', 10, 200), sell('2026-03-01', 5, 300)]).get('a');
  assert.deepEqual(p, { quantity: 15, cost: 2250, realised: 750 });
});

test('selling more than held is rejected, including before the purchase date', () => {
  assert.throws(() => buildPositions([buy('2026-01-01', 1, 10), sell('2026-01-02', 2, 10)]), RangeError);
  assert.throws(() => buildPositions([buy('2026-02-01', 5, 10), sell('2026-01-01', 1, 10)]), RangeError);
});

test('value series carries the last close forward', () => {
  const closes = new Map([['a', [{ day: '2026-01-01', close: 100 }, { day: '2026-01-03', close: 120 }]]]);
  const series = valueSeries([buy('2026-01-02', 2, 90)], closes, ['2026-01-01', '2026-01-02', '2026-01-04']);
  assert.deepEqual(series.map((s) => s.value), [0, 200, 240]);
  assert.equal(series[2].invested, 180);
});

test('xirr of 10% over one year', () => {
  const rate = xirr([{ day: '2025-01-01', amount: -100 }, { day: '2026-01-01', amount: 110 }]);
  assert.ok(Math.abs(rate - 0.1) < 1e-6);
  assert.equal(xirr([{ day: '2026-01-01', amount: -100 }, { day: '2026-01-05', amount: 110 }]), null);
});

test('health score ignores pillars that have no data', () => {
  const empty = healthScore({ income: null, avgSpend: null, liquidValue: 0, holdings: [], goals: [], debts: null });
  assert.equal(empty.score, null);
  const some = healthScore({ income: 100, avgSpend: 60, liquidValue: 540, holdings: [], goals: [], debts: [] });
  assert.deepEqual(some.pillars, { savings: 100, cushion: 100, spread: null, progress: null, debt: 100 });
  assert.equal(some.score, 100);
});

test('health score is hard to max out and costly debt lowers it', () => {
  const holdings = [{ type: 'STOCK', value: 50 }, { type: 'ETF', value: 50 }];
  const base = { income: 100, avgSpend: 70, liquidValue: 420, holdings, goals: [], debts: [] };
  const score = healthScore(base);
  assert.ok(score.pillars.spread < 40, 'two holdings are not diversified');
  assert.ok(score.pillars.cushion < 70, 'six months is not yet full marks');
  const owing = healthScore({ ...base, debts: [{ rate: 36, balance: 200, payment: 20 }] });
  assert.ok(owing.pillars.debt <= 10);
  assert.ok(owing.score < score.score);
});

test('goal plan', () => {
  const plan = goalPlan({ target: 1200, saved: 0, targetDay: '2027-01-01' }, '2026-01-01');
  assert.ok(plan.monthly >= 100 && plan.monthly <= 101);
  assert.equal(goalPlan({ target: 10, saved: 0, targetDay: '2025-01-01' }, '2026-01-01').overdue, true);
});

test('forecast is deterministic, ordered and exact without volatility', () => {
  const input = { start: 1000, monthly: 100, years: 5, annualReturn: 0.1, volatility: 0.15, target: 1 };
  const a = forecast(input);
  assert.deepEqual(a, forecast(input));
  const last = a.rows.at(-1);
  assert.ok(last.p10 < last.p50 && last.p50 < last.p90);
  assert.equal(a.odds, 1);
  const flat = forecast({ start: 0, monthly: 100, years: 1, annualReturn: 0, volatility: 0 }).rows.at(-1);
  assert.ok(Math.abs(flat.p50 - 1200) < 1e-6);
});

test('csv round trip and formula neutralisation', () => {
  const rows = [['a', 'b,c', 'say "hi"'], ['=1+1', '', 'x']];
  assert.deepEqual(parseCsv(toCsv(rows)), [rows[0], ["'=1+1", '', 'x']]);
});

test('date helpers cross month and year boundaries', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addMonths('2026-01', -1), '2025-12');
});
