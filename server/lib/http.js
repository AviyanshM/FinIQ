import { z } from 'zod';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Parses `data` with a zod schema, turning failures into a readable 400. */
export function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  throw new HttpError(400, `${issue.path.join('.') || 'request'}: ${issue.message}`);
}

const text = (max) => z.string().trim().min(1, 'Required').max(max);

export const fields = {
  text,
  money: z.coerce.number().positive('Must be greater than 0').max(1e13),
  moneyOrZero: z.coerce.number().min(0, 'Cannot be negative').max(1e13),
  day: z.iso.date('Use the format YYYY-MM-DD'),
  /** Optional form fields arrive as '' when left blank; treat that as absent. */
  optional: (schema) => z.preprocess((v) => (v === '' || v === null ? undefined : v), schema.optional()),
  /** Like `optional`, but '' or null explicitly clears the stored value. */
  clearable: (schema) => z.preprocess((v) => (v === '' ? null : v), schema.nullable().optional()),
};

/** Fails with 404 when a scoped UPDATE/DELETE matched nothing. */
export const mustChange = (result, what) => {
  if (!result.changes) throw new HttpError(404, `${what} not found`);
};

/** The policy stays closed to other origins unless Puter is switched on. */
export function securityHeaders({ puterAi } = {}) {
  const puter = (...sources) => (puterAi ? ` ${sources.join(' ')}` : '');
  const policy = [
    "default-src 'self'",
    `script-src 'self'${puter('https://js.puter.com')}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
    "img-src 'self' data:",
    `connect-src 'self'${puter('https://puter.com', 'https://*.puter.com', 'wss://*.puter.com')}`,
    ...(puterAi ? ['frame-src https://puter.com https://*.puter.com'] : []),
    "frame-ancestors 'none'",
    "base-uri 'self'",
  ].join('; ');
  return (_req, res, next) => {
    res.set({
      'Content-Security-Policy': policy,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
    });
    next();
  };
}

/** In-memory fixed-window limiter; adequate for a single-instance app. */
export function rateLimit({ windowMs, max }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    let entry = hits.get(req.ip);
    if (!entry || entry.reset < now) hits.set(req.ip, (entry = { count: 0, reset: now + windowMs }));
    if (++entry.count <= max) return next();
    res.set('Retry-After', String(Math.ceil((entry.reset - now) / 1000)));
    next(new HttpError(429, 'Too many requests. Wait a few minutes and try again.'));
  };
}

export function errorHandler(error, _req, res, next) {
  if (res.headersSent) return next(error);
  const status = error.status ?? error.statusCode ?? (error instanceof RangeError ? 400 : 500);
  if (status >= 500) console.error(error);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server.' : error.message });
}
