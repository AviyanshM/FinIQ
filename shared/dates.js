// Calendar days are handled as 'YYYY-MM-DD' strings so that no timezone
// conversion can move a transaction into a different day or month.

const pad = (n) => String(n).padStart(2, '0');

export const toDay = (date = new Date()) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const monthOf = (day) => day.slice(0, 7);

export const addDays = (day, n) => {
  const [y, m, d] = day.split('-').map(Number);
  return toDay(new Date(y, m - 1, d + n));
};

export const addMonths = (month, n) => {
  const [y, m] = month.split('-').map(Number);
  return toDay(new Date(y, m - 1 + n, 1)).slice(0, 7);
};

export const daysBetween = (from, to) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** The same day of the month `n` months later, clamped to that month's length. */
export const nextMonthly = (day, dayOfMonth, n = 1) => {
  const month = addMonths(day.slice(0, 7), n);
  const [y, m] = month.split('-').map(Number);
  return `${month}-${pad(Math.min(dayOfMonth, new Date(y, m, 0).getDate()))}`;
};
