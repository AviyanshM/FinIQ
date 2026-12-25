# FinIQ

A private, self-hosted app for tracking money, planning ahead, comparing markets and practising with play money.

![Overview](docs/overview-light.png)
![Money simulator](docs/simulator-light.png)
![Compare markets, dark theme](docs/explore-dark.png)

## Run it

Needs **Node.js 22.13 or newer**.

```bash
npm install
npm run demo      # sample data + one-click sign-in, at http://localhost:4000
```

Sample accounts are `demo@finiq.app` and `admin@finiq.app`, password `finiq-demo-2026`.
These are public, so never seed a server other people can reach.

For a clean ledger:

```bash
npm run build
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a long passphrase' npm start
```

| Command | What it does |
|---|---|
| `npm run dev` | Rebuilds the web app and restarts the server on change (refresh the browser) |
| `npm test` | Unit and API tests |
| `npm run build` | Production web build into `web/dist` |
| `npm run seed` | Adds the sample accounts |

Settings are listed in [`.env.example`](.env.example).

## What it does

**Your money**
- **Overview**: setup guide, net worth, value history, health score (five pillars) and the three most urgent next steps.
- **Net worth**: bank, cash, deposits, property, cards and loans, plus investments from your trades. Goal money is counted once.
- **Cashflow**: budgets, income records, monthly repeating expenses, income and investments, CSV import and export.
- **Portfolio**: average-cost positions, XIRR, custom symbols, broker trade-file import.
- **Goals**: deposits, withdrawals and the monthly amount needed to hit each date.

**Plan ahead**
- **Next steps**: rule-based suggestions with reasons, a four-question risk profile and a comparison with a target mix.
- **Forecast**, **calculators** (EMI, debt payoff, SIP, fees, inflation, independence) and an **advisor** (built-in, or Claude with an API key).

**Explore and practise**
- **Compare markets**: Indian and US indexes, ETFs, companies and three model baskets.
- **Simulator**: a copy of your finances moved forward month by month through market regimes and life events.
- **Learn**: ten short guides and a glossary.

Plus alerts, admin, light and dark themes, hide-amounts mode, a `Ctrl/⌘ K` command menu and a phone layout.

## Market data

With `MARKET_DATA=yahoo` (the default) the server fetches ten years of monthly prices from Yahoo Finance's chart endpoint, and daily closes for tracked NSE instruments. That endpoint is **unofficial and undocumented**: it can change or block you at any time, and this project grants no licence to redistribute exchange data. Use it for personal use, and get a licensed provider (see [NSE's data policy](https://www.nseindia.com/market-data/nse-data-policy)) before running a public or commercial service. The adapter is `server/services/quotes.js`.

When the feed is off or unreachable, FinIQ shows **sample** series built from assumed long-run returns and labels them. Set `MARKET_DATA=off` to always use samples. Simulated future prices are invented in either case.

## Claude without an API key (Puter)

Set `PUTER_AI=true` in `.env` and restart. The Advisor then offers to connect to [Puter](https://docs.puter.com/), which calls Claude from the browser under each user's own Puter account, so you need no key. Puter's own allowances and terms apply.

Weigh the trade-off before using it with real data: the ledger summary goes to Puter and the model provider, and Puter's script runs inside the app's page, where it can read what is on screen. It is off by default, the security policy only admits Puter when it is on, and each user must agree first. If Puter fails, the built-in advisor answers.

## Upgrading from 3.x

The database migrates on first start. **Net worth changes meaning**: it is now balances plus investments less debts, and goal savings are no longer added on top. Add your balances under Net worth. Back up `data/` first.

## How it is built

One Node process serves both the API and the web app. Runtime dependencies are Express and Zod; storage is Node's built-in SQLite; the web app is React bundled with esbuild. Charts and icons are hand-written SVG.

```
shared/    finance logic used by server and browser (positions, XIRR, forecast, simulator, advice, catalogue)
server/    app.js, routes/, services/, lib/ (auth, HTTP), db.js (schema and migrations)
web/src/   pages/, components/, lib/ (API client, state, money), styles/
test/      logic.test.js, engines.test.js, api.test.js
```

Design decisions worth knowing:

- **Trades are the only source of truth.** Holdings, gains and history are derived from them, so they cannot drift apart.
- **Days are `YYYY-MM-DD` strings**, so timezones cannot move a record between months.
- **Amounts are stored in INR.** Other currencies convert at fixed, indicative rates in `shared/constants.js`.
- **Sessions:** 15-minute access token held in memory, plus a rotating, revocable refresh token in an `httpOnly`, `SameSite=Strict` cookie. Passwords use scrypt.

## Deploy

```bash
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a long passphrase' docker compose up -d --build
```

Put it behind HTTPS and set `TRUST_PROXY=1`. To back up, stop the app and copy the data volume.

## Limits

- Account balances are updated by hand; recording an expense does not move them.
- Instrument names and starting prices are in `shared/catalog.js`; check symbols after mergers or renames. Expense ratios and dividends are not modelled.
- The simulator's returns, volatility and events are assumptions for practice, not forecasts.
- Rate limiting is in memory and SQLite is a single file, so run one instance.
- No email, password reset or bank linking.
- Suggestions and the advisor give general information, not regulated financial advice.
