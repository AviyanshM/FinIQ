import { useDeferredValue, useMemo, useState } from 'react';
import { forecast } from '../../../shared/planning.js';
import { useResource } from '../lib/context.jsx';
import { Money, useMoney } from '../lib/money.jsx';
import { Loading, PageHead, Panel, Segmented } from '../components/ui.jsx';
import { TrendChart } from '../components/charts.jsx';

// Illustrative long-run assumptions, not predictions.
const PROFILES = {
  cautious: { name: 'Cautious', annualReturn: 0.075, volatility: 0.06 },
  balanced: { name: 'Balanced', annualReturn: 0.105, volatility: 0.12 },
  bold: { name: 'Bold', annualReturn: 0.13, volatility: 0.2 },
};

function Slider({ label, value, display, onChange, ...range }) {
  return (
    <label className="slider">
      <span>{label}<strong>{display}</strong></span>
      <input type="range" value={value} onChange={(e) => onChange(Number(e.target.value))} {...range} />
    </label>
  );
}

function Projection({ startValue, suggested }) {
  const money = useMoney();
  const [input, setInput] = useState({ start: startValue, monthly: suggested, years: 15, stepUp: 5, target: 10_000_000, profile: 'balanced' });
  const set = (key) => (value) => setInput((i) => ({ ...i, [key]: value }));
  const deferred = useDeferredValue(input);
  const { rows, odds } = useMemo(
    () => forecast({ ...deferred, ...PROFILES[deferred.profile], stepUp: deferred.stepUp / 100 }),
    [deferred],
  );
  const end = rows.at(-1);
  const today = new Date().getFullYear();

  return (
    <div className="grid-forecast">
      <Panel className="controls">
        <Segmented label="Risk profile" value={input.profile} onChange={set('profile')}
          options={Object.entries(PROFILES).map(([k, p]) => [k, p.name])} />
        <p className="muted">Assumes {(PROFILES[input.profile].annualReturn * 100).toFixed(1)}% average return and {PROFILES[input.profile].volatility * 100}% volatility a year.</p>
        <Slider label="Starting amount" min={0} max={Math.max(20_000_000, startValue * 2)} step={50_000} value={input.start} onChange={set('start')} display={<Money value={input.start} style="compact" />} />
        <Slider label="Invested each month" min={0} max={500_000} step={1_000} value={input.monthly} onChange={set('monthly')} display={<Money value={input.monthly} style="compact" />} />
        <Slider label="Yearly increase" min={0} max={15} step={1} value={input.stepUp} onChange={set('stepUp')} display={`${input.stepUp}%`} />
        <Slider label="Years" min={1} max={40} step={1} value={input.years} onChange={set('years')} display={input.years} />
        <Slider label="Target" min={1_000_000} max={200_000_000} step={1_000_000} value={input.target} onChange={set('target')} display={<Money value={input.target} style="compact" />} />
      </Panel>

      <Panel className="hero-panel">
        <h2 className="hero-label">In {today + input.years}, the middle outcome is</h2>
        <p className="hero-figure"><Money value={end.p50} style="compact" /></p>
        <p>
          <strong>{Math.round(odds * 100)}%</strong> of simulated futures reach your target of {money.format(input.target, 'compact')}.
          {' '}You would have put in <Money value={end.contributed} style="compact" />.
        </p>
        <div className="legend forecast-legend">
          <span><i className="swatch" style={{ background: 'var(--series-1)' }} />Middle outcome</span>
          <span><i className="swatch" style={{ background: 'var(--series-1)', opacity: 0.3 }} />8 in 10 fall in this band</span>
          <span><i className="swatch" style={{ background: 'var(--series-2)' }} />Money put in</span>
        </div>
        <TrendChart data={rows} x="year" zero height={320}
          label={(y, long) => (long ? `Year ${y} (${today + y})` : `${today + y}`)}
          band={{ low: 'p10', high: 'p90', lowName: 'Weak market', highName: 'Strong market' }}
          series={[{ key: 'p50', name: 'Middle', color: 'var(--series-1)' }, { key: 'contributed', name: 'Put in', color: 'var(--series-2)', dashed: true }]}
          summary={`Projected value over ${input.years} years`} />
        <p className="fineprint">600 simulated paths before tax, fees and inflation. It shows the spread of outcomes, not a promise.</p>
      </Panel>
    </div>
  );
}

export function Forecast() {
  const resource = useResource('/summary');
  return (
    <>
      <PageHead title="Forecast" note="See where steady investing could take you, including the bad years." />
      <Loading resource={resource}>
        {({ portfolio, wealth, spending }) => {
          const surplus = spending.income && spending.average ? Math.max(0, spending.income - spending.average) : 25_000;
          const round = (n, step) => Math.round(n / step) * step;
          return <Projection startValue={round(portfolio.totals.value + wealth.liquid, 50_000)} suggested={Math.min(500_000, round(surplus * 0.6, 1000))} />;
        }}
      </Loading>
    </>
  );
}
