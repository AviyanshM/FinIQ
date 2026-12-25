import { Router } from 'express';
import { z } from 'zod';
import { HttpError, parse, rateLimit } from '../lib/http.js';
import { reply, systemPrompt } from '../services/advisor.js';
import { getSummary } from '../services/summary.js';

const chat = z.object({
  messages: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().min(1).max(12_000),
  })).min(1).max(30)
    .refine((m) => m.at(-1)?.role === 'user', 'The last message must be from you'),
});

export function advisorRoutes({ db, config }) {
  const router = Router();

  /** The instructions and ledger summary for a model called from the browser. */
  router.get('/context', (req, res) => {
    if (!config.puterAi) throw new HttpError(404, 'Puter is not enabled on this server.');
    res.json({ system: systemPrompt(req.user, getSummary(db, req.user)) });
  });

  router.post('/', rateLimit({ windowMs: 15 * 60_000, max: 60 }), async (req, res) => {
    const { messages } = parse(chat, req.body);
    const summary = getSummary(db, req.user);
    const abort = new AbortController();
    res.on('close', () => abort.abort());

    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    res.flushHeaders();
    for await (const text of reply({ anthropic: config.anthropic, user: req.user, summary, messages, signal: abort.signal })) {
      if (abort.signal.aborted) return;
      res.write(`data: ${JSON.stringify({ text })}\n\n`);
    }
    res.end('data: [DONE]\n\n');
  });

  return router;
}
