// The practice world. It starts as a copy of your finances and moves forward a
// month at a time. Nothing here ever touches the real ledger.
import { BY_ID, INSTRUMENTS } from './catalog.js';
import { REGIMES, monthReturns, nextRegime, rng } from './market.js';
import { addMonths } from './dates.js';

const BENCHMARK = 'NIFTYBEES';
const CARD_RATE = 0.36;
const round = (n) => Math.round(n * 100) / 100;

const HEADLINES = {
  BULL: ['Earnings beat expectations and buyers pile in', 'Indices touch fresh highs', 'Foreign money keeps flowing in'],
  SIDEWAYS: ['Markets drift as investors wait for the central bank', 'A quiet month with no clear direction', 'Sectors rotate while the index goes nowhere'],
  BEAR: ['Growth worries drag shares lower', 'Rising rates squeeze valuations', 'Selling continues for another month'],
  CRASH: ['Panic selling as a global shock hits markets', 'Circuit breakers trip in a sharp crash'],
};

/** Real listed prices are used for names; the path from here on is simulated. */
export function createSim({
  seed, month, cash, income, spending, emi = 0, debt = 0, debtRate = 0, other = 0,
  holdings = [], goals = [], prices = {}, regime = 'SIDEWAYS', assumed = [],
}) {
  const state = {
    seed, month: 0, startMonth: month, regime, assumed, other: round(other),
    cash: round(cash), debt: round(debt), debtRate, emi: round(emi),
    income: round(income), spending: round(spending), jobless: 0,
    prices: Object.fromEntries(INSTRUMENTS.map((i) => [i.id, prices[i.id] ?? i.price * (i.currency === 'USD' ? 85 : 1)])),
    holdings: {}, sips: {},
    goals: goals.map((g, i) => ({ id: g.id ?? `g${i}`, title: g.title, target: g.target, saved: g.saved, monthly: 0, done: g.saved >= g.target })),
    log: [], history: [], benchmarkUnits: 0, benchmarkCash: 0,
  };
  for (const { id, value } of holdings) {
    if (!BY_ID[id] || !(value > 0)) continue;
    const h = state.holdings[id] ?? { units: 0, cost: 0 };
    h.units += value / state.prices[id];
    h.cost += value;
    state.holdings[id] = h;
  }
  // The benchmark puts all of it into a Nifty 50 ETF and never trades.
  state.benchmarkUnits = (state.cash + holdingsValue(state)) / state.prices[BENCHMARK];
  state.history.push(snapshot(state));
  return state;
}

export const holdingsValue = (s) => Object.entries(s.holdings).reduce((sum, [id, h]) => sum + h.units * s.prices[id], 0);
const goalValue = (s) => s.goals.reduce((sum, g) => sum + g.saved, 0);
export const netWorth = (s) => s.cash + holdingsValue(s) + goalValue(s) + s.other - s.debt;
const benchmarkValue = (s) => s.benchmarkUnits * s.prices[BENCHMARK] + s.benchmarkCash + goalValue(s) + s.other - s.debt;

const snapshot = (s) => ({
  month: addMonths(s.startMonth, s.month),
  netWorth: Math.round(netWorth(s)),
  benchmark: Math.round(benchmarkValue(s)),
  invested: Math.round(holdingsValue(s)),
});

const note = (s, kind, text) => s.log.unshift({ month: addMonths(s.startMonth, s.month), kind, text });
const inr = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;

function buy(s, id, amount) {
  const h = s.holdings[id] ?? { units: 0, cost: 0 };
  h.units += amount / s.prices[id];
  h.cost += amount;
  s.holdings[id] = h;
  s.cash = round(s.cash - amount);
}

function sell(s, id, amount) {
  const h = s.holdings[id];
  const value = h.units * s.prices[id];
  const share = Math.min(1, amount / value);
  h.units *= 1 - share;
  h.cost *= 1 - share;
  s.cash = round(s.cash + value * share);
  if (share > 0.9999) delete s.holdings[id];
}

/** Sells the largest holdings, then borrows, until the bills are paid. */
function coverShortfall(s) {
  while (s.cash < 0 && Object.keys(s.holdings).length) {
    const [id] = Object.entries(s.holdings).sort((a, b) => b[1].units * s.prices[b[0]] - a[1].units * s.prices[a[0]])[0];
    const need = -s.cash;
    sell(s, id, need);
    note(s, 'warn', `Cash ran out, so ${inr(need)} of ${BY_ID[id].name} was sold to cover bills.`);
    if (s.cash > -1) s.cash = 0;
  }
  if (s.cash < -1) {
    s.debtRate = s.debt > 0 ? (s.debtRate * s.debt + CARD_RATE * -s.cash) / (s.debt - s.cash) : CARD_RATE;
    s.debt = round(s.debt - s.cash);
    note(s, 'bad', `${inr(-s.cash)} went on a credit card at ${CARD_RATE * 100}% a year.`);
    s.cash = 0;
  }
}

function lifeEvent(s, random) {
  const roll = random();
  if (roll < 0.025) {
    const cost = Math.round((0.3 + random()) * s.spending);
    s.cash -= cost; s.benchmarkCash -= cost;
    note(s, 'bad', `A medical bill of ${inr(cost)} arrived.`);
  } else if (roll < 0.045) {
    const cost = Math.round((0.15 + random() * 0.4) * s.spending);
    s.cash -= cost; s.benchmarkCash -= cost;
    note(s, 'warn', `Repairs cost ${inr(cost)}.`);
  } else if (roll < 0.052 && !s.jobless) {
    s.jobless = 2 + Math.floor(random() * 3);
    note(s, 'bad', `You lost your job. Expect ${s.jobless} months without salary.`);
  } else if (roll < 0.075) {
    const bonus = Math.round((0.4 + random()) * s.income);
    s.cash += bonus; s.benchmarkCash += bonus;
    note(s, 'good', `A bonus of ${inr(bonus)} landed.`);
  }
}

function step(s) {
  // Derived from the seed and month, so repeating a month cannot reroll it.
  const random = rng(s.seed * 7919 + s.month * 104729);
  const before = s.regime;
  s.regime = nextRegime(before, random());
  const returns = monthReturns(s.regime, random);
  for (const id in s.prices) s.prices[id] *= 1 + returns[id];
  s.month += 1;
  if (s.regime !== before || random() < 0.15) {
    const lines = HEADLINES[s.regime];
    note(s, 'news', `${lines[Math.floor(random() * lines.length)]}. ${REGIMES[s.regime].name}.`);
  }
  if (s.month % 12 === 0) {
    s.income = round(s.income * 1.07);
    s.spending = round(s.spending * 1.055);
    note(s, 'news', 'A new year: your salary rose 7% and living costs rose 5.5%.');
  }

  const salary = s.jobless ? 0 : s.income;
  if (s.jobless) s.jobless -= 1;
  s.cash += salary - s.spending;
  s.benchmarkCash += salary - s.spending;

  if (s.debt > 0) {
    const interest = (s.debt * s.debtRate) / 12;
    const payment = Math.min(s.debt + interest, Math.max(s.emi, interest + s.debt * 0.02));
    s.debt = round(s.debt + interest - payment);
    s.cash -= payment;
    s.benchmarkCash -= payment;
    if (s.debt < 1) { s.debt = 0; note(s, 'good', 'Your debt is cleared.'); }
  }

  lifeEvent(s, random);

  for (const g of s.goals) {
    if (g.done || !g.monthly) continue;
    const amount = Math.min(g.monthly, g.target - g.saved, Math.max(0, s.cash));
    s.cash -= amount;
    s.benchmarkCash -= amount;
    g.saved = round(g.saved + amount);
    if (g.saved >= g.target) { g.done = true; note(s, 'good', `Goal reached: ${g.title}.`); }
  }
  for (const [id, amount] of Object.entries(s.sips)) {
    if (s.cash >= amount) buy(s, id, amount);
    else note(s, 'warn', `Not enough cash for the ${BY_ID[id].name} instalment.`);
  }
  s.cash = round(s.cash);
  coverShortfall(s);

  // The benchmark invests whatever it has, and sells units when short.
  s.benchmarkUnits = Math.max(0, s.benchmarkUnits + s.benchmarkCash / s.prices[BENCHMARK]);
  s.benchmarkCash = 0;
  s.history.push(snapshot(s));
}

export const MAX_MONTHS = 360;

/** Applies one player action and returns the new state. Throws on anything impossible. */
export function act(state, action) {
  const s = structuredClone(state);
  const amount = Number(action.amount);
  const needAmount = () => { if (!(amount > 0)) throw new RangeError('Enter an amount above zero.'); };
  const needInstrument = () => { if (!BY_ID[action.id]) throw new RangeError('Unknown instrument.'); };

  switch (action.type) {
    case 'buy':
      needInstrument(); needAmount();
      if (amount > s.cash + 0.5) throw new RangeError(`You only have ${inr(s.cash)} in practice cash.`);
      buy(s, action.id, Math.min(amount, s.cash));
      break;
    case 'sell':
      needInstrument(); needAmount();
      if (!s.holdings[action.id]) throw new RangeError('You do not hold that.');
      sell(s, action.id, amount);
      break;
    case 'sip':
      needInstrument();
      if (amount > 0) s.sips[action.id] = Math.round(amount);
      else delete s.sips[action.id];
      break;
    case 'goal': {
      const goal = s.goals.find((g) => g.id === action.id);
      if (!goal) throw new RangeError('Unknown goal.');
      goal.monthly = amount > 0 ? Math.round(amount) : 0;
      break;
    }
    case 'repay':
      needAmount();
      if (amount > s.cash + 0.5) throw new RangeError(`You only have ${inr(s.cash)} in practice cash.`);
      { const paid = Math.min(amount, s.debt, s.cash); s.debt = round(s.debt - paid); s.cash = round(s.cash - paid); s.benchmarkCash -= paid; }
      break;
    case 'advance': {
      const months = Math.min(Number(action.months) || 1, MAX_MONTHS - s.month);
      if (months <= 0) throw new RangeError('This run has reached thirty years. Start a new one.');
      for (let i = 0; i < months; i++) step(s);
      break;
    }
    default:
      throw new RangeError('Unknown action.');
  }
  // Trades do not change net worth, so keep the latest point in step.
  s.history[s.history.length - 1] = snapshot(s);
  s.log = s.log.slice(0, 60);
  return s;
}
