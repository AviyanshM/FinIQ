import { newId } from '../db.js';
import { INSTRUMENTS } from '../../shared/catalog.js';
import { rng } from '../../shared/market.js';
import { addDays, toDay } from '../../shared/dates.js';

/** Shared instruments available to every user: [symbol, name, type, price, coinGeckoId] */
export const CATALOG = [
  // Listed on the NSE: names and starting prices come from the shared catalogue.
  ...INSTRUMENTS.filter((i) => i.market === 'IN' && i.kind !== 'INDEX')
    .map((i) => [i.id, i.name, i.kind, i.price]),
  ['WIPRO', 'Wipro', 'STOCK', 260],
  ['BTC', 'Bitcoin', 'CRYPTO', 7_900_000, 'bitcoin'],
  ['ETH', 'Ethereum', 'CRYPTO', 280_000, 'ethereum'],
  ['SOL', 'Solana', 'CRYPTO', 16_000, 'solana'],
  ['SBIBLUECHIP', 'SBI Bluechip Fund', 'MUTUAL_FUND', 88],
  ['HDFCFLEXI', 'HDFC Flexi Cap Fund', 'MUTUAL_FUND', 1850],
  ['PPFAS', 'Parag Parikh Flexi Cap Fund', 'MUTUAL_FUND', 79],
];

const VOLATILITY = { STOCK: 0.014, CRYPTO: 0.032, ETF: 0.008, MUTUAL_FUND: 0.007 };
const HISTORY_DAYS = 400;

const gaussian = (random = Math.random) =>
  Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
const SAMPLE_SEED = Number(process.env.SAMPLE_SEED) || 5;
const hash = (text) => [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
const round = (n) => Math.round(n * 100) / 100;

/**
 * Adds any missing catalogue instruments with a simulated price history that
 * ends at the listed price. Safe to call on every boot.
 */
export function ensureCatalog(db, today = toDay()) {
  db.transaction(() => {
    for (const [symbol, name, type, price] of CATALOG) {
      if (db.get('SELECT 1 FROM instruments WHERE symbol = ? AND owner_id IS NULL', symbol)) continue;
      const closes = [price];
      // Seeded, so sample data looks the same on every fresh install.
      const random = rng(hash(symbol) + SAMPLE_SEED);
      for (let i = 1; i < HISTORY_DAYS; i++) {
        closes.unshift(round(closes[0] / Math.exp(0.0004 + VOLATILITY[type] * gaussian(random))));
      }
      const id = newId();
      db.run(`INSERT INTO instruments (id, symbol, name, type, price, prev_close, updated_at) VALUES (?,?,?,?,?,?,?)`, id, symbol, name, type, price, closes.at(-2), new Date().toISOString());
      closes.forEach((close, i) =>
        db.run('INSERT INTO closes VALUES (?,?,?)', id, addDays(today, i - HISTORY_DAYS + 1), close));
    }
  });
}

/** Records a new price, keeping `prev_close` pinned to the last earlier day. */
export function setPrice(db, instrumentId, price, today = toDay()) {
  const previous = db.get(
    'SELECT close FROM closes WHERE instrument_id = ? AND day < ? ORDER BY day DESC LIMIT 1',
    instrumentId, today,
  );
  db.run('UPDATE instruments SET price = ?, prev_close = ?, updated_at = ? WHERE id = ?',
    price, previous?.close ?? price, new Date().toISOString(), instrumentId);
  db.run('INSERT INTO closes VALUES (?,?,?) ON CONFLICT DO UPDATE SET close = excluded.close',
    instrumentId, today, price);
}

async function fetchCrypto() {
  const ids = CATALOG.map((c) => c[4]).filter(Boolean);
  const response = await fetch(
    `https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(',')}&vs_currencies=inr`,
    { signal: AbortSignal.timeout(8000) },
  );
  if (!response.ok) throw new Error(`CoinGecko responded ${response.status}`);
  const data = await response.json();
  return new Map(CATALOG.filter((c) => c[4] && data[c[4]]?.inr).map((c) => [c[0], data[c[4]].inr]));
}

/**
 * Advances every shared instrument. Crypto uses CoinGecko when reachable;
 * everything else (and crypto when offline) follows a small random walk.
 * Private instruments are priced only by their owner.
 */
export async function tickMarket(db, { liveCrypto = true } = {}) {
  const live = liveCrypto ? await fetchCrypto().catch(() => new Map()) : new Map();
  db.transaction(() => {
    for (const i of db.all("SELECT id, symbol, type, price FROM instruments WHERE owner_id IS NULL AND source != 'market'")) {
      // Scaled down so that a day of ticks stays close to daily volatility.
      const step = Math.exp((VOLATILITY[i.type] / 12) * gaussian());
      setPrice(db, i.id, live.get(i.symbol) ?? Math.max(0.01, round(i.price * step)));
      if (live.has(i.symbol)) db.run("UPDATE instruments SET source = 'live' WHERE id = ?", i.id);
    }
  });
}
