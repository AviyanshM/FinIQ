import { useState } from 'react';
import { emi, payoff, sipValue } from '../../../shared/calculators.js';
import { ACCOUNT_KINDS } from '../../../shared/constants.js';
import { useResource } from '../lib/context.jsx';
import { Money, useMoney } from '../lib/money.jsx';
import { Empty, Field, Input, Loading, PageHead, Panel, Segmented } from '../components/ui.jsx';
import { Link } from '../lib/router.jsx';

/** Number inputs with defaults; values are numbers, amounts in INR. */
function useInputs(defaults) {
  const money = useMoney();
  const [values, setValues] = useState(defaults);
  const field = (key, label, isMoney = false) => (
    <Field label={isMoney ? `${label} (${money.symbol})` : label}>
      <Input type="number" min="0" step="any" value={isMoney ? +money.fromInr(values[key]).toFixed(0) : values[key]}
        onChange={(e) => setValues((v) => ({ ...v, [key]: isMoney ? money.toInr(e.target.value) : Number(e.target.value) }))} />
    </Field>
  );
  return [values, field];
}

const Result = ({ label, children, note }) => (
  <div className="result" aria-live="polite">
    <p className="hero-label">{label}</p>
    <p className="hero-figure">{children}</p>
    {note && <p className="muted">{note}</p>}
  </div>
);

function Loan() {
  const [v, field] = useInputs({ amount: 3_000_000, rate: 8.5, years: 20 });
  const months = Math.max(1, Math.round(v.years * 12));
  const monthly = emi(v.amount, v.rate, months);
  return (
    <>
      <div className="form">{field('amount', 'Loan amount', true)}{field('rate', 'Interest, % a year')}{field('years', 'Years')}</div>
      <Result label="Monthly instalment" note={<>Total interest <Money value={monthly * months - v.amount} /></>}><Money value={monthly} /></Result>
    </>
  );
}

function Sip() {
  const [v, field] = useInputs({ monthly: 10_000, rate: 11, years: 15 });
  const total = sipValue(v.monthly, v.rate, v.years);
  return (
    <>
      <div className="form">{field('monthly', 'Invested each month', true)}{field('rate', 'Expected return, % a year')}{field('years', 'Years')}</div>
      <Result label="Could grow to" note={<>You put in <Money value={v.monthly * 12 * v.years} style="compact" />. Returns are not guaranteed.</>}><Money value={total} style="compact" /></Result>
    </>
  );
}

function Inflation() {
  const [v, field] = useInputs({ amount: 100_000, rate: 6, years: 10 });
  const later = v.amount * (1 + v.rate / 100) ** v.years;
  return (
    <>
      <div className="form">{field('amount', 'Cost today', true)}{field('rate', 'Inflation, % a year')}{field('years', 'Years from now')}</div>
      <Result label={`In ${v.years} years it may cost`} note={<>Money left idle would buy only {Math.round((v.amount / later) * 100)}% as much.</>}><Money value={later} style="compact" /></Result>
    </>
  );
}

function Independence() {
  const [v, field] = useInputs({ spending: 60_000, rate: 3.5 });
  const needed = v.rate > 0 ? (v.spending * 12) / (v.rate / 100) : 0;
  return (
    <>
      <div className="form">{field('spending', 'Monthly spending', true)}{field('rate', 'Yearly withdrawal, %')}</div>
      <Result label="To live on your investments you might need" note="In today's money. A lower withdrawal rate is safer over a long retirement."><Money value={needed} style="compact" /></Result>
    </>
  );
}

function Fees() {
  const [v, field] = useInputs({ monthly: 10_000, rate: 11, years: 20, low: 0.1, high: 1.5 });
  const low = sipValue(v.monthly, v.rate - v.low, v.years);
  const high = sipValue(v.monthly, v.rate - v.high, v.years);
  return (
    <>
      <div className="form">
        {field('monthly', 'Invested each month', true)}{field('rate', 'Return before fees, %')}{field('years', 'Years')}
        <div className="form-row">{field('low', 'Lower fee, % a year')}{field('high', 'Higher fee, % a year')}</div>
      </div>
      <Result label="The higher fee costs you" note={<><Money value={low} style="compact" /> against <Money value={high} style="compact" />.</>}><Money value={low - high} style="compact" /></Result>
    </>
  );
}

function PayoffForm({ debts }) {
  const money = useMoney();
  const [v, field] = useInputs({ extra: 5000 });
  const results = ['avalanche', 'snowball'].map((method) => payoff(debts, v.extra, method));
  const describe = (r) => (r ? `${Math.floor(r.months / 12)} years ${r.months % 12} months, ${money.format(r.interest)} interest` : 'Never cleared at this rate of payment');
  return (
    <>
      <div className="form">
        {field('extra', 'Extra you can pay each month', true)}
        <ul className="feed">
          {debts.map((d) => (
            <li key={d.id}><span className="grow">{d.name}<span className="cell-sub block">{d.rate}% a year, paying <Money value={d.payment} /></span></span><strong><Money value={d.balance} /></strong></li>
          ))}
        </ul>
      </div>
      <div className="result" aria-live="polite">
        <p><strong>Highest interest first</strong><span className="muted block">{describe(results[0])}</span></p>
        <p><strong>Smallest balance first</strong><span className="muted block">{describe(results[1])}</span></p>
        <p className="muted">The first costs less. The second clears individual debts sooner, which some people find easier to stick with.</p>
      </div>
    </>
  );
}

function Payoff() {
  const resource = useResource('/wealth');
  return (
    <Loading resource={resource}>
      {({ accounts }) => {
        const debts = accounts.filter((a) => ACCOUNT_KINDS[a.kind].debt && a.balance > 0);
        return debts.length ? <PayoffForm debts={debts} /> : (
          <Empty title="No debts recorded" action={<Link className="btn" to="/networth">Add a card or loan</Link>}>This plans a payoff order for the debts in your net worth.</Empty>
        );
      }}
    </Loading>
  );
}

const TOOLS = { loan: ['Loan EMI', Loan], payoff: ['Debt payoff', Payoff], sip: ['SIP', Sip], fees: ['Fee cost', Fees], inflation: ['Inflation', Inflation], freedom: ['Independence', Independence] };

export function Calculators() {
  const [tool, setTool] = useState('loan');
  const Tool = TOOLS[tool][1];
  return (
    <>
      <PageHead title="Calculators" note="Quick sums for big decisions." />
      <div className="stack">
        <div className="scroller"><Segmented label="Calculator" options={Object.entries(TOOLS).map(([k, [name]]) => [k, name])} value={tool} onChange={setTool} /></div>
        <Panel title={TOOLS[tool][0]}><div className="calculator"><Tool key={tool} /></div></Panel>
      </div>
    </>
  );
}
