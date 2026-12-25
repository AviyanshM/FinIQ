export function emi(principal, annualRate, months) {
  const r = annualRate / 1200;
  return r ? (principal * r) / (1 - (1 + r) ** -months) : principal / months;
}

export function sipValue(monthly, annualReturn, years) {
  const r = annualReturn / 1200;
  const n = years * 12;
  return r ? monthly * (((1 + r) ** n - 1) / r) * (1 + r) : monthly * n;
}

/**
 * Pays minimums on every debt and throws `extra` at one of them.
 * 'avalanche' targets the highest rate, 'snowball' the smallest balance.
 */
export function payoff(debts, extra, method = 'avalanche') {
  const open = debts.filter((d) => d.balance > 0).map((d) => ({ ...d }));
  const budget = open.reduce((s, d) => s + d.payment, 0) + extra;
  let months = 0;
  let interest = 0;
  while (open.some((d) => d.balance > 0.5)) {
    if (++months > 600) return null; // payments never cover the interest
    let left = budget;
    for (const d of open.filter((x) => x.balance > 0)) {
      const charge = (d.balance * d.rate) / 1200;
      interest += charge;
      d.balance += charge;
      const paid = Math.min(d.balance, d.payment, left);
      d.balance -= paid;
      left -= paid;
    }
    const order = open.filter((d) => d.balance > 0)
      .sort((a, b) => (method === 'avalanche' ? b.rate - a.rate : a.balance - b.balance));
    for (const d of order) {
      const paid = Math.min(d.balance, left);
      d.balance -= paid;
      left -= paid;
    }
  }
  return { months, interest: Math.round(interest) };
}
