// Loads demo accounts for local exploration. Never runs automatically.
import { config } from './config.js';
import { newId, openDatabase } from './db.js';
import { hashPassword } from './lib/auth.js';
import { checkGoal, checkPrices, checkSpending, raise } from './services/alerts.js';
import { ensureCatalog } from './services/market.js';
import { addDays, addMonths, monthOf, toDay } from '../shared/dates.js';

if (config.production && !process.argv.includes('--force')) {
  console.error('Refusing to add demo accounts in production. Pass --force if you really mean it.');
  process.exit(1);
}

export const DEMO_PASSWORD = 'finiq-demo-2026';
const db = openDatabase(config.dbFile);
ensureCatalog(db);
const today = toDay();

let state = 7;
const random = (min, max) => min + ((state = (state * 48271) % 2147483647) / 2147483647) * (max - min);

async function createUser(email, name, role, income) {
  if (db.get('SELECT 1 FROM users WHERE email = ?', email)) return null;
  const id = newId();
  db.run('INSERT INTO users (id, email, name, password_hash, role, monthly_income, last_login_at) VALUES (?,?,?,?,?,?,?)',
    id, email, name, await hashPassword(DEMO_PASSWORD), role, income, new Date().toISOString());
  return id;
}

function addTrades(userId, plan) {
  for (const [symbol, quantity, daysAgo, side = 'BUY'] of plan) {
    const { id } = db.get('SELECT id FROM instruments WHERE symbol = ? AND owner_id IS NULL', symbol);
    const day = addDays(today, -daysAgo);
    const { close } = db.get('SELECT close FROM closes WHERE instrument_id = ? AND day = ?', id, day);
    db.run('INSERT INTO trades VALUES (?,?,?,?,?,?,?)', newId(), userId, id, side, quantity, close, day);
  }
}

function addExpenses(userId, scale) {
  const usual = [
    ['HOUSING', 'Rent', 38000, 2], ['FOOD', 'Groceries', 9200, 4], ['FOOD', 'Dinner out', 3400, 13],
    ['TRANSPORT', 'Fuel and cabs', 5200, 9], ['UTILITIES', 'Electricity and broadband', 3600, 6],
    ['SHOPPING', 'Clothing', 5400, 17], ['ENTERTAINMENT', 'Streaming and cinema', 2100, 11],
    ['HEALTHCARE', 'Pharmacy', 1300, 20], ['OTHER', 'Household help', 4000, 1],
  ];
  const lastDay = Number(today.slice(8));
  for (let back = 11; back >= 0; back--) {
    const month = addMonths(monthOf(today), -back);
    for (const [category, description, amount, date] of usual) {
      if (back === 0 && date > lastDay) continue;
      const value = category === 'HOUSING' ? amount : amount * random(0.75, 1.3);
      db.run('INSERT INTO expenses VALUES (?,?,?,?,?,?)', newId(), userId, Math.round(value * scale), category,
        description, `${month}-${String(date).padStart(2, '0')}`);
    }
  }
}

function addGoals(userId, goals) {
  for (const [title, category, target, saved, inDays] of goals) {
    const row = { id: newId(), user_id: userId, title, target, saved };
    db.run('INSERT INTO goals VALUES (?,?,?,?,?,?,?)', row.id, userId, title, category, target, saved, addDays(today, inDays));
    checkGoal(db, row);
  }
}

const demo = await createUser('demo@finiq.app', 'Arjun Sharma', 'USER', 165000);
if (demo) {
  addTrades(demo, [
    ['RELIANCE', 60, 340], ['TCS', 35, 310], ['HDFCBANK', 90, 290], ['NIFTYBEES', 900, 270],
    ['PPFAS', 2600, 250], ['BTC', 0.035, 210], ['GOLDBEES', 1400, 190], ['INFY', 70, 160],
    ['SBIBLUECHIP', 1500, 130], ['ETH', 0.6, 100], ['INFY', 20, 45, 'SELL'], ['NIFTYBEES', 250, 20],
  ]);
  addExpenses(demo, 1);
  for (let back = 6; back >= 0; back--) {
    db.run('INSERT INTO incomes VALUES (?,?,?,?,?)', newId(), demo, 165000, 'Salary', `${addMonths(monthOf(today), -back)}-01`);
  }
  for (const [name, kind, balance, rate, payment] of [
    ['HDFC savings', 'BANK', 485000, 0, 0], ['Fixed deposit', 'DEPOSIT', 900000, 0, 0],
    ['Credit card', 'CREDIT_CARD', 42000, 36, 10000], ['Car loan', 'LOAN', 390000, 9.5, 12500],
  ]) {
    db.run('INSERT INTO accounts VALUES (?,?,?,?,?,?,?)', newId(), demo, name, kind, balance, rate, payment);
  }
  const next = `${addMonths(monthOf(today), 1)}-01`;
  const bees = db.get("SELECT id FROM instruments WHERE symbol = 'NIFTYBEES' AND owner_id IS NULL").id;
  db.run('INSERT INTO recurring VALUES (?,?,?,?,?,?,?,?,?)', newId(), demo, 'INCOME', 'Salary', 165000, null, null, 1, next);
  db.run('INSERT INTO recurring VALUES (?,?,?,?,?,?,?,?,?)', newId(), demo, 'INVEST', 'Index SIP', 15000, null, bees, 1, next);
  db.run('UPDATE users SET risk_answers = ? WHERE id = ?', JSON.stringify({ horizon: 2, drop: 1, income: 1, experience: 1 }), demo);
  addGoals(demo, [
    ['Emergency fund', 'EMERGENCY_FUND', 500000, 385000, 210],
    ['Japan in spring', 'VACATION', 320000, 140000, 120],
    ['Home down payment', 'HOUSE', 2500000, 610000, 1100],
    ['New laptop', 'OTHER', 180000, 180000, 30],
  ]);
  for (const [category, amount] of [['FOOD', 14000], ['TRANSPORT', 6000], ['SHOPPING', 5000], ['ENTERTAINMENT', 3000], ['UTILITIES', 4500]]) {
    db.run('INSERT INTO budgets VALUES (?,?,?)', demo, category, amount);
  }
  checkSpending(db, demo);
  const btc = db.get("SELECT id, price FROM instruments WHERE symbol = 'BTC' AND owner_id IS NULL");
  db.run("INSERT INTO watches (id, user_id, instrument_id, direction, target) VALUES (?,?,?,'ABOVE',?)",
    newId(), demo, btc.id, Math.round(btc.price * 1.1));
  raise(db, demo, 'SYSTEM', 'welcome', 'Welcome to FinIQ. This account holds sample data.');
}

const admin = await createUser('admin@finiq.app', 'Priya Mehta', 'ADMIN', 220000);
if (admin) addTrades(admin, [['TCS', 20, 200], ['NIFTYBEES', 400, 120]]);

for (const [name, income] of [['Rohan Gupta', 95000], ['Sneha Patel', 180000], ['Ananya Iyer', 130000], ['Divya Nair', 260000]]) {
  const id = await createUser(`${name.toLowerCase().replace(' ', '.')}@example.com`, name, 'USER', income);
  if (id) addExpenses(id, income / 165000);
}

checkPrices(db);
db.close();
console.log(`Demo data ready.
  demo@finiq.app   ${DEMO_PASSWORD}
  admin@finiq.app  ${DEMO_PASSWORD}
These passwords are public. Do not seed a server other people can reach.`);
