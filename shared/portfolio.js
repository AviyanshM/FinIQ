import { daysBetween } from './dates.js';

const EPSILON = 1e-9;

/** Oldest first; on the same day buys settle before sells. */
const chronological = (a, b) =>
  a.day.localeCompare(b.day) || (a.side === b.side ? 0 : a.side === 'BUY' ? -1 : 1);

/**
 * Folds a trade list into open positions using the average-cost method.
 * Trades are the only source of truth; holdings are never stored.
 *
 * @returns {Map<string, {quantity:number, cost:number, realised:number}>}
 * @throws {RangeError} if any sell exceeds the quantity held at that point.
 */
export function buildPositions(trades) {
  const positions = new Map();
  for (const t of [...trades].sort(chronological)) {
    const p = positions.get(t.instrumentId) ?? { quantity: 0, cost: 0, realised: 0 };
    if (t.side === 'BUY') {
      p.quantity += t.quantity;
      p.cost += t.quantity * t.price;
    } else {
      if (t.quantity > p.quantity + EPSILON) {
        throw new RangeError(`Cannot sell ${t.quantity} units on ${t.day}; only ${+p.quantity.toFixed(6)} held.`);
      }
      const average = p.cost / p.quantity;
      p.realised += (t.price - average) * t.quantity;
      p.quantity -= t.quantity;
      p.cost -= average * t.quantity;
      if (p.quantity < EPSILON) p.quantity = p.cost = 0;
    }
    positions.set(t.instrumentId, p);
  }
  return positions;
}

/**
 * Value and invested capital for each day in `days`.
 * `closes` maps instrumentId to an ascending array of {day, close}.
 */
export function valueSeries(trades, closes, days) {
  const ordered = [...trades].sort(chronological);
  const cursor = new Map();
  const lastClose = new Map();
  const applied = [];
  let next = 0;
  let positions = new Map();

  return days.map((day) => {
    const before = applied.length;
    while (next < ordered.length && ordered[next].day <= day) applied.push(ordered[next++]);
    if (applied.length !== before) positions = buildPositions(applied);

    let value = 0;
    let invested = 0;
    for (const [id, p] of positions) {
      const series = closes.get(id) ?? [];
      let i = cursor.get(id) ?? 0;
      while (i < series.length && series[i].day <= day) lastClose.set(id, series[i++].close);
      cursor.set(id, i);
      invested += p.cost;
      value += p.quantity * (lastClose.get(id) ?? (p.quantity ? p.cost / p.quantity : 0));
    }
    return { day, value: Math.round(value), invested: Math.round(invested) };
  });
}

/**
 * Annualised money-weighted return (XIRR) as a fraction, or null when it is
 * not meaningful (no sign change, or less than 30 days of history).
 */
export function xirr(flows) {
  if (flows.length < 2) return null;
  const sorted = [...flows].sort((a, b) => a.day.localeCompare(b.day));
  const start = sorted[0].day;
  if (daysBetween(start, sorted.at(-1).day) < 30) return null;
  if (!sorted.some((f) => f.amount < 0) || !sorted.some((f) => f.amount > 0)) return null;

  const npv = (rate) =>
    sorted.reduce((sum, f) => sum + f.amount / (1 + rate) ** (daysBetween(start, f.day) / 365), 0);

  // Bisection: slower than Newton's method but it cannot diverge.
  let lo = -0.9999;
  let hi = 100;
  if (npv(lo) * npv(hi) > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (npv(lo) * npv(mid) <= 0) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}
