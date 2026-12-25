import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';

// Append new entries to migrate an existing database; never edit old ones.
const MIGRATIONS = [`
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'USER' CHECK (role IN ('USER','ADMIN')),
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED')),
    currency TEXT NOT NULL DEFAULT 'INR',
    monthly_income REAL,
    move_threshold REAL NOT NULL DEFAULT 3,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
    last_login_at TEXT
  );
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  -- owner_id NULL: shared market instrument. Otherwise private to that user.
  CREATE TABLE instruments (
    id TEXT PRIMARY KEY,
    owner_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    symbol TEXT NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    price REAL NOT NULL,
    prev_close REAL NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX instruments_symbol ON instruments (symbol, ifnull(owner_id, ''));
  CREATE TABLE closes (
    instrument_id TEXT NOT NULL REFERENCES instruments(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    close REAL NOT NULL,
    PRIMARY KEY (instrument_id, day)
  );
  CREATE TABLE trades (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    instrument_id TEXT NOT NULL REFERENCES instruments(id),
    side TEXT NOT NULL CHECK (side IN ('BUY','SELL')),
    quantity REAL NOT NULL CHECK (quantity > 0),
    price REAL NOT NULL CHECK (price > 0),
    day TEXT NOT NULL
  );
  CREATE INDEX trades_user ON trades (user_id, day);
  CREATE TABLE expenses (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount REAL NOT NULL CHECK (amount > 0),
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    day TEXT NOT NULL
  );
  CREATE INDEX expenses_user ON expenses (user_id, day);
  CREATE TABLE budgets (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category TEXT NOT NULL,
    amount REAL NOT NULL CHECK (amount > 0),
    PRIMARY KEY (user_id, category)
  );
  CREATE TABLE goals (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    target REAL NOT NULL CHECK (target > 0),
    saved REAL NOT NULL DEFAULT 0 CHECK (saved >= 0),
    target_day TEXT
  );
  CREATE TABLE watches (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    instrument_id TEXT NOT NULL REFERENCES instruments(id) ON DELETE CASCADE,
    direction TEXT NOT NULL CHECK (direction IN ('ABOVE','BELOW')),
    target REAL NOT NULL CHECK (target > 0),
    triggered_at TEXT
  );
  CREATE TABLE alerts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    message TEXT NOT NULL,
    dedupe_key TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
    UNIQUE (user_id, dedupe_key)
  );
`, `
  -- Balances the user keeps up to date by hand. Card and loan balances are amounts owed.
  CREATE TABLE accounts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    balance REAL NOT NULL CHECK (balance >= 0),
    rate REAL NOT NULL DEFAULT 0,
    payment REAL NOT NULL DEFAULT 0
  );
  CREATE TABLE incomes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount REAL NOT NULL CHECK (amount > 0),
    source TEXT NOT NULL,
    day TEXT NOT NULL
  );
  CREATE INDEX incomes_user ON incomes (user_id, day);
  CREATE TABLE recurring (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('EXPENSE','INCOME','INVEST')),
    label TEXT NOT NULL,
    amount REAL NOT NULL CHECK (amount > 0),
    category TEXT,
    instrument_id TEXT REFERENCES instruments(id) ON DELETE CASCADE,
    day_of_month INTEGER NOT NULL,
    next_day TEXT NOT NULL
  );
  CREATE INDEX recurring_due ON recurring (user_id, next_day);
  CREATE TABLE sims (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    state TEXT NOT NULL
  );
  -- Month-end history fetched from the public market feed.
  CREATE TABLE history (
    id TEXT PRIMARY KEY,
    price REAL NOT NULL,
    points TEXT NOT NULL,
    fetched_at TEXT NOT NULL
  );
  ALTER TABLE instruments ADD COLUMN source TEXT NOT NULL DEFAULT 'simulated';
  ALTER TABLE users ADD COLUMN risk_answers TEXT;
`];

export const newId = () => randomUUID();

/** Thin wrapper over node:sqlite with prepared-statement caching. */
export function openDatabase(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const sqlite = new DatabaseSync(file);
  sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000;');

  const { user_version: version } = sqlite.prepare('PRAGMA user_version').get();
  MIGRATIONS.slice(version).forEach((sql, i) => {
    sqlite.exec(`BEGIN; ${sql}; PRAGMA user_version = ${version + i + 1}; COMMIT;`);
  });

  const cache = new Map();
  const prepare = (sql) => cache.get(sql) ?? cache.set(sql, sqlite.prepare(sql)).get(sql);

  return {
    all: (sql, ...params) => prepare(sql).all(...params),
    get: (sql, ...params) => prepare(sql).get(...params),
    run: (sql, ...params) => prepare(sql).run(...params),
    transaction(work) {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const result = work();
        sqlite.exec('COMMIT');
        return result;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => sqlite.close(),
  };
}
