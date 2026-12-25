import { useState } from 'react';
import { useApp, useResource } from '../lib/context.jsx';
import { Link } from '../lib/router.jsx';
import { Money, monthName, percent, shortDay, fullDay, tone } from '../lib/money.jsx';
import { Empty, Loading, Meter, PageHead, Panel, Segmented } from '../components/ui.jsx';
import { Columns, TrendChart } from '../components/charts.jsx';
import { PILLARS, Rosette } from '../components/Rosette.jsx';
import { Allocation } from '../components/Allocation.jsx';
import { Steps } from '../components/Steps.jsx';

const RANGES = [['30', '1M'], ['91', '3M'], ['182', '6M'], ['365', '1Y']];

const SETUP = [
  ['income', 'Tell us what you earn', 'Record your salary or set an estimate.', '/cashflow', 'Add income'],
  ['accounts', 'Add your balances', 'Bank accounts, deposits, cards and loans.', '/networth', 'Add balances'],
  ['holdings', 'Add an investment', 'One purchase, or import your broker’s trade file.', '/portfolio', 'Add investment'],
  ['goals', 'Set your first goal', 'What you are saving for and by when.', '/goals?add', 'Create goal'],
];

/** Shown until the ledger has the four things every other screen relies on. */
function Setup({ setup }) {
  const done = SETUP.filter(([key]) => setup[key]).length;
  if (done === SETUP.length) return null;
  return (
    <Panel title="Set up your ledger" note={`${done} of ${SETUP.length} done. Each takes about a minute.`}>
      <Meter value={(done / SETUP.length) * 100} label="Setup progress" />
      <ol className="setup">
        {SETUP.map(([key, title, text, to, action]) => (
          <li key={key} className={setup[key] ? 'done' : ''}>
            <strong>{title}</strong>
            <span className="muted">{text}</span>
            {setup[key] ? <span className="tag tag-good">Done</span> : <Link className="btn btn-small" to={to}>{action}</Link>}
          </li>
        ))}
      </ol>
    </Panel>
  );
}

function Seal({ health }) {
  const [focus, setFocus] = useState(null);
  return (
    <Panel className="seal" title="Financial health">
      <Rosette pillars={health.pillars} score={health.score} focus={focus} size={232} />
      <ul className="pillars">
        {Object.entries(PILLARS).map(([key, pillar]) => (
          <li key={key} tabIndex={0} title={pillar.help}
            onPointerEnter={() => setFocus(key)} onPointerLeave={() => setFocus(null)}
            onFocus={() => setFocus(key)} onBlur={() => setFocus(null)}>
            <span>{pillar.name}</span>
            <strong>{health.pillars[key] ?? 'No data'}</strong>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function NetWorth({ data }) {
  const [range, setRange] = useState('182');
  const { totals, history } = data.portfolio;
  const series = history.slice(-Number(range));
  return (
    <Panel className="hero-panel">
      <div className="hero-top">
        <div>
          <h2 className="hero-label">Net worth</h2>
          <p className="hero-figure"><Money value={data.netWorth} /></p>
          <p className="muted">
            <Money value={data.wealth.assets} style="compact" /> owned, <Money value={data.wealth.debts} style="compact" /> owed. <Link to="/networth">Break it down</Link>
          </p>
        </div>
        <dl className="hero-stats">
          <div><dt>Today</dt><dd className={tone(totals.dayChange)}><Money value={totals.dayChange} signed /></dd></div>
          <div><dt>Total gain</dt><dd className={tone(totals.gain)}>{percent(totals.gainPercent)}</dd></div>
          <div title="Annualised return that accounts for when you invested"><dt>Return a year</dt>
            <dd className={tone(totals.xirr)}>{totals.xirr == null ? '–' : percent(totals.xirr)}</dd></div>
        </dl>
      </div>
      {series.length > 1 ? (
        <>
          <div className="chart-tools">
            <div className="legend">
              <span><i className="swatch" style={{ background: 'var(--series-1)' }} />Portfolio value</span>
              <span><i className="swatch" style={{ background: 'var(--series-2)' }} />Amount invested</span>
            </div>
            <Segmented label="Time range" options={RANGES} value={range} onChange={setRange} />
          </div>
          <TrendChart data={series} x="day" label={(d, long) => (long ? fullDay(d) : shortDay(d))}
            series={[{ key: 'value', name: 'Value', color: 'var(--series-1)' }, { key: 'invested', name: 'Invested', color: 'var(--series-2)', dashed: true }]}
            summary={`Portfolio value from ${fullDay(series[0].day)} to ${fullDay(series.at(-1).day)}. Use arrow keys to read values.`} />
        </>
      ) : (
        <Empty title="No history yet" action={<Link className="btn btn-primary" to="/portfolio?add">Record a trade</Link>}>
          Your value chart starts with your first trade.
        </Empty>
      )}
    </Panel>
  );
}

export function Overview() {
  const { user } = useApp();
  const resource = useResource('/summary');
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <>
      <PageHead title={`${greeting}, ${user.name.split(' ')[0]}`} note={fullDay(new Date().toISOString())}>
        <Link className="btn" to="/cashflow?add">Add expense</Link>
        <Link className="btn btn-primary" to="/portfolio?add">Record trade</Link>
      </PageHead>
      <Loading resource={resource}>
        {(data) => {
          const { spending, goals, portfolio } = data;
          const fresh = !data.setup.accounts && !data.setup.holdings && !data.setup.goals && !goals.length;
          return (
            <div className="stack">
              <Setup setup={data.setup} />
              {!fresh && (
                <>
                  <div className="grid-hero">
                    <NetWorth data={data} />
                    <Seal health={data.health} />
                  </div>
                  <Panel title="Next steps" action={<Link to="/plan">See all</Link>}>
                    <Steps steps={data.plan.steps.slice(0, 3)} />
                  </Panel>
                  <div className="grid-3">
                    <Panel title="Spending" action={<Link to="/cashflow">Cashflow</Link>}>
                      <p className="figure"><Money value={spending.spent} /></p>
                      <p className="muted">
                        this month{spending.income ? <>, of <Money value={spending.income} /> income</> : ''}
                      </p>
                      <Columns data={spending.trend} selected={spending.month} label={monthName} height={140} summary="Spending over six months" />
                    </Panel>
                    <Panel title="Goals" action={<Link to="/goals">All goals</Link>}>
                      {goals.length ? goals.slice(0, 4).map((g) => (
                        <div className="goal-line" key={g.id}>
                          <div><span>{g.title}</span><span className="muted"><Money value={g.saved} style="compact" /> of <Money value={g.target} style="compact" /></span></div>
                          <Meter value={(g.saved / g.target) * 100} label={g.title} />
                        </div>
                      )) : <Empty title="No goals yet" action={<Link className="btn" to="/goals?add">Create a goal</Link>}>Name what you are saving for.</Empty>}
                    </Panel>
                    <Panel title="Allocation" action={<Link to="/portfolio">Holdings</Link>}>
                      <Allocation allocation={portfolio.allocation} />
                    </Panel>
                  </div>
                </>
              )}
            </div>
          );
        }}
      </Loading>
    </>
  );
}
