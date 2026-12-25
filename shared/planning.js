import { daysBetween } from './dates.js';

const clamp = (n, min = 0, max = 100) => Math.min(max, Math.max(min, n));

/** Effective number of equal-sized parts (1 / Herfindahl index). */
const effectiveCount = (values) => {
  const total = values.reduce((a, b) => a + b, 0);
  return total > 0 ? 1 / values.reduce((s, v) => s + (v / total) ** 2, 0) : 0;
};

/**
 * Five equally weighted pillars, each 0-100. A pillar with no data is null and
 * is left out of the average instead of being given a made-up neutral value.
 */
export function healthScore({ income, avgSpend, liquidValue, holdings, goals, debts }) {
  const savings = income > 0 && avgSpend != null
    ? clamp(((income - avgSpend) / income / 0.4) * 100) // 40% saved scores 100
    : null;

  const cushion = avgSpend > 0 && liquidValue != null
    ? clamp((liquidValue / avgSpend / 9) * 100) // nine months of spending scores 100
    : null;

  // Ten evenly sized holdings across four asset types scores 100.
  let spread = null;
  if (holdings.length) {
    const types = {};
    for (const h of holdings) types[h.type] = (types[h.type] ?? 0) + h.value;
    spread = clamp(((effectiveCount(holdings.map((h) => h.value)) - 1) / 9) * 60
      + ((effectiveCount(Object.values(types)) - 1) / 3) * 40);
  }

  const progress = goals.length
    ? goals.reduce((s, g) => s + clamp((g.saved / g.target) * 100), 0) / goals.length
    : null;

  // Repayments above 40% of income score 0, and costly debt costs extra.
  let debt = null;
  if (debts && income > 0) {
    const payments = debts.reduce((s, d) => s + d.payment, 0);
    const costly = debts.filter((d) => d.rate >= 12).reduce((s, d) => s + d.balance, 0);
    debt = clamp(100 - (payments / income / 0.4) * 100 - (costly / income) * 40);
  }

  const pillars = { savings, cushion, spread, progress, debt };
  const known = Object.values(pillars).filter((v) => v != null);
  return {
    score: known.length ? Math.round(known.reduce((s, v) => s + v, 0) / known.length) : null,
    pillars: Object.fromEntries(
      Object.entries(pillars).map(([k, v]) => [k, v == null ? null : Math.round(v)]),
    ),
  };
}

/** What a goal needs each month to land on its target date. */
export function goalPlan(goal, today) {
  const remaining = Math.max(0, goal.target - goal.saved);
  const progress = clamp((goal.saved / goal.target) * 100);
  if (!remaining) return { remaining, progress, monthly: 0, daysLeft: null, overdue: false };
  if (!goal.targetDay) return { remaining, progress, monthly: null, daysLeft: null, overdue: false };
  const daysLeft = daysBetween(today, goal.targetDay);
  const months = Math.max(1, daysLeft / 30.44);
  return {
    remaining,
    progress,
    monthly: daysLeft > 0 ? Math.ceil(remaining / months) : null,
    daysLeft,
    overdue: daysLeft < 0,
  };
}

// Small seeded PRNG so a forecast does not jitter between renders.
function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const gaussian = (random) =>
  Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

/**
 * Monte Carlo projection with monthly contributions.
 * `annualReturn` and `volatility` are fractions (0.11 = 11%).
 * Returns one row per year with the 10th, 50th and 90th percentile outcomes.
 */
export function forecast({ start, monthly, years, annualReturn, volatility, stepUp = 0, target = 0 }, paths = 600) {
  const random = mulberry32(20260);
  const drift = (Math.log(1 + annualReturn) - volatility ** 2 / 2) / 12;
  const sigma = volatility / Math.sqrt(12);
  const balances = new Float64Array(paths).fill(start);
  const percentile = (sorted, p) => sorted[Math.round((sorted.length - 1) * p)];

  let contributed = start;
  let contribution = monthly;
  const rows = [{ year: 0, p10: start, p50: start, p90: start, contributed }];
  for (let year = 1; year <= years; year++) {
    for (let m = 0; m < 12; m++) {
      for (let i = 0; i < paths; i++) {
        balances[i] = balances[i] * Math.exp(drift + sigma * gaussian(random)) + contribution;
      }
      contributed += contribution;
    }
    contribution *= 1 + stepUp;
    const sorted = Float64Array.from(balances).sort();
    rows.push({
      year,
      p10: percentile(sorted, 0.1),
      p50: percentile(sorted, 0.5),
      p90: percentile(sorted, 0.9),
      contributed,
    });
  }
  const odds = target > 0 ? balances.filter((b) => b >= target).length / paths : null;
  return { rows, odds };
}
