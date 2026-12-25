import { useState } from 'react';
import { BY_ID, INSTRUMENTS, KIND_NAMES } from '../../../shared/catalog.js';
import { REGIMES } from '../../../shared/market.js';
import { api } from '../lib/api.js';
import { useAction, useApp, useResource } from '../lib/context.jsx';
import { Money, monthName, percent, tone, useMoney } from '../lib/money.jsx';
import { Confirm, Empty, Field, Input, Loading, Meter, PageHead, Panel, Select } from '../components/ui.jsx';
import { TrendChart } from '../components/charts.jsx';

const CHOICES = Object.fromEntries(INSTRUMENTS.map((i) => [i.id, `${i.name} (${KIND_NAMES[i.kind]})`]));
const valueOf = (sim, id) => (sim.holdings[id]?.units ?? 0) * sim.prices[id];

function Trade({ sim, send, busy }) {
  const money = useMoney();
  const [id, setId] = useState('NIFTYBEES');
  const [amount, setAmount] = useState('');
  const act = async (type) => {
    if (await send({ type, id, amount: money.toInr(amount) })) setAmount('');
  };
  return (
    <Panel title="Invest" note={BY_ID[id].about}>
      <div className="form">
        <Field label="What"><Select options={CHOICES} value={id} onChange={(e) => setId(e.target.value)} /></Field>
        <Field label={`Amount (${money.symbol})`} hint={<>Cash available: <Money value={sim.cash} /></>}>
          <Input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <div className="form-actions start">
          <button className="btn btn-primary" disabled={busy || !amount} onClick={() => act('buy')}>Buy once</button>
          <button className="btn" disabled={busy || !amount} onClick={() => act('sip')}>Buy every month</button>
        </div>
      </div>
    </Panel>
  );
}

function Holdings({ sim, send, busy }) {
  const ids = [...new Set([...Object.keys(sim.holdings), ...Object.keys(sim.sips)])];
  return (
    <Panel title="Practice holdings">
      {ids.length ? (
        <ul className="feed">
          {ids.map((id) => {
            const value = valueOf(sim, id);
            const gain = sim.holdings[id] ? value / sim.holdings[id].cost - 1 : 0;
            return (
              <li key={id} className="wrap">
                <span className="grow">
                  {BY_ID[id].name}
                  <span className="cell-sub block">
                    <span className={tone(gain)}>{percent(gain)}</span>
                    {sim.sips[id] && <>, plus <Money value={sim.sips[id]} /> a month</>}
                  </span>
                </span>
                <strong><Money value={value} /></strong>
                <span className="row-actions">
                  {sim.sips[id] && <button className="btn btn-small" disabled={busy} onClick={() => send({ type: 'sip', id, amount: 0 })}>Stop monthly</button>}
                  {value > 0 && <button className="btn btn-small" disabled={busy} onClick={() => send({ type: 'sell', id, amount: value })}>Sell all</button>}
                </span>
              </li>
            );
          })}
        </ul>
      ) : <Empty title="Nothing bought yet">Buy something, then move time forward to see what happens.</Empty>}
    </Panel>
  );
}

function Goals({ sim, send }) {
  const money = useMoney();
  return (
    <Panel title="Practice goals" note="Set what goes into each one every month.">
      {sim.goals.length ? sim.goals.map((g) => (
        <div className="goal-line" key={g.id}>
          <div>
            <span>{g.title}{g.done && <> <span className="tag tag-good">Reached</span></>}</span>
            <span className="muted"><Money value={g.saved} style="compact" /> of <Money value={g.target} style="compact" /></span>
          </div>
          <Meter value={(g.saved / g.target) * 100} label={g.title} />
          {!g.done && (
            <label className="inline-field">
              Each month ({money.symbol})
              <input key={g.monthly} className="input" type="number" min="0" step="any" defaultValue={g.monthly ? money.fromInr(g.monthly) : ''}
                onBlur={(e) => { const next = Math.round(money.toInr(e.target.value || 0)); if (next !== g.monthly) send({ type: 'goal', id: g.id, amount: next }); }}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
            </label>
          )}
        </div>
      )) : <Empty title="No goals to fund">Add goals to your ledger, then start a new run.</Empty>}
    </Panel>
  );
}

function World({ sim, send, busy, restart }) {
  const money = useMoney();
  const now = sim.history.at(-1);
  const difference = now.netWorth - now.benchmark;
  return (
    <div className="stack">
      <Panel className="hero-panel">
        <div className="hero-top">
          <div>
            <h2 className="hero-label">Practice net worth, {monthName(now.month, true)}</h2>
            <p className="hero-figure"><Money value={now.netWorth} /></p>
            <p className="muted">
              Month {sim.month}. <span className={`tag ${sim.regime === 'BULL' ? 'tag-good' : sim.regime === 'SIDEWAYS' ? '' : 'tag-bad'}`}>{REGIMES[sim.regime].name}</span>
            </p>
          </div>
          <dl className="hero-stats">
            <div><dt>Cash</dt><dd><Money value={sim.cash} style="compact" /></dd></div>
            <div><dt>Invested</dt><dd><Money value={now.invested} style="compact" /></dd></div>
            <div><dt>Debt</dt><dd className={sim.debt > 0 ? 'bad' : ''}><Money value={sim.debt} style="compact" /></dd></div>
          </dl>
        </div>
        <div className="advance" role="group" aria-label="Move time forward">
          <span>Move forward</span>
          {[[1, '1 month'], [6, '6 months'], [12, '1 year'], [60, '5 years']].map(([months, name]) => (
            <button key={months} className={`btn ${months === 1 ? 'btn-primary' : ''}`} disabled={busy || sim.month >= 360} onClick={() => send({ type: 'advance', months })}>{name}</button>
          ))}
          <button className="btn btn-quiet push" onClick={restart}>Start over</button>
        </div>
        {sim.history.length > 1 ? (
          <>
            <div className="legend forecast-legend">
              <span><i className="swatch" style={{ background: 'var(--series-1)' }} />Your choices</span>
              <span><i className="swatch" style={{ background: 'var(--series-2)' }} />Everything in a Nifty 50 ETF</span>
            </div>
            <TrendChart data={sim.history} x="month" height={260}
              label={(m, long) => (long ? monthName(m, true) : `${monthName(m)} ${m.slice(2, 4)}`)}
              series={[{ key: 'netWorth', name: 'Yours', color: 'var(--series-1)' }, { key: 'benchmark', name: 'Index', color: 'var(--series-2)', dashed: true }]}
              summary="Practice net worth compared with investing everything in the index" />
            <p className={tone(difference)}>
              You are {money.format(Math.abs(difference), 'compact')} {difference >= 0 ? 'ahead of' : 'behind'} simply buying the index with every spare rupee.
            </p>
          </>
        ) : <p className="note">Make a choice below, then move time forward. Salary arrives, bills are paid, markets move and life happens.</p>}
      </Panel>
      <div className="grid-2">
        <Trade sim={sim} send={send} busy={busy} />
        <Holdings sim={sim} send={send} busy={busy} />
      </div>
      <div className="grid-2">
        <Goals sim={sim} send={send} />
        <Panel title="What happened">
          {sim.log.length ? (
            <ul className="feed log">
              {sim.log.slice(0, 12).map((e, i) => (
                <li key={i}>
                  <span className={`dot dot-${e.kind}`} aria-hidden="true" />
                  <span className="grow">{e.text}<span className="cell-sub block">{monthName(e.month, true)}</span></span>
                </li>
              ))}
            </ul>
          ) : <Empty title="Quiet so far">News and life events show up here.</Empty>}
          {sim.debt > 0 && sim.cash > 0 && (
            <button className="btn" disabled={busy} onClick={() => send({ type: 'repay', amount: Math.min(sim.cash, sim.debt) })}>Repay debt from cash</button>
          )}
        </Panel>
      </div>
      <p className="fineprint">
        A practice world: nothing here changes your real records. Names are real; prices from today onward are invented by a model and predict nothing.
        {sim.assumed.length > 0 && ` This run assumes ${sim.assumed.join('; ')}.`}
      </p>
    </div>
  );
}

export function Simulator() {
  const resource = useResource('/sim');
  const run = useAction();
  const { refresh } = useApp();
  const [busy, setBusy] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const call = async (work) => {
    setBusy(true);
    const ok = await run(work);
    setBusy(false);
    return ok;
  };
  const send = (action) => call(() => api.post('/sim/action', action));
  const start = () => call(() => api.post('/sim/new'));

  return (
    <>
      <PageHead title="Money simulator" note="Try decisions with a copy of your finances and watch them play out." />
      <Loading resource={resource}>
        {({ sim }) => (sim ? <World sim={sim} send={send} busy={busy} restart={() => setRestarting(true)} /> : (
          <Panel>
            <Empty title="Practise before you risk anything"
              action={<button className="btn btn-primary btn-large" disabled={busy} onClick={start}>Start from my finances</button>}>
              You get your own income, spending, balances, investments and goals. Invest, save and live through booms, crashes and surprise bills.
            </Empty>
          </Panel>
        ))}
      </Loading>
      {restarting && <Confirm title="Start a new run?" message="This run and its history are discarded." confirmLabel="Start over"
        onClose={() => setRestarting(false)} onConfirm={() => { refresh(); start(); }} />}
    </>
  );
}
