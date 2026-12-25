import { useMemo } from 'react';
import { CURRENCIES } from '../../../shared/constants.js';
import { useApp } from './context.jsx';

export function useMoney() {
  const { user } = useApp();
  const code = user?.currency ?? 'INR';
  return useMemo(() => {
    const { perUnit, locale } = CURRENCIES[code];
    const full = new Intl.NumberFormat(locale, { style: 'currency', currency: code, maximumFractionDigits: 0 });
    const precise = new Intl.NumberFormat(locale, { style: 'currency', currency: code, maximumFractionDigits: 2 });
    const short = new Intl.NumberFormat(locale, { style: 'currency', currency: code, notation: 'compact', maximumFractionDigits: 1 });
    // Indian users read lakh and crore, which Intl's compact form abbreviates poorly.
    const lakh = (n) => {
      const a = Math.abs(n);
      const sign = n < 0 ? '-' : '';
      if (a >= 1e7) return `${sign}₹${(a / 1e7).toFixed(2)} Cr`;
      if (a >= 1e5) return `${sign}₹${(a / 1e5).toFixed(2)} L`;
      return full.format(n);
    };
    return {
      code,
      symbol: full.formatToParts(0).find((p) => p.type === 'currency').value,
      format: (inr, style) => {
        const n = inr / perUnit;
        if (style === 'compact') return code === 'INR' ? lakh(n) : short.format(n);
        if (style === 'precise') return precise.format(n);
        return full.format(n);
      },
      toInr: (amount) => Number(amount) * perUnit,
      fromInr: (inr) => +(inr / perUnit).toFixed(2),
    };
  }, [code]);
}

export function Money({ value, style, signed }) {
  const money = useMoney();
  return <span className="money">{signed && value > 0 ? '+' : ''}{money.format(value, style)}</span>;
}

export const percent = (fraction, digits = 1) =>
  `${fraction > 0 ? '+' : ''}${(fraction * 100).toFixed(digits)}%`;

export const tone = (n) => (n > 0 ? 'good' : n < 0 ? 'bad' : 'muted');

const date = (options) => {
  const f = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...options });
  return (value) => f.format(new Date(value.length === 10 ? `${value}T00:00:00Z` : value));
};
export const shortDay = date({ day: 'numeric', month: 'short' });
export const fullDay = date({ day: 'numeric', month: 'short', year: 'numeric' });
export const monthName = (month, long = false) =>
  date(long ? { month: 'long', year: 'numeric' } : { month: 'short' })(`${month}-01`);
