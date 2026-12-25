import { useState } from 'react';
import { api } from '../lib/api.js';
import { useAction, useResource } from '../lib/context.jsx';
import { Money, fullDay, useMoney } from '../lib/money.jsx';
import { Empty, Field, Form, Input, Loading, PageHead, Panel, Segmented, Select } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

const KINDS = {
  UP: ['Price up', 'tag-good'], DOWN: ['Price down', 'tag-bad'], TARGET: ['Target', ''],
  BUDGET: ['Budget', 'tag-bad'], GOAL: ['Goal', 'tag-good'], SYSTEM: ['FinIQ', ''],
};

function NewTarget() {
  const money = useMoney();
  const run = useAction();
  const instruments = useResource('/portfolio/instruments').data;
  const [id, setId] = useState('');
  if (!instruments) return null;
  const chosen = instruments.find((i) => i.id === id) ?? instruments[0];
  return (
    <Form key={chosen.id} submitLabel="Set target"
      onSubmit={async (data) => {
        await run(() => api.post('/alerts/watches', { ...data, target: money.toInr(data.target) }), 'Price target set');
      }}>
      <Field label="Symbol" hint={`Now ${money.format(chosen.price)}`}>
        <Select name="instrumentId" value={chosen.id} onChange={(e) => setId(e.target.value)}
          options={Object.fromEntries(instruments.map((i) => [i.id, `${i.symbol}, ${i.name}`]))} />
      </Field>
      <div className="form-row">
        <Field label="Tell me when it goes"><Select name="direction" options={{ ABOVE: 'Above', BELOW: 'Below' }} /></Field>
        <Field label={`Price (${money.symbol})`}><Input name="target" type="number" min="0" step="any" required /></Field>
      </div>
    </Form>
  );
}

export function Alerts() {
  const resource = useResource('/alerts');
  const run = useAction();
  const [view, setView] = useState('all');

  return (
    <>
      <PageHead title="Alerts" note="Price moves, price targets, budgets and goal milestones.">
        <button className="btn" onClick={() => run(() => api.post('/alerts/read'))}>Mark all read</button>
      </PageHead>
      <Loading resource={resource}>
        {({ alerts, watches }) => {
          const shown = view === 'unread' ? alerts.filter((a) => !a.isRead) : alerts;
          return (
            <div className="grid-side">
              <Panel title="Inbox" action={<Segmented label="Filter alerts" options={[['all', 'All'], ['unread', 'Unread']]} value={view} onChange={setView} />}>
                {shown.length ? (
                  <ul className="feed">
                    {shown.map((a) => (
                      <li key={a.id} className={a.isRead ? 'read' : ''}>
                        <span className={`tag ${KINDS[a.kind]?.[1] ?? ''}`}>{KINDS[a.kind]?.[0] ?? a.kind}</span>
                        <span className="grow">{a.message}</span>
                        <span className="cell-sub">{fullDay(a.createdAt)}</span>
                        <button className="btn btn-quiet btn-icon btn-small" aria-label="Delete alert" onClick={() => run(() => api.delete(`/alerts/${a.id}`))}><Icon name="close" size={14} /></button>
                      </li>
                    ))}
                  </ul>
                ) : <Empty title="Nothing here">{view === 'unread' ? 'You have read everything.' : 'New alerts will appear here.'}</Empty>}
              </Panel>
              <div className="stack">
                <Panel title="Price target"><NewTarget /></Panel>
                {watches.length > 0 && (
                  <Panel title="Your targets">
                    <ul className="feed">
                      {watches.map((w) => (
                        <li key={w.id} className={w.triggeredAt ? 'read' : ''}>
                          <span className="grow"><strong>{w.symbol}</strong> {w.direction.toLowerCase()} <Money value={w.target} /></span>
                          <span className="tag">{w.triggeredAt ? 'Reached' : 'Watching'}</span>
                          <button className="btn btn-quiet btn-icon btn-small" aria-label={`Remove ${w.symbol} target`} onClick={() => run(() => api.delete(`/alerts/watches/${w.id}`))}><Icon name="trash" size={14} /></button>
                        </li>
                      ))}
                    </ul>
                  </Panel>
                )}
              </div>
            </div>
          );
        }}
      </Loading>
    </>
  );
}
