import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError } from './http.js';

const scryptAsync = promisify(scrypt);
const ACCESS_TTL = 15 * 60;
const REFRESH_TTL = 30 * 24 * 60 * 60;
const COOKIE = 'finiq_refresh';

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  const [salt, key] = stored.split(':');
  const actual = await scryptAsync(password, Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(actual, Buffer.from(key, 'hex'));
}

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

export function createAuth(db, secret) {
  const sign = (data) => createHmac('sha256', secret).update(data).digest('base64url');

  const accessToken = (userId) => {
    const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
      sub: userId,
      exp: Math.floor(Date.now() / 1000) + ACCESS_TTL,
    })}`;
    return `${body}.${sign(body)}`;
  };

  const readToken = (token = '') => {
    const [header, payload, signature] = token.split('.');
    if (!signature) return null;
    const expected = Buffer.from(sign(`${header}.${payload}`));
    const given = Buffer.from(signature);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    const claims = JSON.parse(Buffer.from(payload, 'base64url'));
    return claims.exp > Date.now() / 1000 ? claims : null;
  };

  const cookieOptions = (req) => ({
    httpOnly: true,
    sameSite: 'strict',
    secure: req.secure,
    path: '/api/auth',
  });

  const readCookie = (req) =>
    req.headers.cookie?.split(';').map((c) => c.trim().split('=')).find(([k]) => k === COOKIE)?.[1];

  return {
    /** Issues a short-lived access token and a rotating, revocable refresh cookie. */
    startSession(req, res, userId) {
      const refresh = randomBytes(32).toString('base64url');
      db.run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
      db.run('INSERT INTO sessions VALUES (?,?,?)', sha256(refresh), userId, Date.now() + REFRESH_TTL * 1000);
      res.cookie(COOKIE, refresh, { ...cookieOptions(req), maxAge: REFRESH_TTL * 1000 });
      return accessToken(userId);
    },

    /** Consumes the refresh cookie; returns the user id or null. */
    consumeSession(req) {
      const token = readCookie(req);
      if (!token) return null;
      const row = db.get('DELETE FROM sessions WHERE token_hash = ? RETURNING user_id, expires_at', sha256(token));
      return row && row.expires_at > Date.now() ? row.user_id : null;
    },

    endSession(req, res) {
      this.consumeSession(req);
      res.clearCookie(COOKIE, cookieOptions(req));
    },

    revokeAll: (userId) => db.run('DELETE FROM sessions WHERE user_id = ?', userId),

    authenticate(req, _res, next) {
      const claims = readToken(req.headers.authorization?.replace(/^Bearer /, ''));
      const user = claims && db.get('SELECT * FROM users WHERE id = ?', claims.sub);
      if (!user) throw new HttpError(401, 'Sign in to continue.');
      if (user.status === 'SUSPENDED') throw new HttpError(403, 'This account is suspended.');
      req.user = user;
      next();
    },

    requireAdmin(req, _res, next) {
      if (req.user.role !== 'ADMIN') throw new HttpError(403, 'Administrator access required.');
      next();
    },
  };
}

export const publicUser = (u) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role,
  currency: u.currency,
  monthlyIncome: u.monthly_income,
  moveThreshold: u.move_threshold,
  createdAt: u.created_at,
});
