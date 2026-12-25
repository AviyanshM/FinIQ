import { parseCsv } from './csv.js';

const ALIASES = {
  symbol: ['symbol', 'tradingsymbol', 'scrip', 'ticker'],
  side: ['side', 'trade_type', 'trade type', 'type', 'buy/sell', 'action'],
  quantity: ['quantity', 'qty'],
  price: ['price', 'price_inr', 'trade price', 'rate'],
  day: ['date', 'trade_date', 'trade date', 'order_execution_time'],
};

const isoDay = (value = '') => {
  const v = value.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  const m = v.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/); // day first, as Indian brokers export
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : v;
};

/** Reads a broker trade book or FinIQ's own export. Throws with the row at fault. */
export function parseTrades(text) {
  const [header, ...rows] = parseCsv(text);
  const columns = header?.map((h) => h.trim().toLowerCase()) ?? [];
  const at = Object.fromEntries(Object.entries(ALIASES).map(([k, names]) => [k, columns.findIndex((c) => names.includes(c))]));
  const missing = Object.keys(at).filter((k) => at[k] < 0);
  if (missing.length) throw new Error(`The CSV is missing these columns: ${missing.join(', ')}.`);

  return rows.map((r, i) => {
    const side = r[at.side]?.trim().toUpperCase();
    const trade = {
      symbol: r[at.symbol]?.trim().toUpperCase().replace(/\.(NS|BO)$|-EQ$/, ''),
      side: side?.startsWith('B') ? 'BUY' : side?.startsWith('S') ? 'SELL' : null,
      quantity: Number(r[at.quantity]?.replace(/,/g, '')),
      price: Number(r[at.price]?.replace(/[₹,]/g, '')),
      day: isoDay(r[at.day]),
    };
    if (!trade.symbol || !trade.side || !(trade.quantity > 0) || !(trade.price > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(trade.day)) {
      throw new Error(`Row ${i + 2} is incomplete or not understood.`);
    }
    return trade;
  });
}
