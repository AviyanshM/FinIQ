import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

try {
  process.loadEnvFile(join(ROOT, '.env'));
} catch {
  // .env is optional; every setting has a safe default.
}

const env = process.env;
const flag = (value) => value === 'true' || value === '1';

const dataDir = resolve(ROOT, env.DATA_DIR || 'data');

/**
 * Uses JWT_SECRET when provided, otherwise generates one on first run and keeps
 * it next to the database. There is deliberately no hard-coded fallback.
 */
function jwtSecret() {
  if (env.JWT_SECRET) {
    if (env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters.');
    return env.JWT_SECRET;
  }
  const file = join(dataDir, 'jwt.secret');
  if (!existsSync(file)) {
    mkdirSync(dataDir, { recursive: true });
    writeFileSync(file, randomBytes(48).toString('hex'), { mode: 0o600 });
  }
  return readFileSync(file, 'utf8').trim();
}

export const config = {
  port: Number(env.PORT) || 4000,
  production: env.NODE_ENV === 'production',
  dbFile: env.DB_FILE || join(dataDir, 'finiq.db'),
  get jwtSecret() {
    return (this._secret ??= jwtSecret());
  },
  trustProxy: Number(env.TRUST_PROXY) || 0,
  demoMode: flag(env.DEMO_MODE),
  allowRegistration: env.ALLOW_REGISTRATION !== 'false',
  liveCrypto: env.LIVE_CRYPTO !== 'false',
  marketData: env.MARKET_DATA !== 'off',
  marketUrl: env.MARKET_URL || 'https://query1.finance.yahoo.com',
  adminEmail: env.ADMIN_EMAIL?.trim().toLowerCase(),
  adminPassword: env.ADMIN_PASSWORD,
  // Opt-in: lets each user reach Claude from their browser through their own Puter account.
  puterAi: flag(env.PUTER_AI),
  puterModel: env.PUTER_MODEL || 'anthropic/claude-sonnet-5-6',
  anthropic: {
    apiKey: env.ANTHROPIC_API_KEY,
    model: env.ANTHROPIC_MODEL || 'claude-sonnet-5-6',
    baseUrl: env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com',
  },
  webDir: join(ROOT, 'web', 'dist'),
};
