// Rule-based guidance. Every suggestion states the reason, so it can be judged.
export const QUESTIONS = [
  { id: 'horizon', text: 'When will you need most of this money?', options: ['Within 3 years', 'In 3 to 7 years', 'After 7 years or more'] },
  { id: 'drop', text: 'Your investments fall 25% in a month. What do you do?', options: ['Sell to stop the loss', 'Wait it out', 'Buy more'] },
  { id: 'income', text: 'How steady is your income?', options: ['It varies a lot', 'Mostly steady', 'Very secure'] },
  { id: 'experience', text: 'How long have you been investing?', options: ['Just starting', 'A few years', 'Through at least one crash'] },
];

export const MIXES = {
  cautious: { name: 'Cautious', mix: { EQUITY: 30, DEBT: 45, GOLD: 10, CASH: 15 }, note: 'Protects money you may need soon.' },
  balanced: { name: 'Balanced', mix: { EQUITY: 55, DEBT: 25, GOLD: 10, CASH: 10 }, note: 'Growth with a cushion for bad years.' },
  bold: { name: 'Bold', mix: { EQUITY: 75, DEBT: 10, GOLD: 10, CASH: 5 }, note: 'For long horizons and a strong stomach.' },
};

export const CLASS_NAMES = { EQUITY: 'Shares', DEBT: 'Deposits and debt', GOLD: 'Gold', CASH: 'Cash', CRYPTO: 'Crypto' };

export function riskProfile(answers) {
  const values = QUESTIONS.map((q) => Number(answers?.[q.id]));
  if (values.some((v) => !(v >= 0 && v <= 2))) return null;
  // A short horizon overrides appetite for risk.
  if (values[0] === 0) return 'cautious';
  const total = values.reduce((a, b) => a + b, 0);
  return total >= 6 ? 'bold' : total >= 3 ? 'balanced' : 'cautious';
}

const assetClass = (h) => {
  if (h.type === 'CRYPTO') return 'CRYPTO';
  if (/GOLD/i.test(h.symbol)) return 'GOLD';
  if (/LIQUID/i.test(h.symbol)) return 'CASH';
  if (/GILT|DEBT|BOND/i.test(h.symbol)) return 'DEBT';
  return 'EQUITY';
};

/** Percentage of investable money in each asset class. */
export function currentMix(holdings, accounts) {
  const totals = { EQUITY: 0, DEBT: 0, GOLD: 0, CASH: 0, CRYPTO: 0 };
  for (const h of holdings) totals[assetClass(h)] += h.value;
  for (const a of accounts) {
    if (a.kind === 'CASH' || a.kind === 'BANK') totals.CASH += a.balance;
    if (a.kind === 'DEPOSIT') totals.DEBT += a.balance;
  }
  const sum = Object.values(totals).reduce((a, b) => a + b, 0);
  return sum ? Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, Math.round((v / sum) * 100)])) : null;
}

const inr = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;

/** Ordered by urgency: stop expensive leaks, build safety, then invest well. */
export function nextSteps({ income, spending, liquid, hasAccounts, debts, holdings, goals, mix, profile, budgetsSet }) {
  const steps = [];
  const add = (id, title, why, to) => steps.push({ id, title, why, to });
  const costly = debts.filter((d) => d.rate >= 12 && d.balance > 0);

  if (!hasAccounts) add('accounts', 'Add your bank balances', 'Without them your net worth and emergency cushion are unknown.', '/networth');
  if (!income) add('income', 'Record your income', 'Savings rate and the health score depend on it.', '/cashflow');
  if (income && spending > income) add('overspend', 'Spend less than you earn', `A typical month costs ${inr(spending)} against ${inr(income)} coming in.`, '/cashflow');
  if (costly.length) {
    const worst = [...costly].sort((a, b) => b.rate - a.rate)[0];
    add('debt', `Clear ${worst.name} first`, `At ${worst.rate}% a year, paying it off beats any return you can count on.`, '/calculators');
  }
  if (spending > 0 && hasAccounts && liquid < spending * 3) {
    add('cushion', 'Build three months of emergency money', `You have ${inr(liquid)}; three months is about ${inr(spending * 3)}.`, '/goals');
  }
  if (!budgetsSet) add('budgets', 'Set a budget for your top categories', 'A limit turns a record of spending into a plan.', '/cashflow');
  if (!goals.length) add('goals', 'Name one goal', 'A target and date give each month a number to hit.', '/goals');
  const invested = holdings.reduce((s, h) => s + h.value, 0);
  const top = [...holdings].sort((a, b) => b.value - a.value)[0];
  if (top && top.type === 'STOCK' && top.value / invested > 0.25) {
    add('concentration', `Reduce reliance on ${top.name}`, `One company is ${Math.round((top.value / invested) * 100)}% of your investments.`, '/portfolio');
  }
  if (mix?.CRYPTO > 10) add('crypto', 'Check your crypto exposure', `It is ${mix.CRYPTO}% of your money and can fall by more than half.`, '/portfolio');
  if (!profile) add('profile', 'Answer four questions about risk', 'They set the investment mix FinIQ compares you against.', '/plan');
  else if (mix) {
    const target = MIXES[profile].mix;
    const [cls, gap] = Object.entries(target).map(([k, v]) => [k, v - (mix[k] ?? 0)]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
    if (Math.abs(gap) > 10) {
      add('drift', `${gap > 0 ? 'Add to' : 'Trim'} ${CLASS_NAMES[cls].toLowerCase()}`,
        `You hold ${mix[cls]}% against ${target[cls]}% in a ${MIXES[profile].name.toLowerCase()} mix.`, '/explore');
    }
  }
  return steps;
}
