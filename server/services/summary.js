import { getPortfolio } from './portfolio.js';
import { runRecurring } from './recurring.js';
import { currentMix, nextSteps, riskProfile } from '../../shared/advice.js';
import { ACCOUNT_KINDS } from '../../shared/constants.js';
import { healthScore } from '../../shared/planning.js';
import { addMonths, monthOf, toDay } from '../../shared/dates.js';

/** Total spend for each of the `count` months ending at `month`, oldest first. */
export function monthlySpend(db, userId, month, count = 6) {
  const months = Array.from({ length: count }, (_, i) => addMonths(month, i - count + 1));
  const rows = db.all(
    `SELECT substr(day,1,7) AS month, sum(amount) AS total FROM expenses
     WHERE user_id = ? AND day >= ? AND day < ? GROUP BY 1`,
    userId, `${months[0]}-01`, `${addMonths(month, 1)}-01`,
  );
  const byMonth = new Map(rows.map((r) => [r.month, r.total]));
  return months.map((m) => ({ month: m, total: byMonth.get(m) ?? 0 }));
}

export const userGoals = (db, userId) =>
  db.all(`SELECT id, title, category, target, saved, target_day AS targetDay
          FROM goals WHERE user_id = ? ORDER BY saved >= target, target_day IS NULL, target_day`, userId);

/** Average of recent complete months of recorded income, else the profile estimate. */
export function effectiveIncome(db, user, month) {
  const rows = db.all(
    `SELECT sum(amount) AS total FROM incomes WHERE user_id = ? AND day >= ? AND day < ?
     GROUP BY substr(day,1,7)`, user.id, `${addMonths(month, -3)}-01`, `${month}-01`);
  return rows.length ? rows.reduce((s, r) => s + r.total, 0) / rows.length : user.monthly_income;
}

export const userAccounts = (db, userId) =>
  db.all('SELECT id, name, kind, balance, rate, payment FROM accounts WHERE user_id = ? ORDER BY balance DESC', userId);

/** What is owned, what is owed, and how much of the cash is spoken for by goals. */
export function wealth(accounts, portfolioValue, goalSavings) {
  const total = (test) => accounts.filter(test).reduce((s, a) => s + a.balance, 0);
  const liquid = total((a) => ACCOUNT_KINDS[a.kind].liquid);
  const assets = total((a) => !ACCOUNT_KINDS[a.kind].debt) + portfolioValue;
  const debts = total((a) => ACCOUNT_KINDS[a.kind].debt);
  return {
    netWorth: assets - debts,
    assets,
    debts,
    liquid,
    investments: portfolioValue,
    earmarked: goalSavings,
    uncovered: Math.max(0, goalSavings - liquid),
  };
}

/** Everything the overview screen, the advisor and the planner need, in one object. */
export function getSummary(db, user, today = toDay()) {
  runRecurring(db, user.id, today);
  const portfolio = getPortfolio(db, user.id, today);
  const month = monthOf(today);
  const trend = monthlySpend(db, user.id, month, 6);
  const complete = trend.slice(0, -1).filter((m) => m.total > 0).slice(-3);
  const spentThisMonth = trend.at(-1).total;
  // Prefer complete months so that the 1st of a month does not look thrifty.
  const avgSpend = complete.length
    ? complete.reduce((s, m) => s + m.total, 0) / complete.length
    : spentThisMonth || null;
  const income = effectiveIncome(db, user, month);

  const goals = userGoals(db, user.id);
  const goalSavings = goals.reduce((s, g) => s + g.saved, 0);
  const accounts = userAccounts(db, user.id);
  const money = wealth(accounts, portfolio.totals.value, goalSavings);
  const debts = accounts.filter((a) => ACCOUNT_KINDS[a.kind].debt);
  // Without balances, the emergency goal is the only evidence of a cushion.
  const liquid = accounts.length
    ? money.liquid
    : goals.filter((g) => g.category === 'EMERGENCY_FUND').reduce((s, g) => s + g.saved, 0);
  const budgetsSet = db.get('SELECT count(*) AS n FROM budgets WHERE user_id = ?', user.id).n > 0;

  const profile = riskProfile(JSON.parse(user.risk_answers ?? 'null'));
  const mix = currentMix(portfolio.holdings, accounts);

  return {
    today,
    portfolio,
    accounts,
    wealth: money,
    netWorth: money.netWorth,
    spending: { month, spent: spentThisMonth, average: avgSpend, income, trend },
    goals,
    health: healthScore({
      income,
      avgSpend,
      liquidValue: liquid,
      holdings: portfolio.holdings,
      goals: goals.filter((g) => g.saved < g.target),
      debts: accounts.length ? debts : null,
    }),
    plan: {
      profile,
      mix,
      steps: nextSteps({
        income, spending: avgSpend ?? 0, liquid, hasAccounts: accounts.length > 0, debts,
        holdings: portfolio.holdings, goals, mix, profile, budgetsSet,
      }),
    },
    setup: {
      income: income > 0,
      accounts: accounts.length > 0,
      holdings: portfolio.holdings.length > 0,
      goals: goals.length > 0,
    },
    alerts: db.all(
      `SELECT id, kind, message, created_at AS createdAt FROM alerts
       WHERE user_id = ? AND is_read = 0 ORDER BY created_at DESC LIMIT 4`, user.id),
  };
}
