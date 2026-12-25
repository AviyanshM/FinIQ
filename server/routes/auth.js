import { Router } from 'express';
import { z } from 'zod';
import { newId } from '../db.js';
import { hashPassword, publicUser, verifyPassword } from '../lib/auth.js';
import { HttpError, fields, parse, rateLimit } from '../lib/http.js';
import { raise } from '../services/alerts.js';
import { CURRENCIES } from '../../shared/constants.js';

const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email'));
export const password = z.string().min(10, 'Use at least 10 characters').max(200);

const registration = z.object({
  name: fields.text(80),
  email,
  password,
  currency: z.enum(Object.keys(CURRENCIES)).default('INR'),
  monthlyIncome: fields.optional(fields.money),
});
const credentials = z.object({ email, password: z.string().min(1, 'Required').max(200) });

export function authRoutes({ db, auth, config }) {
  const router = Router();
  const throttle = rateLimit({ windowMs: 15 * 60_000, max: 30 });

  const respond = (req, res, user, status = 200) => {
    db.run('UPDATE users SET last_login_at = ? WHERE id = ?', new Date().toISOString(), user.id);
    res.status(status).json({ token: auth.startSession(req, res, user.id), user: publicUser(user) });
  };

  router.get('/config', (_req, res) => {
    res.json({
      demo: config.demoMode,
      registration: config.allowRegistration,
      ai: Boolean(config.anthropic.apiKey),
      puter: config.puterAi ? { model: config.puterModel } : null,
    });
  });

  router.post('/register', throttle, async (req, res) => {
    if (!config.allowRegistration) throw new HttpError(403, 'Registration is closed on this server.');
    const data = parse(registration, req.body);
    const hash = await hashPassword(data.password);
    if (db.get('SELECT 1 FROM users WHERE email = ?', data.email)) {
      throw new HttpError(409, 'That email is already registered.');
    }
    const id = newId();
    db.run('INSERT INTO users (id, email, name, password_hash, currency, monthly_income) VALUES (?,?,?,?,?,?)',
      id, data.email, data.name, hash, data.currency, data.monthlyIncome ?? null);
    raise(db, id, 'SYSTEM', 'welcome', 'Welcome to FinIQ. Add a holding, an expense or a goal to begin.');
    respond(req, res, db.get('SELECT * FROM users WHERE id = ?', id), 201);
  });

  router.post('/login', throttle, async (req, res) => {
    const data = parse(credentials, req.body);
    const user = db.get('SELECT * FROM users WHERE email = ?', data.email);
    if (!user || !(await verifyPassword(data.password, user.password_hash))) {
      throw new HttpError(401, 'Email or password is incorrect.');
    }
    if (user.status === 'SUSPENDED') throw new HttpError(403, 'This account is suspended.');
    respond(req, res, user);
  });

  router.post('/demo', throttle, (req, res) => {
    const user = config.demoMode && db.get("SELECT * FROM users WHERE email = 'demo@finiq.app' AND status = 'ACTIVE'");
    if (!user) throw new HttpError(404, 'The demo is not enabled on this server.');
    respond(req, res, user);
  });

  router.post('/refresh', (req, res) => {
    const userId = auth.consumeSession(req);
    const user = userId && db.get("SELECT * FROM users WHERE id = ? AND status = 'ACTIVE'", userId);
    if (!user) return res.json({ token: null, user: null });
    res.json({ token: auth.startSession(req, res, user.id), user: publicUser(user) });
  });

  router.post('/logout', (req, res) => {
    auth.endSession(req, res);
    res.status(204).end();
  });

  return router;
}
