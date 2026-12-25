import { buildPositions, valueSeries, xirr } from '../../shared/portfolio.js';
import { addDays, toDay } from '../../shared/dates.js';

export const userTrades = (db, userId) =>
  db.all(`SELECT id, instrument_id AS instrumentId, side, quantity, price, day
          FROM trades WHERE user_id = ? ORDER BY day DESC`, userId);

const sum = (rows, key) => rows.reduce((s, r) => s + r[key], 0);

/** Holdings, totals, allocation, value history and trade log for one user. */
export function getPortfolio(db, userId, today = toDay()) {
  const trades = userTrades(db, userId);
  const positions = buildPositions(trades);
  const ids = [...positions.keys()];
  const marks = ids.map(() => '?').join(',');

  const instruments = new Map(
    ids.length ? db.all(`SELECT * FROM instruments WHERE id IN (${marks})`, ...ids).map((i) => [i.id, i]) : [],
  );
  const closes = new Map(ids.map((id) => [id, []]));
  if (ids.length) {
    for (const c of db.all(`SELECT * FROM closes WHERE instrument_id IN (${marks}) ORDER BY day`, ...ids)) {
      closes.get(c.instrument_id).push(c);
    }
  }

  const holdings = ids
    .filter((id) => positions.get(id).quantity > 0)
    .map((id) => {
      const { quantity, cost } = positions.get(id);
      const i = instruments.get(id);
      const value = quantity * i.price;
      return {
        instrumentId: id,
        symbol: i.symbol,
        name: i.name,
        type: i.type,
        custom: i.owner_id != null,
        source: i.owner_id != null ? 'yours' : i.source,
        quantity,
        averagePrice: cost / quantity,
        price: i.price,
        dayChange: (i.price - i.prev_close) / i.prev_close,
        invested: cost,
        value,
        gain: value - cost,
        gainPercent: cost ? (value - cost) / cost : 0,
        spark: closes.get(id).slice(-30).map((c) => c.close),
      };
    })
    .sort((a, b) => b.value - a.value);

  const value = sum(holdings, 'value');
  const invested = sum(holdings, 'invested');
  const allocation = {};
  for (const h of holdings) allocation[h.type] = (allocation[h.type] ?? 0) + h.value;

  const first = trades.at(-1)?.day;
  const days = [];
  if (first) {
    const earliest = addDays(today, -364);
    for (let d = first > earliest ? first : earliest; d <= today; d = addDays(d, 1)) days.push(d);
  }

  const flows = trades.map((t) => ({ day: t.day, amount: (t.side === 'BUY' ? -1 : 1) * t.quantity * t.price }));
  if (value > 0) flows.push({ day: today, amount: value });

  return {
    holdings,
    totals: {
      value,
      invested,
      gain: value - invested,
      gainPercent: invested ? (value - invested) / invested : 0,
      dayChange: holdings.reduce((s, h) => s + h.value - h.value / (1 + h.dayChange), 0),
      realised: [...positions.values()].reduce((s, p) => s + p.realised, 0),
      xirr: xirr(flows),
    },
    allocation,
    history: valueSeries(trades, closes, days),
    trades: trades.map((t) => {
      const i = instruments.get(t.instrumentId);
      return { ...t, symbol: i.symbol, name: i.name };
    }),
  };
}
