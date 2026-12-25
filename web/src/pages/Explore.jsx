import { useState } from 'react';
import { BASKETS, BY_ID, KIND_NAMES } from '../../../shared/catalog.js';
import { stats } from '../../../shared/market.js';
import { useResource } from '../lib/context.jsx';
import { fullDay, monthName, percent, tone } from '../lib/money.jsx';
import { Loading, PageHead, Panel, Segmented } from '../components/ui.jsx';
import { TrendChart } from '../components/charts.jsx';

const VIEWS = [['INDEX', 'Indexes'], ['ETF', 'ETFs'], ['BASKET', 'Baskets'], ['STOCK', 'Companies']];
const WINDOWS = [['1', '1 year'], ['3', '3 years'], ['5', '5 years'], ['10', '10 years']];
const COLORS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)'];

const window_ = (item, years) => item.levels.slice(-(years * 12 + 1));
const price = (item) => item.price && new Intl.NumberFormat(item.currency === 'USD' ? 'en-US' : 'en-IN',
  { style: 'currency', currency: item.currency, maximumFractionDigits: 0 }).format(item.price);

function Compare({ chosen }) {
  const [years, setYears] = useState('5');
  const length = Math.min(...chosen.map((c) => window_(c, Number(years)).length));
  const rows = Array.from({ length }, (_, i) => ({
    month: chosen[0].months.at(i - length),
    ...Object.fromEntries(chosen.map((c) => [c.id, (c.levels.at(i - length) / c.levels.at(-length)) * 100])),
  }));
  const figures = chosen.map((c) => ({ ...c, s: stats(c.levels.slice(-length)) }));
  return (
    <Panel title="Side by side" note="What 100 put in at the start would have become."
      action={<Segmented label="Period" options={WINDOWS} value={years} onChange={setYears} />}>
      <div className="legend forecast-legend">
        {chosen.map((c, i) => <span key={c.id}><i className="swatch" style={{ background: COLORS[i] }} />{c.name}</span>)}
      </div>
      <TrendChart data={rows} x="month" height={280} area={false} format={(v) => String(Math.round(v))}
        label={(m, long) => (long ? monthName(m, true) : `${monthName(m)} ${m.slice(2, 4)}`)}
        series={chosen.map((c, i) => ({ key: c.id, name: c.name, color: COLORS[i] }))}
        summary={`Growth of 100 over ${years} years for ${chosen.map((c) => c.name).join(', ')}. The table below gives the figures.`} />
      <div className="table-wrap">
        <table>
          <thead><tr><th>Measure</th>{figures.map((f) => <th key={f.id} className="num">{f.name}</th>)}</tr></thead>
          <tbody>
            <tr><td>Return a year</td>{figures.map((f) => <td key={f.id} className={`num ${tone(f.s.annualReturn)}`}>{percent(f.s.annualReturn)}</td>)}</tr>
            <tr><td>Typical yearly swing</td>{figures.map((f) => <td key={f.id} className="num">{(f.s.volatility * 100).toFixed(1)}%</td>)}</tr>
            <tr><td>Worst fall from a peak</td>{figures.map((f) => <td key={f.id} className="num">{percent(f.s.worstFall)}</td>)}</tr>
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function Board({ market }) {
  const initial = new URLSearchParams(location.search).get('view');
  const [view, setView] = useState(VIEWS.some(([k]) => k === initial) ? initial : 'INDEX');
  const [picked, setPicked] = useState(initial === 'BASKET' ? BASKETS.map((b) => b.id) : ['NIFTY50', 'SP500']);
  const chosen = picked.map((id) => market.find((m) => m.id === id));
  const toggle = (id) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(-3)));
  const live = market.filter((m) => m.source === 'market');
  const asOf = live.find((m) => m.asOf)?.asOf;

  return (
    <div className="stack">
      {!live.length && (
        <p className="note note-warn">
          These are sample figures built from assumed long-run returns, not the real record of these instruments.
          Real prices appear once the server can reach the market feed.
        </p>
      )}
      {chosen.length > 0 && <Compare chosen={chosen} />}
      <Panel title="Choose up to three to compare" action={<Segmented label="Kind" options={VIEWS} value={view} onChange={setView} />}>
        <div className="table-wrap">
          <table className="explore-table">
            <thead><tr><th>Name</th><th className="num">Latest</th><th className="num">1 year</th><th className="num">5 years, a year</th><th className="num">Worst fall</th></tr></thead>
            <tbody>
              {market.filter((m) => m.kind === view).map((m) => {
                const one = stats(window_(m, 1));
                const five = stats(window_(m, 5));
                return (
                  <tr key={m.id}>
                    <td>
                      <label className="pick">
                        <input type="checkbox" checked={picked.includes(m.id)} onChange={() => toggle(m.id)} />
                        <span>
                          <span className="cell-title">{m.name}</span>
                          <span className="cell-sub block">{m.about}</span>
                          {m.weights && <span className="cell-sub block">{Object.entries(m.weights).map(([id, w]) => `${Math.round(w * 100)}% ${BY_ID[id].id}`).join(', ')}</span>}
                        </span>
                      </label>
                    </td>
                    <td className="num" data-label="Latest">{price(m) || '–'}</td>
                    <td className={`num ${tone(one.annualReturn)}`} data-label="1 year">{percent(one.annualReturn)}</td>
                    <td className={`num ${tone(five.annualReturn)}`} data-label="5 years, a year">{percent(five.annualReturn)}</td>
                    <td className="num" data-label="Worst fall">{percent(five.worstFall)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
      <p className="fineprint">
        {live.length
          ? `${live.length} of ${market.length} series come from Yahoo Finance's public feed${asOf ? `, fetched ${fullDay(asOf)}` : ''}; the rest are sample data. The feed is unofficial and may be delayed or wrong.`
          : `The ${KIND_NAMES[view].toLowerCase()} names are real; their figures here are samples.`}
        {' '}Returns are in each instrument’s own currency, before fees and tax. Past returns say little about future ones.
      </p>
    </div>
  );
}

export function Explore() {
  const resource = useResource('/market');
  return (
    <>
      <PageHead title="Compare markets" note="Indexes, ETFs, baskets and companies from India and the United States." />
      <Loading resource={resource}>{(market) => <Board market={market} />}</Loading>
    </>
  );
}
