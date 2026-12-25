import { useState } from 'react';
import { ARTICLES, GLOSSARY } from '../content/learn.js';
import { store } from '../lib/store.js';
import { Empty, PageHead, Panel } from '../components/ui.jsx';

export function Learn() {
  const [query, setQuery] = useState('');
  const [read, setRead] = useState(() => store.get('read', []));
  const match = (text) => text.toLowerCase().includes(query.trim().toLowerCase());
  const articles = ARTICLES.filter((a) => match(`${a.title} ${a.topic} ${a.body.join(' ')}`));
  const terms = Object.entries(GLOSSARY).filter(([k, v]) => match(`${k} ${v}`));
  const mark = (id) => (event) => {
    if (!event.currentTarget.open || read.includes(id)) return;
    const next = [...read, id];
    setRead(next);
    store.set('read', next);
  };
  return (
    <>
      <PageHead title="Learn" note={`Plain explanations. You have opened ${read.length} of ${ARTICLES.length}.`}>
        <input className="input filter" type="search" placeholder="Search" aria-label="Search articles and terms" value={query} onChange={(e) => setQuery(e.target.value)} />
      </PageHead>
      <div className="grid-side">
        <Panel title="Guides">
          {articles.length ? (
            <div className="faq">
              {articles.map((a) => (
                <details key={a.id} onToggle={mark(a.id)}>
                  <summary>{a.title}<span className="cell-sub block">{a.topic}, {a.minutes} minutes{read.includes(a.id) ? ', read' : ''}</span></summary>
                  {a.body.map((p) => <p key={p}>{p}</p>)}
                </details>
              ))}
            </div>
          ) : <Empty title="No guides match">Try a different word.</Empty>}
        </Panel>
        <Panel title="Glossary">
          <dl className="glossary">
            {terms.map(([term, meaning]) => <div key={term}><dt>{term}</dt><dd>{meaning}</dd></div>)}
          </dl>
        </Panel>
      </div>
    </>
  );
}
