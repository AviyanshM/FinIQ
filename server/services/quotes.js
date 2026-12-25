// Optional market data from Yahoo Finance's public chart endpoint. It is
// unofficial and undocumented, so every failure falls back to sample data and
// every series says which of the two it is.
import { setPrice } from './market.js';
import { BASKETS, INSTRUMENTS } from '../../shared/catalog.js';
import { basketSeries, illustrativeHistory, stats } from '../../shared/market.js';
import { addMonths, monthOf, toDay } from '../../shared/dates.js';

const STALE_AFTER = 12 * 60 * 60_000;
const DEFAULT_USDINR = 85;

async function chart(baseUrl, symbol, range, interval) {
  const url = `${baseUrl}/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'Mozilla/5.0 FinIQ' } });
  if (!response.ok) throw new Error(`${symbol}: HTTP ${response.status}`);
  const result = (await response.json()).chart?.result?.[0];
  const values = result?.indicators?.adjclose?.[0]?.adjclose ?? result?.indicators?.quote?.[0]?.close;
  const price = result?.meta?.regularMarketPrice;
  if (!values || !(price > 0)) throw new Error(`${symbol}: unexpected response`);
  const points = result.timestamp
    .map((t, i) => [toDay(new Date((t + (result.meta.gmtoffset ?? 0)) * 1000)), values[i]])
    .filter(([, v]) => v > 0);
  return { price, points };
}

/** Refreshes anything older than twelve hours. Returns how many series updated. */
export async function refreshQuotes(db, { marketData, marketUrl }) {
  if (!marketData) return 0;
  const fresh = new Set(db.all('SELECT id, fetched_at FROM history')
    .filter((r) => Date.now() - Date.parse(r.fetched_at) < STALE_AFTER).map((r) => r.id));
  let updated = 0;
  let failures = 0;
  for (const { id, feed } of [...INSTRUMENTS, { id: 'USDINR', feed: 'USDINR=X' }]) {
    if (fresh.has(id)) continue;
    try {
      const { price, points } = await chart(marketUrl, feed, '10y', '1mo');
      // One point per month, the latest winning.
      const monthly = [...new Map(points.map(([day, v]) => [monthOf(day), v]))];
      db.run(`INSERT INTO history VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET
        price = excluded.price, points = excluded.points, fetched_at = excluded.fetched_at`,
      id, price, JSON.stringify(monthly), new Date().toISOString());
      await priceHoldings(db, marketUrl, id, feed);
      updated++;
    } catch (error) {
      // Offline or blocked: stop early instead of timing out on every symbol.
      if (++failures === 3 && !updated) {
        console.warn(`Market data unavailable, using sample data (${error.message}).`);
        break;
      }
    }
  }
  return updated;
}

/** Gives tracked NSE instruments their real daily closes. */
async function priceHoldings(db, baseUrl, symbol, feed) {
  const row = db.get('SELECT id FROM instruments WHERE symbol = ? AND owner_id IS NULL', symbol);
  if (!row || !feed.endsWith('.NS')) return;
  const { price, points } = await chart(baseUrl, feed, '2y', '1d');
  db.transaction(() => {
    db.run('DELETE FROM closes WHERE instrument_id = ?', row.id);
    for (const [day, close] of points) {
      db.run('INSERT OR REPLACE INTO closes VALUES (?,?,?)', row.id, day, close);
    }
    setPrice(db, row.id, price);
    db.run("UPDATE instruments SET source = 'market' WHERE id = ?", row.id);
  });
}

const sample = illustrativeHistory();

/** Every instrument and basket with up to ten years of monthly levels. */
export function getMarket(db, today = toDay()) {
  const rows = new Map(db.all('SELECT * FROM history').map((r) => [r.id, { ...r, points: JSON.parse(r.points) }]));
  const usdInr = rows.get('USDINR')?.price ?? DEFAULT_USDINR;
  const sampleMonths = sample.NIFTY50.map((_, i) => addMonths(monthOf(today), i - sample.NIFTY50.length + 1));

  const instruments = INSTRUMENTS.map((i) => {
    const row = rows.get(i.id);
    const live = row?.points.length > 12;
    const months = live ? row.points.map((p) => p[0]) : sampleMonths;
    const levels = live ? row.points.map((p) => p[1]) : sample[i.id];
    const price = live ? row.price : i.price;
    return {
      id: i.id, name: i.name, kind: i.kind, market: i.market, group: i.group, about: i.about,
      currency: i.currency, price, priceInr: price * (i.currency === 'USD' ? usdInr : 1),
      source: live ? 'market' : 'sample', asOf: live ? row.fetched_at : null, months, levels,
    };
  });

  const byId = Object.fromEntries(instruments.map((i) => [i.id, i]));
  const baskets = BASKETS.map((b) => {
    const parts = Object.keys(b.weights).map((id) => byId[id]);
    const live = parts.every((p) => p.source === 'market');
    const series = Object.fromEntries(parts.map((p) => [p.id, live ? p.levels : sample[p.id]]));
    const levels = basketSeries(b.weights, series);
    return {
      ...b, source: live ? 'market' : 'sample', asOf: live ? parts[0].asOf : null,
      months: (live ? parts[0].months : sampleMonths).slice(-levels.length), levels,
    };
  });

  return [...instruments, ...baskets].map((x) => ({ ...x, stats: stats(x.levels) }));
}

/** The mood of the market over the last six months, to start the simulator from. */
export function currentTrend(market) {
  const nifty = market.find((m) => m.id === 'NIFTY50');
  if (nifty.source !== 'market') return 'SIDEWAYS';
  const change = nifty.levels.at(-1) / nifty.levels.at(-7) - 1;
  return change > 0.08 ? 'BULL' : change < -0.1 ? 'BEAR' : 'SIDEWAYS';
}
