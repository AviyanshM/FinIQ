import { createApp } from './app.js';
import { config } from './config.js';
import { newId, openDatabase } from './db.js';
import { hashPassword, verifyPassword } from './lib/auth.js';
import { checkPrices, checkSpending } from './services/alerts.js';
import { ensureCatalog, tickMarket } from './services/market.js';
import { refreshQuotes } from './services/quotes.js';
import { runRecurring } from './services/recurring.js';

const db = openDatabase(config.dbFile);
ensureCatalog(db);
await bootstrapAdmin();

const server = createApp({ db, config }).listen(config.port, () => {
  console.log(`FinIQ is running at http://localhost:${config.port}`);
  if (!config.anthropic.apiKey) console.log('No ANTHROPIC_API_KEY: the advisor uses built-in answers.');
});

async function refreshMarket() {
  try {
    await tickMarket(db, config);
    checkPrices(db);
    for (const { id } of db.all('SELECT id FROM users')) {
      runRecurring(db, id);
      checkSpending(db, id);
    }
  } catch (error) {
    console.warn('Market refresh failed:', error.message);
  }
}
const refreshHistory = () =>
  refreshQuotes(db, config).catch((error) => console.warn('Market history failed:', error.message));
const timers = [setInterval(refreshMarket, 2 * 60_000), setInterval(refreshHistory, 30 * 60_000)];
refreshMarket();
refreshHistory();

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    timers.forEach(clearInterval);
    server.close(() => {
      db.close();
      process.exit(0);
    });
    server.closeAllConnections();
  });
}

/** Creates or promotes the administrator named in ADMIN_EMAIL. */
async function bootstrapAdmin() {
  const { adminEmail: email, adminPassword: password } = config;
  if (!email) return;
  const existing = db.get('SELECT password_hash FROM users WHERE email = ?', email);
  if (existing) {
    // Require the password so that registering this address first gains nothing.
    if (password && (await verifyPassword(password, existing.password_hash))) {
      db.run("UPDATE users SET role = 'ADMIN' WHERE email = ?", email);
    } else {
      console.warn(`${email} already exists; set ADMIN_PASSWORD to its password to promote it.`);
    }
  } else if (password?.length >= 10) {
    db.run("INSERT INTO users (id, email, name, password_hash, role) VALUES (?,?,'Administrator',?,'ADMIN')",
      newId(), email, await hashPassword(password));
    console.log(`Created administrator ${email}`);
  } else {
    console.warn('ADMIN_EMAIL needs ADMIN_PASSWORD (10+ characters) to create the account.');
  }
}
