import { useEffect, useRef, useState } from 'react';
import { api, streamAdvisor } from '../lib/api.js';
import { askPuter } from '../lib/puter.js';
import { PuterSetup, usePuter } from '../components/PuterSetup.jsx';
import { useApp } from '../lib/context.jsx';
import { store } from '../lib/store.js';
import { PageHead } from '../components/ui.jsx';
import { Markdown } from '../components/Markdown.jsx';
import { Icon } from '../components/icons.jsx';

const STARTERS = [
  'How is my portfolio doing?',
  'Am I saving enough?',
  'Where is my biggest risk?',
  'What do my goals need each month?',
  'Explain my health score',
];

export function Advisor() {
  const { server, user } = useApp();
  const key = `chat.${user.id}`;
  const [messages, setMessages] = useState(() => store.get(key, [], 'sessionStorage'));
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const abort = useRef(null);
  const end = useRef(null);
  const puter = usePuter();

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    if (messages.length) end.current?.scrollIntoView({ block: 'nearest' });
    if (!busy) store.set(key, messages, 'sessionStorage');
  }, [messages, busy, key]);

  const ask = async (text) => {
    const question = text.trim();
    if (!question || busy) return;
    const history = [...messages.filter((m) => m.content), { role: 'user', content: question }];
    setMessages([...history, { role: 'assistant', content: '' }]);
    setDraft('');
    setBusy(true);
    abort.current = new AbortController();
    const append = (chunk) => setMessages((list) => {
      const last = list.at(-1);
      return [...list.slice(0, -1), { ...last, content: last.content + chunk }];
    });
    try {
      // Only recent turns are sent, so a long chat never hits the request limit.
      const recent = history.slice(-12);
      const { signal } = abort.current;
      if (puter.ready) {
        let started = false;
        try {
          const { system } = await api.get('/advisor/context');
          await askPuter([{ role: 'system', content: system }, ...recent], (text) => { started = true; append(text); }, signal, server.puter.model);
          return;
        } catch (error) {
          if (signal.aborted || started) throw error;
          append(`Puter did not answer (${error.message}), so this comes from FinIQ’s own advisor.\n\n`);
        }
      }
      await streamAdvisor(recent, append, signal);
    } catch (error) {
      append(error.name === 'AbortError' ? '\n\nStopped.' : `\n\n${error.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="advisor">
      <PageHead title="Advisor" note={puter.ready ? 'Answers from Claude through your Puter account, using your ledger.'
        : server.ai ? 'Answers from Claude, using your ledger.' : 'Built-in answers from your ledger.'}>
        {messages.length > 0 && <button className="btn" onClick={() => { abort.current?.abort(); setMessages([]); }}>Clear chat</button>}
      </PageHead>

      {server.puter && <PuterSetup puter={puter} />}

      <div className="thread" aria-live="polite" aria-busy={busy}>
        {!messages.length && (
          <div className="starters">
            <h2>Ask about your own numbers</h2>
            <div>{STARTERS.map((s) => <button key={s} className="btn" onClick={() => ask(s)}>{s}</button>)}</div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`message ${m.role}`}>
            <span className="sr-only">{m.role === 'user' ? 'You' : 'Advisor'}:</span>
            {m.content ? <Markdown text={m.content} /> : <span className="typing">Reading your ledger…</span>}
          </div>
        ))}
        <div ref={end} />
      </div>

      <form className="composer" onSubmit={(e) => { e.preventDefault(); ask(draft); }}>
        <textarea className="input" rows="1" value={draft} maxLength="2000" placeholder="Ask about spending, goals or risk" aria-label="Your question"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(draft); } }} />
        {busy
          ? <button type="button" className="btn" onClick={() => abort.current.abort()}><Icon name="stop" />Stop</button>
          : <button className="btn btn-primary" disabled={!draft.trim()}><Icon name="send" />Send</button>}
      </form>
      <p className="fineprint">General information, not regulated financial advice.</p>
    </div>
  );
}
