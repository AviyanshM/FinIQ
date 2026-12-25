/**
 * Real, publicly traded instruments. `feed` is the Yahoo Finance symbol.
 * `model` holds long-run assumptions [annual return, volatility, sensitivity to
 * the equity market] used only when live history is unavailable and inside the
 * simulator. They are assumptions, not the instrument's actual record.
 */
const item = (id, name, kind, market, group, feed, price, model, about) =>
  ({ id, name, kind, market, group, feed, price, model, about, currency: market === 'US' ? 'USD' : 'INR' });

export const INSTRUMENTS = [
  item('NIFTY50', 'Nifty 50', 'INDEX', 'IN', 'Large companies', '^NSEI', 24500, [0.115, 0.16, 1], 'The 50 largest and most traded companies on the NSE.'),
  item('SENSEX', 'BSE Sensex', 'INDEX', 'IN', 'Large companies', '^BSESN', 80000, [0.113, 0.16, 1], 'Thirty large, established companies listed on the BSE.'),
  item('NIFTYBANK', 'Nifty Bank', 'INDEX', 'IN', 'Sector', '^NSEBANK', 52000, [0.12, 0.21, 1.2], 'The most liquid Indian banking shares.'),
  item('SP500', 'S&P 500', 'INDEX', 'US', 'US market', '^GSPC', 5800, [0.11, 0.155, 0.55], 'About 500 large US companies.'),
  item('DOW', 'Dow Jones Industrial Average', 'INDEX', 'US', 'US market', '^DJI', 43000, [0.095, 0.145, 0.5], 'Thirty prominent US companies, weighted by share price.'),
  item('NASDAQ', 'Nasdaq Composite', 'INDEX', 'US', 'US market', '^IXIC', 19000, [0.135, 0.21, 0.65], 'All shares on Nasdaq, heavy in technology.'),

  item('NIFTYBEES', 'Nippon India ETF Nifty 50 BeES', 'ETF', 'IN', 'Large companies', 'NIFTYBEES.NS', 270, [0.114, 0.16, 1], 'Tracks the Nifty 50.'),
  item('JUNIORBEES', 'Nippon India ETF Nifty Next 50 Junior BeES', 'ETF', 'IN', 'Mid to large', 'JUNIORBEES.NS', 720, [0.13, 0.2, 1.1], 'The 50 companies next in line after the Nifty 50.'),
  item('BANKBEES', 'Nippon India ETF Nifty Bank BeES', 'ETF', 'IN', 'Sector', 'BANKBEES.NS', 530, [0.118, 0.21, 1.2], 'Tracks the Nifty Bank index.'),
  item('ITBEES', 'Nippon India ETF Nifty IT', 'ETF', 'IN', 'Sector', 'ITBEES.NS', 42, [0.125, 0.22, 0.8], 'Indian information technology shares.'),
  item('GOLDBEES', 'Nippon India ETF Gold BeES', 'ETF', 'IN', 'Gold', 'GOLDBEES.NS', 65, [0.09, 0.14, -0.05], 'Follows the domestic price of gold.'),
  item('LIQUIDBEES', 'Nippon India ETF Nifty 1D Rate Liquid BeES', 'ETF', 'IN', 'Cash-like', 'LIQUIDBEES.NS', 1000, [0.062, 0.006, 0], 'Overnight money-market lending. Very low risk.'),
  item('MON100', 'Motilal Oswal Nasdaq 100 ETF', 'ETF', 'IN', 'US market', 'MON100.NS', 170, [0.14, 0.22, 0.65], 'US technology leaders, bought in rupees.'),
  item('SPY', 'SPDR S&P 500 ETF Trust', 'ETF', 'US', 'US market', 'SPY', 580, [0.11, 0.155, 0.55], 'Tracks the S&P 500.'),
  item('QQQ', 'Invesco QQQ Trust', 'ETF', 'US', 'US market', 'QQQ', 510, [0.14, 0.22, 0.65], 'Tracks the Nasdaq 100.'),
  item('DIA', 'SPDR Dow Jones Industrial Average ETF', 'ETF', 'US', 'US market', 'DIA', 430, [0.095, 0.145, 0.5], 'Tracks the Dow.'),

  item('RELIANCE', 'Reliance Industries', 'STOCK', 'IN', 'Company', 'RELIANCE.NS', 1400, [0.13, 0.27, 1.05], 'Energy, retail and telecom.'),
  item('TCS', 'Tata Consultancy Services', 'STOCK', 'IN', 'Company', 'TCS.NS', 3200, [0.12, 0.23, 0.75], 'IT services.'),
  item('HDFCBANK', 'HDFC Bank', 'STOCK', 'IN', 'Company', 'HDFCBANK.NS', 960, [0.12, 0.22, 1.05], 'Private sector bank.'),
  item('ICICIBANK', 'ICICI Bank', 'STOCK', 'IN', 'Company', 'ICICIBANK.NS', 1350, [0.13, 0.25, 1.15], 'Private sector bank.'),
  item('INFY', 'Infosys', 'STOCK', 'IN', 'Company', 'INFY.NS', 1600, [0.12, 0.26, 0.8], 'IT services and consulting.'),
  item('ITC', 'ITC', 'STOCK', 'IN', 'Company', 'ITC.NS', 410, [0.1, 0.22, 0.7], 'Consumer goods, hotels and paper.'),
  item('AAPL', 'Apple', 'STOCK', 'US', 'Company', 'AAPL', 240, [0.15, 0.28, 0.7], 'Devices and services.'),
  item('MSFT', 'Microsoft', 'STOCK', 'US', 'Company', 'MSFT', 430, [0.15, 0.26, 0.65], 'Software and cloud.'),
];

export const BY_ID = Object.fromEntries(INSTRUMENTS.map((i) => [i.id, i]));

/** Model portfolios built from the instruments above, rebalanced monthly. */
export const BASKETS = [
  { id: 'B_STEADY', name: 'Steady', about: 'Mostly cash-like, with some large companies and gold.', weights: { NIFTYBEES: 0.3, GOLDBEES: 0.1, LIQUIDBEES: 0.6 } },
  { id: 'B_ALLWEATHER', name: 'All weather', about: 'Spread so that no single market decides the outcome.', weights: { NIFTYBEES: 0.35, MON100: 0.2, GOLDBEES: 0.2, LIQUIDBEES: 0.25 } },
  { id: 'B_GROWTH', name: 'Growth tilt', about: 'More mid-size and technology exposure, with larger swings.', weights: { NIFTYBEES: 0.4, JUNIORBEES: 0.35, MON100: 0.25 } },
].map((b) => ({ ...b, kind: 'BASKET', market: 'IN', group: 'Basket', currency: 'INR' }));

export const KIND_NAMES = { INDEX: 'Index', ETF: 'ETF', STOCK: 'Company', BASKET: 'Basket' };
