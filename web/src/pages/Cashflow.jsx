import { useRef, useState } from 'react';
import { EXPENSE_CATEGORIES, RECURRING_KINDS } from '../../../shared/constants.js';
import { parseCsv, toCsv } from '../../../shared/csv.js';
import { addMonths, monthOf, toDay } from '../../../shared/dates.js';
import { api, download } from '../lib/api.js';
import { useAction, useApp, useResource } from '../lib/context.jsx';
import { useAddParam } from '../lib/hooks.js';
import { Money, monthName, shortDay, useMoney } from '../lib/money.jsx';
import { Confirm, Dialog, Empty, Field, Form, Input, Loading, Meter, PageHead, Panel, Select } from '../components/ui.jsx';
import { Columns } from '../components/charts.jsx';
import { Icon } from '../components/icons.jsx';

function ExpenseDialog({ expense, onClose }) {
  const money = useMoney();
  const { refresh, toast } = useApp();
  return (
    <Dialog title={expense.id ? 'Edit expense' : 'Add expense'} onClose={onClose}>
      <Form submitLabel={expense.id ? 'Save changes' : 'Add expense'} onCancel={onClose}
        onSubmit={async (data) => {
          const body = { ...data, amount: money.toInr(data.amount) };
          // Leave an untouched amount alone so currency rounding cannot drift it.
          if (expense.id && Number(data.amount) === money.fromInr(expense.amount)) delete body.amount;
          await (expense.id ? api.put(`/cashflow/${expense.id}`, body) : api.post('/cashflow', body));
          refresh();
          toast(expense.id ? 'Changes saved' : 'Expense added');
          onClose();
        }}>
        <Field label={`Amount (${money.symbol})`}>
          <Input name="amount" type="number" min="0" step="any" required autoFocus defaultValue={expense.amount ? money.fromInr(expense.amount) : ''} />
        </Field>
        <Field label="Description"><Input name="description" required maxLength="120" defaultValue={expense.description} /></Field>
        <div className="form-row">
          <Field label="Category"><Select name="category" options={EXPENSE_CATEGORIES} defaultValue={expense.category ?? 'FOOD'} /></Field>
          <Field label="Date"><Input name="day" type="date" defaultValue={expense.day ?? toDay()} required /></Field>
        </div>
      </Form>
    </Dialog>
  );
}

function BudgetDialog({ category, current, onClose }) {
  const money = useMoney();
  const run = useAction();
  return (
    <Dialog title={`${EXPENSE_CATEGORIES[category]} budget`} onClose={onClose}>
      <Form submitLabel="Save budget" onCancel={onClose}
        onSubmit={async (data) => {
          await run(() => api.put(`/cashflow/budgets/${category}`, { amount: money.toInr(data.amount || 0) }), 'Budget saved');
          onClose();
        }}>
        <Field label={`Monthly limit (${money.symbol})`} hint="Leave empty or zero to remove the budget.">
          <Input name="amount" type="number" min="0" step="any" autoFocus defaultValue={current ? money.fromInr(current) : ''} />
        </Field>
      </Form>
    </Dialog>
  );
}

function IncomeDialog({ onClose }) {
  const money = useMoney();
  const run = useAction();
  return (
    <Dialog title="Add income" onClose={onClose}>
      <Form submitLabel="Add income" onCancel={onClose}
        onSubmit={async (data) => {
          if (await run(() => api.post('/cashflow/incomes', { ...data, amount: money.toInr(data.amount) }), 'Income added')) onClose();
        }}>
        <Field label={`Amount (${money.symbol})`}><Input name="amount" type="number" min="0" step="any" required autoFocus /></Field>
        <div className="form-row">
          <Field label="From"><Input name="source" required maxLength="80" placeholder="Salary" /></Field>
          <Field label="Date"><Input name="day" type="date" defaultValue={toDay()} required /></Field>
        </div>
      </Form>
    </Dialog>
  );
}

function RepeatDialog({ onClose }) {
  const money = useMoney();
  const run = useAction();
  const [kind, setKind] = useState('EXPENSE');
  const instruments = useResource('/portfolio/instruments').data ?? [];
  const choices = Object.fromEntries(instruments.map((i) => [i.symbol, `${i.name} (${i.symbol})`]));
  return (
    <Dialog title="Add something that repeats monthly" onClose={onClose}>
      <Form submitLabel="Save schedule" onCancel={onClose}
        onSubmit={async (data) => {
          if (await run(() => api.post('/cashflow/recurring', { ...data, kind, amount: money.toInr(data.amount) }), 'Schedule saved')) onClose();
        }}>
        <Field label="What repeats"><Select options={RECURRING_KINDS} value={kind} onChange={(e) => setKind(e.target.value)} /></Field>
        {kind === 'INVEST' && <Field label="Invest in" hint="Buys at the latest price on the day."><Select name="symbol" options={choices} /></Field>}
        {kind === 'EXPENSE' && <Field label="Category"><Select name="category" options={EXPENSE_CATEGORIES} defaultValue="HOUSING" /></Field>}
        <div className="form-row">
          <Field label="Label"><Input name="label" required maxLength="80" /></Field>
          <Field label={`Amount (${money.symbol})`}><Input name="amount" type="number" min="0" step="any" required /></Field>
          <Field label="First date"><Input name="start" type="date" defaultValue={toDay()} required /></Field>
        </div>
      </Form>
    </Dialog>
  );
}

/** Reads date, category, description and amount columns in any order. */
function readImport(text, toInr) {
  const [header, ...rows] = parseCsv(text);
  const columns = header?.map((h) => h.trim().toLowerCase()) ?? [];
  const at = Object.fromEntries(['date', 'category', 'description', 'amount'].map((k) => [k, columns.indexOf(k)]));
  if (at.date < 0 || at.amount < 0 || at.description < 0) throw new Error('The CSV needs date, description and amount columns.');
  const categories = Object.fromEntries(Object.entries(EXPENSE_CATEGORIES).flatMap(([k, v]) => [[k.toLowerCase(), k], [v.toLowerCase(), k]]));
  return rows.map((r) => ({
    day: r[at.date]?.trim(),
    description: r[at.description]?.trim(),
    amount: toInr(r[at.amount]?.replace(/[^\d.]/g, '')),
    category: categories[r[at.category]?.trim().toLowerCase()] ?? 'OTHER',
  }));
}

export function Cashflow() {
  const money = useMoney();
  const run = useAction();
  const { toast } = useApp();
  const thisMonth = monthOf(toDay());
  const [month, setMonth] = useState(thisMonth);
  const [adding, setAdding] = useAddParam();
  const [editing, setEditing] = useState(null);
  const [budgeting, setBudgeting] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [earning, setEarning] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [search, setSearch] = useState('');
  const file = useRef(null);
  const resource = useResource(`/cashflow?month=${month}`);

  const importFile = async (event) => {
    const [chosen] = event.target.files;
    event.target.value = '';
    if (!chosen) return;
    try {
      const rows = readImport(await chosen.text(), money.toInr);
      await run(() => api.post('/cashflow/import', { rows }), `Imported ${rows.length} expenses`);
    } catch (error) {
      toast(error.message, 'error');
    }
  };
  const exportAll = () => run(async () => {
    const rows = await api.get('/cashflow/all');
    download('finiq-expenses.csv', toCsv([['date', 'category', 'description', 'amount'],
      ...rows.map((r) => [r.day, EXPENSE_CATEGORIES[r.category], r.description, money.fromInr(r.amount)])]), 'text/csv');
  });

  return (
    <>
      <PageHead title="Cashflow" note="What you spend, against what you planned.">
        <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={importFile} />
        <button className="btn" onClick={() => file.current.click()} title="Columns: date, category, description, amount"><Icon name="upload" />Import CSV</button>
        <button className="btn" onClick={exportAll}><Icon name="download" />Export</button>
        <button className="btn" onClick={() => setScheduling(true)}>Add repeating</button>
        <button className="btn" onClick={() => setEarning(true)}>Add income</button>
        <button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" />Add expense</button>
      </PageHead>

      <div className="month-switch">
        <button className="btn btn-icon" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month"><Icon name="left" /></button>
        <h2 aria-live="polite">{monthName(month, true)}</h2>
        <button className="btn btn-icon" onClick={() => setMonth(addMonths(month, 1))} disabled={month >= thisMonth} aria-label="Next month"><Icon name="right" /></button>
      </div>

      <Loading resource={resource}>
        {({ expenses, budgets, trend, income, incomes, recurring }) => {
          const totals = {};
          for (const e of expenses) totals[e.category] = (totals[e.category] ?? 0) + e.amount;
          const spent = expenses.reduce((s, e) => s + e.amount, 0);
          const categories = Object.keys(EXPENSE_CATEGORIES).sort((a, b) => (totals[b] ?? 0) - (totals[a] ?? 0));
          const shown = expenses.filter((e) => `${e.description} ${EXPENSE_CATEGORIES[e.category]}`.toLowerCase().includes(search.toLowerCase()));
          return (
            <div className="stack">
              <dl className="stat-row">
                <div><dt>Spent</dt><dd><Money value={spent} /></dd></div>
                <div><dt title="Average of recorded income over the last three months, otherwise your estimate in Settings">Monthly income</dt><dd>{income ? <Money value={income} /> : 'Not set'}</dd></div>
                <div><dt>Left over</dt><dd className={income && income < spent ? 'bad' : ''}>{income ? <Money value={income - spent} /> : '–'}</dd></div>
                <div><dt>Transactions</dt><dd>{expenses.length}</dd></div>
              </dl>
              <div className="grid-2">
                <Panel title="Twelve months" note="Select a month to open it.">
                  <Columns data={trend} selected={month} onSelect={setMonth} label={monthName} height={230} summary="Monthly spending" />
                </Panel>
                <Panel title="Budgets" note="Select a category to set its limit.">
                  <ul className="budgets">
                    {categories.map((key) => (
                      <li key={key}>
                        <button onClick={() => setBudgeting(key)}>
                          <span>{EXPENSE_CATEGORIES[key]}</span>
                          <span className="muted">
                            <Money value={totals[key] ?? 0} />{budgets[key] ? <> of <Money value={budgets[key]} /></> : ''}
                            {budgets[key] && totals[key] > budgets[key] && <span className="tag tag-bad">Over</span>}
                          </span>
                        </button>
                        {budgets[key] && <Meter label={`${EXPENSE_CATEGORIES[key]} budget used`} value={((totals[key] ?? 0) / budgets[key]) * 100} over={totals[key] > budgets[key]} />}
                      </li>
                    ))}
                  </ul>
                </Panel>
              </div>
              <div className="grid-2">
                <Panel title="Income this month" note="Recorded income replaces the estimate in Settings.">
                  {incomes.length ? (
                    <ul className="feed">
                      {incomes.map((i) => (
                        <li key={i.id}>
                          <span>{i.source}<span className="cell-sub block">{shortDay(i.day)}</span></span>
                          <strong><Money value={i.amount} /></strong>
                          <button className="btn btn-quiet btn-icon btn-small" aria-label={`Delete income ${i.source}`}
                            onClick={() => run(() => api.delete(`/cashflow/incomes/${i.id}`), 'Income deleted')}><Icon name="trash" size={15} /></button>
                        </li>
                      ))}
                    </ul>
                  ) : <Empty title="No income recorded" action={<button className="btn" onClick={() => setEarning(true)}>Add income</button>}>Salary, freelance work, interest or anything else coming in.</Empty>}
                </Panel>
                <Panel title="Repeating" note="Entered for you on the day each one falls due.">
                  {recurring.length ? (
                    <ul className="feed">
                      {recurring.map((r) => (
                        <li key={r.id}>
                          <span>{r.label}<span className="cell-sub block">{RECURRING_KINDS[r.kind]}{r.symbol ? ` in ${r.symbol}` : ''}, next on {shortDay(r.nextDay)}</span></span>
                          <strong><Money value={r.amount} /></strong>
                          <button className="btn btn-quiet btn-icon btn-small" aria-label={`Stop repeating ${r.label}`}
                            onClick={() => run(() => api.delete(`/cashflow/recurring/${r.id}`), 'Stopped. Past entries are kept.')}><Icon name="trash" size={15} /></button>
                        </li>
                      ))}
                    </ul>
                  ) : <Empty title="Nothing repeats yet" action={<button className="btn" onClick={() => setScheduling(true)}>Add repeating</button>}>Rent, salary and monthly investments can record themselves.</Empty>}
                </Panel>
              </div>
              <Panel title="Transactions" action={<input className="input filter" placeholder="Search" aria-label="Search transactions" value={search} onChange={(e) => setSearch(e.target.value)} />}>
                {!shown.length ? (
                  <Empty title={search ? 'No matches' : 'Nothing recorded'}>{search ? 'Try a different word.' : 'Add an expense or import a CSV for this month.'}</Empty>
                ) : (
                  <div className="table-wrap">
                    <table className="expenses-table">
                      <thead><tr><th>Date</th><th>Description</th><th>Category</th><th className="num">Amount</th><th><span className="sr-only">Actions</span></th></tr></thead>
                      <tbody>
                        {shown.map((e) => (
                          <tr key={e.id}>
                            <td>{shortDay(e.day)}</td>
                            <td className="cell-title">{e.description}</td>
                            <td><span className="tag">{EXPENSE_CATEGORIES[e.category]}</span></td>
                            <td className="num"><Money value={e.amount} /></td>
                            <td className="num">
                              <button className="btn btn-quiet btn-icon btn-small" aria-label={`Edit ${e.description}`} onClick={() => setEditing(e)}><Icon name="edit" size={15} /></button>
                              <button className="btn btn-quiet btn-icon btn-small" aria-label={`Delete ${e.description}`} onClick={() => setRemoving(e)}><Icon name="trash" size={15} /></button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
              {budgeting && <BudgetDialog category={budgeting} current={budgets[budgeting]} onClose={() => setBudgeting(null)} />}
            </div>
          );
        }}
      </Loading>
      {earning && <IncomeDialog onClose={() => setEarning(false)} />}
      {scheduling && <RepeatDialog onClose={() => setScheduling(false)} />}
      {(adding || editing) && <ExpenseDialog expense={editing ?? {}} onClose={() => { setAdding(false); setEditing(null); }} />}
      {removing && <Confirm title="Delete this expense?" message={`${removing.description}, ${money.format(removing.amount)}.`} confirmLabel="Delete expense"
        onClose={() => setRemoving(null)} onConfirm={() => run(() => api.delete(`/cashflow/${removing.id}`), 'Expense deleted')} />}
    </>
  );
}
