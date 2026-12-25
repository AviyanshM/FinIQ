import { useState } from 'react';
import { GOAL_CATEGORIES } from '../../../shared/constants.js';
import { toDay } from '../../../shared/dates.js';
import { goalPlan } from '../../../shared/planning.js';
import { api } from '../lib/api.js';
import { useAction, useApp, useResource } from '../lib/context.jsx';
import { useAddParam } from '../lib/hooks.js';
import { Money, fullDay, useMoney } from '../lib/money.jsx';
import { Confirm, Dialog, Empty, Field, Form, Input, Loading, PageHead, Panel, Segmented, Select } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

function GoalDialog({ goal, onClose }) {
  const money = useMoney();
  const { refresh, toast } = useApp();
  const amount = (v) => (v ? money.fromInr(v) : '');
  return (
    <Dialog title={goal.id ? 'Edit goal' : 'Create a goal'} onClose={onClose}>
      <Form submitLabel={goal.id ? 'Save changes' : 'Create goal'} onCancel={onClose}
        onSubmit={async (data) => {
          const body = { ...data, target: money.toInr(data.target) };
          if (data.saved !== undefined) body.saved = money.toInr(data.saved || 0);
          if (goal.id && Number(data.target) === amount(goal.target)) delete body.target;
          await (goal.id ? api.put(`/goals/${goal.id}`, body) : api.post('/goals', body));
          refresh();
          toast(goal.id ? 'Changes saved' : 'Goal created');
          onClose();
        }}>
        <Field label="What are you saving for?"><Input name="title" required maxLength="80" defaultValue={goal.title} autoFocus /></Field>
        <div className="form-row">
          <Field label="Category"><Select name="category" options={GOAL_CATEGORIES} defaultValue={goal.category ?? 'EMERGENCY_FUND'} /></Field>
          <Field label="Target date" hint="Optional"><Input name="targetDay" type="date" defaultValue={goal.targetDay ?? ''} /></Field>
        </div>
        <div className="form-row">
          <Field label={`Target (${money.symbol})`}><Input name="target" type="number" min="0" step="any" required defaultValue={amount(goal.target)} /></Field>
          {!goal.id && <Field label={`Already saved (${money.symbol})`} hint="Optional"><Input name="saved" type="number" min="0" step="any" /></Field>}
        </div>
      </Form>
    </Dialog>
  );
}

function FundsDialog({ goal, onClose }) {
  const money = useMoney();
  const run = useAction();
  const [direction, setDirection] = useState('add');
  return (
    <Dialog title={goal.title} onClose={onClose}>
      <Form submitLabel={direction === 'add' ? 'Add money' : 'Withdraw money'} onCancel={onClose}
        onSubmit={async (data) => {
          const amount = money.toInr(data.amount) * (direction === 'add' ? 1 : -1);
          if (await run(() => api.post(`/goals/${goal.id}/funds`, { amount }), direction === 'add' ? 'Money added' : 'Money withdrawn')) onClose();
        }}>
        <Segmented label="Direction" options={[['add', 'Add'], ['withdraw', 'Withdraw']]} value={direction} onChange={setDirection} />
        <Field label={`Amount (${money.symbol})`} hint={`Saved so far: ${money.format(goal.saved)}`}>
          <Input name="amount" type="number" min="0.01" step="any" required autoFocus />
        </Field>
      </Form>
    </Dialog>
  );
}

function Dial({ value }) {
  const r = 30;
  const length = 2 * Math.PI * r;
  return (
    <svg className="dial" width="76" height="76" viewBox="0 0 76 76" role="img" aria-label={`${Math.round(value)}% funded`}>
      <circle cx="38" cy="38" r={r} fill="none" stroke="var(--sunken)" strokeWidth="7" />
      <circle cx="38" cy="38" r={r} fill="none" stroke={value >= 100 ? 'var(--good)' : 'var(--accent)'} strokeWidth="7" strokeLinecap="round"
        strokeDasharray={length} strokeDashoffset={length * (1 - value / 100)} transform="rotate(-90 38 38)" />
      <text x="38" y="43" textAnchor="middle">{Math.floor(value)}%</text>
    </svg>
  );
}

export function Goals() {
  const resource = useResource('/goals');
  const run = useAction();
  const [adding, setAdding] = useAddParam();
  const [editing, setEditing] = useState(null);
  const [funding, setFunding] = useState(null);
  const [removing, setRemoving] = useState(null);
  const today = toDay();

  return (
    <>
      <PageHead title="Goals" note="Give your savings a purpose and a date.">
        <button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" />New goal</button>
      </PageHead>
      <Loading resource={resource}>
        {(goals) => !goals.length ? (
          <Panel><Empty title="No goals yet" action={<button className="btn btn-primary" onClick={() => setAdding(true)}>Create a goal</button>}>
            Set a target and FinIQ tells you what to put aside each month.
          </Empty></Panel>
        ) : (
          <div className="grid-cards">
            {goals.map((g) => {
              const plan = goalPlan(g, today);
              return (
                <Panel key={g.id} className="goal-card">
                  <div className="goal-top">
                    <Dial value={plan.progress} />
                    <div>
                      <h2>{g.title}</h2>
                      <p className="muted">{GOAL_CATEGORIES[g.category]}{g.targetDay ? `, by ${fullDay(g.targetDay)}` : ''}</p>
                    </div>
                  </div>
                  <p className="figure"><Money value={g.saved} /> <span className="muted">of <Money value={g.target} /></span></p>
                  <p className="goal-advice">
                    {!plan.remaining ? <span className="good">Fully funded.</span>
                      : plan.overdue ? <span className="bad">Past its date with <Money value={plan.remaining} /> to go.</span>
                      : plan.monthly ? <>Set aside <strong><Money value={plan.monthly} /></strong> a month to arrive on time.</>
                      : plan.daysLeft === 0 ? <><Money value={plan.remaining} /> to go, due today.</>
                      : <><Money value={plan.remaining} /> to go. Add a date to get a monthly figure.</>}
                  </p>
                  <div className="goal-actions">
                    <button className="btn btn-small btn-primary" onClick={() => setFunding(g)}>Move money</button>
                    <button className="btn btn-quiet btn-icon btn-small" aria-label={`Edit ${g.title}`} onClick={() => setEditing(g)}><Icon name="edit" size={15} /></button>
                    <button className="btn btn-quiet btn-icon btn-small" aria-label={`Delete ${g.title}`} onClick={() => setRemoving(g)}><Icon name="trash" size={15} /></button>
                  </div>
                </Panel>
              );
            })}
          </div>
        )}
      </Loading>
      {(adding || editing) && <GoalDialog goal={editing ?? {}} onClose={() => { setAdding(false); setEditing(null); }} />}
      {funding && <FundsDialog goal={funding} onClose={() => setFunding(null)} />}
      {removing && <Confirm title="Delete this goal?" message={`“${removing.title}” and its saved amount will be removed.`} confirmLabel="Delete goal"
        onClose={() => setRemoving(null)} onConfirm={() => run(() => api.delete(`/goals/${removing.id}`), 'Goal deleted')} />}
    </>
  );
}
