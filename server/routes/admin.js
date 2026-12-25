import { Router } from 'express';
import { z } from 'zod';
import { HttpError, parse } from '../lib/http.js';
import { addDays, toDay } from '../../shared/dates.js';

const listQuery = z.object({
  q: z.string().trim().max(80).default(''),
  page: z.coerce.number().int().min(1).default(1),
});
const change = z.object({
  role: z.enum(['USER', 'ADMIN']).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
});
const PAGE_SIZE = 10;

export function adminRoutes({ db, auth }) {
  const router = Router();
  router.use(auth.requireAdmin);

  router.get('/stats', (_req, res) => {
    const count = (sql, ...params) => db.get(sql, ...params).n;
    const since = addDays(toDay(), -29);
    const signups = new Map(db.all(
      'SELECT substr(created_at,1,10) AS day, count(*) AS n FROM users WHERE created_at >= ? GROUP BY 1', since,
    ).map((r) => [r.day, r.n]));
    res.json({
      users: count('SELECT count(*) AS n FROM users'),
      active: count('SELECT count(*) AS n FROM users WHERE last_login_at >= ?', since),
      suspended: count("SELECT count(*) AS n FROM users WHERE status = 'SUSPENDED'"),
      trades: count('SELECT count(*) AS n FROM trades'),
      expenses: count('SELECT count(*) AS n FROM expenses'),
      goals: count('SELECT count(*) AS n FROM goals'),
      signups: Array.from({ length: 30 }, (_, i) => {
        const day = addDays(since, i);
        return { day, count: signups.get(day) ?? 0 };
      }),
    });
  });

  // Administrators see account metadata and record counts, never amounts.
  router.get('/users', (req, res) => {
    const { q, page } = parse(listQuery, req.query);
    const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    const where = "WHERE name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\'";
    res.json({
      page,
      pageSize: PAGE_SIZE,
      total: db.get(`SELECT count(*) AS n FROM users ${where}`, like, like).n,
      users: db.all(
        `SELECT id, name, email, role, status, last_login_at AS lastLoginAt, created_at AS createdAt,
           (SELECT count(*) FROM trades t WHERE t.user_id = users.id) AS trades,
           (SELECT count(*) FROM expenses e WHERE e.user_id = users.id) AS expenses,
           (SELECT count(*) FROM goals g WHERE g.user_id = users.id) AS goals
         FROM users ${where} ORDER BY created_at DESC, email LIMIT ? OFFSET ?`,
        like, like, PAGE_SIZE, (page - 1) * PAGE_SIZE),
    });
  });

  const target = (req) => {
    if (req.params.id === req.user.id) throw new HttpError(400, 'You cannot change your own account here.');
    const user = db.get('SELECT * FROM users WHERE id = ?', req.params.id);
    if (!user) throw new HttpError(404, 'User not found');
    return user;
  };

  router.patch('/users/:id', (req, res) => {
    const user = target(req);
    const data = parse(change, req.body);
    db.run('UPDATE users SET role = ?, status = ? WHERE id = ?', data.role ?? user.role, data.status ?? user.status, user.id);
    if (data.status === 'SUSPENDED') auth.revokeAll(user.id);
    res.json({ ok: true });
  });

  router.delete('/users/:id', (req, res) => {
    const user = target(req);
    db.transaction(() => {
      db.run('DELETE FROM trades WHERE user_id = ?', user.id);
      db.run('DELETE FROM users WHERE id = ?', user.id);
    });
    res.status(204).end();
  });

  return router;
}
