import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/db.js';
import { ensureCatalog } from '../server/services/market.js';
import { refreshQuotes } from '../server/services/quotes.js';
import { addDays, toDay } from '../shared/dates.js';

const db = openDatabase(':memory:');
const config = {
  jwtSecret: 'test-secret-that-is-long-enough-for-hmac', allowRegistration: true, demoMode: false,
  trustProxy: 0, anthropic: {}, webDir: '/nonexistent',
};
let server;
let base;
let alice;
let bob;

before(async () => {
  ensureCatalog(db);
  server = createApp({ db, config }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
  alice = await signUp('alice@example.com');
  bob = await signUp('bob@example.com');
});
after(() => server.close());

async function call(method, path, { token, body, cookie } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(body && { 'content-type': 'application/json' }),
      ...(token && { authorization: `Bearer ${token}` }),
      ...(cookie && { cookie }),
    },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  const json = response.headers.get('content-type')?.includes('json');
  return {
    status: response.status,
    body: json ? JSON.parse(text) : text,
    cookie: response.headers.get('set-cookie')?.split(';')[0],
  };
}

async function signUp(email) {
  const res = await call('POST', '/auth/register', {
    body: { name: 'Test', email, password: 'correct-horse-battery', monthlyIncome: '' },
  });
  assert.equal(res.status, 201);
  return { token: res.body.token, id: res.body.user.id, cookie: res.cookie };
}

test('protected routes need a valid token', async () => {
  assert.equal((await call('GET', '/summary')).status, 401);
  assert.equal((await call('GET', '/summary', { token: `${alice.token}x` })).status, 401);
});

test('refresh tokens rotate and cannot be replayed', async () => {
  const first = await call('POST', '/auth/refresh', { cookie: alice.cookie });
  assert.ok(first.body.token);
  const replay = await call('POST', '/auth/refresh', { cookie: alice.cookie });
  assert.equal(replay.body.token, null);
});

test('blank optional dates are accepted (expense and goal)', async () => {
  const token = alice.token;
  const expense = await call('POST', '/cashflow', { token, body: { amount: '500', category: 'FOOD', description: 'Lunch', day: '' } });
  assert.equal(expense.status, 201);
  const goal = await call('POST', '/goals', { token, body: { title: 'Car', category: 'CAR', target: '1000', saved: '', targetDay: '' } });
  assert.equal(goal.status, 201);
});

test('each goal gets its own milestone alerts', async () => {
  const token = alice.token;
  for (const title of ['One', 'Two']) {
    await call('POST', '/goals', { token, body: { title, category: 'OTHER', target: 100, saved: 100 } });
  }
  const { body } = await call('GET', '/alerts', { token });
  assert.equal(body.alerts.filter((a) => a.kind === 'GOAL').length, 2);
});

test('trades: buy, oversell, sell, and dependent delete', async () => {
  const token = alice.token;
  const trade = (body) => call('POST', '/portfolio/trades', { token, body: { symbol: 'tcs', price: 100, day: toDay(), ...body } });
  assert.equal((await trade({ side: 'BUY', quantity: 10 })).status, 201);
  assert.equal((await trade({ side: 'SELL', quantity: 11 })).status, 400);
  assert.equal((await trade({ side: 'SELL', quantity: 4 })).status, 201);
  const { body } = await call('GET', '/portfolio', { token });
  assert.equal(body.holdings[0].quantity, 6);
  const purchase = body.trades.find((t) => t.side === 'BUY');
  assert.equal((await call('DELETE', `/portfolio/trades/${purchase.id}`, { token })).status, 400);
});

test('custom symbols are private to their owner', async () => {
  const body = { symbol: 'MYFUND', name: 'Mine', type: 'MUTUAL_FUND', side: 'BUY', quantity: 1, price: 999, day: toDay() };
  assert.equal((await call('POST', '/portfolio/trades', { token: alice.token, body })).status, 201);
  const seen = await call('GET', '/portfolio/instruments', { token: bob.token });
  assert.ok(!seen.body.some((i) => i.symbol === 'MYFUND'));
});

test('one user cannot touch another user’s records', async () => {
  const { body } = await call('GET', '/cashflow', { token: alice.token });
  const id = body.expenses[0].id;
  assert.equal((await call('DELETE', `/cashflow/${id}`, { token: bob.token })).status, 404);
  assert.equal((await call('PUT', `/cashflow/${id}`, { token: bob.token, body: { amount: 1 } })).status, 404);
  const goals = await call('GET', '/goals', { token: alice.token });
  assert.equal((await call('POST', `/goals/${goals.body[0].id}/funds`, { token: bob.token, body: { amount: 1 } })).status, 404);
});

test('partial expense update keeps other fields', async () => {
  const token = alice.token;
  const before_ = (await call('GET', '/cashflow', { token })).body.expenses[0];
  await call('PUT', `/cashflow/${before_.id}`, { token, body: { amount: 750 } });
  const after_ = (await call('GET', '/cashflow', { token })).body.expenses[0];
  assert.deepEqual(after_, { ...before_, amount: 750 });
});

test('budget breach raises one alert', async () => {
  const token = alice.token;
  await call('PUT', '/cashflow/budgets/FOOD', { token, body: { amount: 10 } });
  await call('PUT', '/cashflow/budgets/FOOD', { token, body: { amount: 11 } });
  const { body } = await call('GET', '/alerts', { token });
  assert.equal(body.alerts.filter((a) => a.kind === 'BUDGET').length, 1);
});

test('advisor streams a local answer and accepts long histories', async () => {
  const messages = Array.from({ length: 21 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'How are my goals?' }));
  const res = await call('POST', '/advisor', { token: alice.token, body: { messages } });
  assert.equal(res.status, 200);
  assert.match(res.body, /data: \[DONE\]/);
});

test('admin routes are gated, and suspension locks an account out', async () => {
  assert.equal((await call('GET', '/admin/stats', { token: bob.token })).status, 403);
  db.run("UPDATE users SET role = 'ADMIN' WHERE id = ?", alice.id);
  assert.equal((await call('GET', '/admin/stats', { token: alice.token })).status, 200);
  assert.equal((await call('PATCH', `/admin/users/${alice.id}`, { token: alice.token, body: { role: 'USER' } })).status, 400);
  await call('PATCH', `/admin/users/${bob.id}`, { token: alice.token, body: { status: 'SUSPENDED' } });
  assert.equal((await call('GET', '/summary', { token: bob.token })).status, 403);
  assert.equal((await call('POST', '/auth/refresh', { cookie: bob.cookie })).body.token, null);
  assert.equal((await call('DELETE', `/admin/users/${bob.id}`, { token: alice.token })).status, 204);
});

test('the advisor relays a streamed API reply split across chunks', async () => {
  const fake = createServer((_req, res) => {
    const event = `data: ${JSON.stringify({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hello there' } })}\n\n`;
    res.write(event.slice(0, 25));
    setTimeout(() => res.end(event.slice(25)), 20);
  }).listen(0);
  await new Promise((r) => fake.once('listening', r));
  config.anthropic = { apiKey: 'k', model: 'm', baseUrl: `http://127.0.0.1:${fake.address().port}` };
  const res = await call('POST', '/advisor', { token: alice.token, body: { messages: [{ role: 'user', content: 'hi' }] } });
  assert.match(res.body, /Hello there/);
  config.anthropic = {};
  fake.close();
});

test('net worth counts balances and debts, and goal money only once', async () => {
  const { token } = await signUp('nia@example.com');
  await call('POST', '/wealth/accounts', { token, body: { name: 'Savings', kind: 'BANK', balance: 1000 } });
  await call('POST', '/wealth/accounts', { token, body: { name: 'Card', kind: 'CREDIT_CARD', balance: 300, rate: 36, payment: '' } });
  await call('POST', '/goals', { token, body: { title: 'Trip', category: 'VACATION', target: 2000, saved: 600 } });
  const { body } = await call('GET', '/summary', { token });
  assert.equal(body.netWorth, 700);
  assert.equal(body.wealth.earmarked, 600);
  assert.equal(body.plan.steps[0].id, 'income');
  assert.ok(body.plan.steps.some((s) => s.id === 'debt'));
});

test('recorded income replaces the estimate and schedules run once', async () => {
  const { token } = await signUp('ravi@example.com');
  const start = addDays(toDay(), -70);
  const schedule = (body) => call('POST', '/cashflow/recurring', { token, body: { label: 'x', amount: 5000, start, ...body } });
  assert.equal((await schedule({ kind: 'INCOME' })).status, 201);
  assert.equal((await schedule({ kind: 'INVEST', symbol: 'NIFTYBEES' })).status, 201);
  assert.equal((await schedule({ kind: 'EXPENSE' })).status, 400);
  await call('GET', '/summary', { token });
  const { body } = await call('GET', '/portfolio', { token });
  assert.equal(body.trades.length, 3);
  const summary = (await call('GET', '/summary', { token })).body;
  assert.equal(summary.spending.income, 5000);
  assert.equal(summary.portfolio.trades.length, 3);
});

test('a trade import is all or nothing', async () => {
  const { token } = await signUp('imp@example.com');
  const head = 'symbol,trade_date,trade_type,quantity,price\n';
  const bad = await call('POST', '/portfolio/import', { token, body: { csv: `${head}TCS,2026-01-01,buy,1,100\nTCS,2026-01-02,sell,5,100` } });
  assert.equal(bad.status, 400);
  assert.equal((await call('GET', '/portfolio', { token })).body.trades.length, 0);
  const good = await call('POST', '/portfolio/import', { token, body: { csv: `${head}NEWCO,2026-01-02,sell,1,120\nNEWCO,2026-01-01,buy,2,100` } });
  assert.equal(good.body.imported, 2);
});

test('the simulator never touches the real ledger', async () => {
  const { token } = await signUp('sim@example.com');
  const made = await call('POST', '/sim/new', { token });
  assert.equal(made.status, 201);
  const cash = made.body.sim.cash;
  await call('POST', '/sim/action', { token, body: { type: 'buy', id: 'NIFTY50', amount: 1000 } });
  const later = await call('POST', '/sim/action', { token, body: { type: 'advance', months: 12 } });
  assert.equal(later.body.sim.month, 12);
  assert.equal((await call('POST', '/sim/action', { token, body: { type: 'buy', id: 'NOPE', amount: 1 } })).status, 400);
  assert.ok(cash > 0);
  const real = (await call('GET', '/portfolio', { token })).body;
  assert.equal(real.trades.length, 0);
});

test('market data is labelled as sample until a feed answers, then as market', async () => {
  const { token } = await signUp('mkt@example.com');
  const before_ = (await call('GET', '/market', { token })).body;
  assert.ok(before_.every((m) => m.source === 'sample'));
  const timestamps = Array.from({ length: 30 }, (_, i) => Date.UTC(2024, i, 1) / 1000);
  const fake = createServer((_req, res) => res.end(JSON.stringify({ chart: { result: [{
    meta: { regularMarketPrice: 200 }, timestamp: timestamps,
    indicators: { quote: [{ close: timestamps.map((_, i) => 100 + i) }] },
  }] } }))).listen(0);
  await new Promise((r) => fake.once('listening', r));
  const updated = await refreshQuotes(db, { marketData: true, marketUrl: `http://127.0.0.1:${fake.address().port}` });
  fake.close();
  assert.ok(updated > 20);
  const after_ = (await call('GET', '/market', { token })).body;
  assert.ok(after_.every((m) => m.source === 'market'));
  const held = (await call('GET', '/portfolio/instruments', { token })).body.find((i) => i.symbol === 'TCS');
  assert.equal(held.price, 200);
});

test('risk answers are validated and stored', async () => {
  const { token } = await signUp('risk@example.com');
  assert.equal((await call('PUT', '/plan', { token, body: { horizon: 5 } })).status, 400);
  await call('PUT', '/plan', { token, body: { horizon: 2, drop: 1, income: 1, experience: 1 } });
  assert.equal((await call('GET', '/plan', { token })).body.profile, 'balanced');
});

test('deleting an account with custom instruments removes everything', async () => {
  const res = await call('POST', '/account/delete', { token: alice.token, body: { password: 'correct-horse-battery' } });
  assert.equal(res.status, 400); // alice is now the only administrator
  db.run("UPDATE users SET role = 'USER' WHERE id = ?", alice.id);
  const ok = await call('POST', '/account/delete', { token: alice.token, body: { password: 'correct-horse-battery' } });
  assert.equal(ok.status, 204);
  assert.equal(db.get('SELECT count(*) AS n FROM trades WHERE user_id = ?', alice.id).n, 0);
  assert.equal(db.get('SELECT count(*) AS n FROM instruments WHERE owner_id = ?', alice.id).n, 0);
});

test('Puter stays out of the security policy and API unless switched on', async () => {
  const { token } = await signUp('puter@example.com');
  const policy = async () => (await fetch(`${base}/health`)).headers.get('content-security-policy');
  assert.doesNotMatch(await policy(), /puter/);
  assert.equal((await call('GET', '/advisor/context', { token })).status, 404);

  const on = createApp({ db, config: { ...config, puterAi: true, puterModel: 'm' } }).listen(0);
  await new Promise((r) => on.once('listening', r));
  const url = `http://127.0.0.1:${on.address().port}/api`;
  const headers = { authorization: `Bearer ${token}` };
  const res = await fetch(`${url}/advisor/context`, { headers });
  assert.match(res.headers.get('content-security-policy'), /script-src 'self' https:\/\/js\.puter\.com/);
  assert.match((await res.json()).system, /<ledger>/);
  assert.deepEqual((await (await fetch(`${url}/auth/config`)).json()).puter, { model: 'm' });
  on.close();
});
