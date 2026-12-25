// A small factor model: one equity market factor that moves through regimes,
// plus noise specific to each instrument. Seeded, so results are repeatable.
import { INSTRUMENTS } from './catalog.js';

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const normal = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/** Monthly drift and volatility of the market factor, and where each regime leads. */
export const REGIMES = {
  BULL: { name: 'Bull market', drift: 0.019, vol: 0.033, next: { BULL: 0.9, SIDEWAYS: 0.08, BEAR: 0.015, CRASH: 0.005 } },
  SIDEWAYS: { name: 'Sideways market', drift: 0.004, vol: 0.038, next: { BULL: 0.14, SIDEWAYS: 0.79, BEAR: 0.06, CRASH: 0.01 } },
  BEAR: { name: 'Bear market', drift: -0.022, vol: 0.055, next: { BULL: 0.05, SIDEWAYS: 0.2, BEAR: 0.73, CRASH: 0.02 } },
  CRASH: { name: 'Crash', drift: -0.14, vol: 0.07, next: { BULL: 0.2, SIDEWAYS: 0.3, BEAR: 0.5, CRASH: 0 } },
};

export function nextRegime(current, roll) {
  let total = 0;
  for (const [key, p] of Object.entries(REGIMES[current].next)) {
    total += p;
    if (roll <= total) return key;
  }
  return current;
}

/** Long-run mean of the factor, removed so each instrument's `model` sets its level. */
const AVERAGE_DRIFT = (() => {
  let share = { BULL: 0.25, SIDEWAYS: 0.25, BEAR: 0.25, CRASH: 0.25 };
  for (let i = 0; i < 500; i++) {
    share = Object.fromEntries(Object.keys(REGIMES).map((to) =>
      [to, Object.entries(share).reduce((sum, [from, p]) => sum + p * (REGIMES[from].next[to] ?? 0), 0)]));
  }
  return Object.entries(share).reduce((sum, [k, p]) => sum + p * REGIMES[k].drift, 0);
})();

/** One month of returns for every instrument under `regime`. */
export function monthReturns(regime, random, models = Object.fromEntries(INSTRUMENTS.map((i) => [i.id, i.model]))) {
  const factor = REGIMES[regime].drift + REGIMES[regime].vol * normal(random);
  return Object.fromEntries(Object.entries(models).map(([id, [annual, vol, beta]]) => {
    const monthlyVol = vol / Math.sqrt(12);
    const own = Math.sqrt(Math.max(monthlyVol ** 2 - (beta * 0.046) ** 2, (monthlyVol * 0.3) ** 2));
    const r = annual / 12 + beta * (factor - AVERAGE_DRIFT) + own * normal(random);
    return [id, Math.max(-0.45, r)];
  }));
}

/**
 * Month-end levels for charts when no live history exists. The path is invented,
 * then tilted so each instrument ends at its assumed long-run annual return.
 */
export function illustrativeHistory(months = 120, seed = 1998) {
  const random = rng(seed);
  let regime = 'SIDEWAYS';
  const series = Object.fromEntries(INSTRUMENTS.map((i) => [i.id, [100]]));
  for (let m = 0; m < months; m++) {
    regime = nextRegime(regime, random());
    const returns = monthReturns(regime, random);
    for (const id in series) series[id].push(series[id][m] * (1 + returns[id]));
  }
  for (const { id, model } of INSTRUMENTS) {
    const tilt = (100 * (1 + model[0]) ** (months / 12)) / series[id][months];
    series[id] = series[id].map((v, m) => v * tilt ** (m / months));
  }
  return series;
}

/** Levels of a basket rebalanced to its weights every month. */
export function basketSeries(weights, series) {
  const length = Math.min(...Object.keys(weights).map((id) => series[id].length));
  const tail = Object.fromEntries(Object.keys(weights).map((id) => [id, series[id].slice(-length)]));
  const out = [100];
  for (let m = 1; m < length; m++) {
    const r = Object.entries(weights).reduce((s, [id, w]) => s + w * (tail[id][m] / tail[id][m - 1] - 1), 0);
    out.push(out[m - 1] * (1 + r));
  }
  return out;
}

/** Summary statistics for monthly levels. */
export function stats(levels) {
  const returns = levels.slice(1).map((v, i) => v / levels[i] - 1);
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((a, r) => a + (r - mean) ** 2, 0) / Math.max(1, returns.length - 1);
  let peak = levels[0];
  let drawdown = 0;
  for (const v of levels) {
    peak = Math.max(peak, v);
    drawdown = Math.min(drawdown, v / peak - 1);
  }
  return {
    years: returns.length / 12,
    annualReturn: (levels.at(-1) / levels[0]) ** (12 / returns.length) - 1,
    volatility: Math.sqrt(variance * 12),
    worstFall: drawdown,
  };
}
