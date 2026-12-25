import { useState } from 'react';
import { ACCOUNT_KINDS } from '../../../shared/constants.js';
import { api } from '../lib/api.js';
import { useAction, useResource } from '../lib/context.jsx';
import { Money, useMoney } from '../lib/money.jsx';
import { Confirm, Dialog, Empty, Field, Form, Input, Loading, PageHead, Panel, Select } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

const KIND_OPTIONS = Object.fromEntries(Object.entries(ACCOUNT_KINDS).map(([k, v]) => [k, v.label]));

function AccountDialog({ account, onClose }) {
  const money = useMoney();
  const run = useAction();
  const [kind, setKind] = useState(account.kind ?? 'BANK');
  const owed = ACCOUNT_KINDS[kind].debt;
  const value = (n) => (n ? money.fromInr(n) : '');
  return (
    <Dialog title={account.id ? 'Update balance' : 'Add a balance'} onClose={onClose}>
      <Form submitLabel={account.id ? 'Save changes' : 'Add balance'} onCancel={onClose}
        onSubmit={async (data) => {
          const body = {
            name: data.name, kind, balance: money.toInr(data.balance),
            rate: owed ? data.rate : '', payment: owed && data.payment ? money.toInr(data.payment) : '',
          };
          if (await run(() => (account.id ? api.put(`/wealth/accounts/${account.id}`, body) : api.post('/wealth/accounts', body)), 'Balance saved')) onClose();
        }}>
        <Field label="Kind"><Select options={KIND_OPTIONS} value={kind} onChange={(e) => setKind(e.target.value)} /></Field>
        <Field label="Name"><Input name="name" required maxLength="80" defaultValue={account.name} /></Field>
        <Field label={`${owed ? 'Amount owed' : 'Current value'} (${money.symbol})`}>
          <Input name="balance" type="number" min="0" step="any" required autoFocus defaultValue={account.id ? money.fromInr(account.balance) : ''} />
        </Field>
        {owed && (
          <div className="form-row">
            <Field label="Interest, % a year"><Input name="rate" type="number" min="0" max="100" step="any" defaultValue={account.rate || ''} /></Field>
            <Field label={`Monthly repayment (${money.symbol})`}><Input name="payment" type="number" min="0" step="any" defaultValue={value(account.payment)} /></Field>
          </div>
        )}
      </Form>
    </Dialog>
  );
}

function Side({ title, rows, total, onEdit, onRemove, empty }) {
  return (
    <Panel title={title} action={<strong className="figure-small"><Money value={total} /></strong>}>
      {rows.length ? (
        <ul className="feed">
          {rows.map((a) => (
            <li key={a.id ?? a.name}>
              <span className="grow">
                {a.name}
                <span className="cell-sub block">
                  {a.note ?? ACCOUNT_KINDS[a.kind].label}{a.rate ? `, ${a.rate}% a year` : ''}
                </span>
              </span>
              <strong><Money value={a.balance} /></strong>
              {a.id && (
                <span className="row-actions">
                  <button className="btn btn-quiet btn-icon btn-small" aria-label={`Edit ${a.name}`} onClick={() => onEdit(a)}><Icon name="edit" size={15} /></button>
                  <button className="btn btn-quiet btn-icon btn-small" aria-label={`Delete ${a.name}`} onClick={() => onRemove(a)}><Icon name="trash" size={15} /></button>
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : <Empty title="Nothing here">{empty}</Empty>}
    </Panel>
  );
}

export function NetWorth() {
  const resource = useResource('/wealth');
  const run = useAction();
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  return (
    <>
      <PageHead title="Net worth" note="Everything you own, less everything you owe.">
        <button className="btn btn-primary" onClick={() => setEditing({})}><Icon name="plus" />Add balance</button>
      </PageHead>
      <Loading resource={resource}>
        {({ accounts, wealth }) => {
          const owned = accounts.filter((a) => !ACCOUNT_KINDS[a.kind].debt);
          if (wealth.investments > 0) owned.unshift({ name: 'Investments', note: 'Calculated from your trades', balance: wealth.investments });
          const owed = accounts.filter((a) => ACCOUNT_KINDS[a.kind].debt);
          return (
            <div className="stack">
              <Panel className="hero-panel">
                <h2 className="hero-label">Net worth today</h2>
                <p className="hero-figure"><Money value={wealth.netWorth} /></p>
                <div className="split-bar" aria-hidden="true">
                  <span style={{ flexGrow: wealth.assets || 1, background: 'var(--series-1)' }} />
                  {wealth.debts > 0 && <span style={{ flexGrow: wealth.debts, background: 'var(--series-2)' }} />}
                </div>
                <div className="legend">
                  <span><i className="swatch" style={{ background: 'var(--series-1)' }} />Owned <Money value={wealth.assets} style="compact" /></span>
                  <span><i className="swatch" style={{ background: 'var(--series-2)' }} />Owed <Money value={wealth.debts} style="compact" /></span>
                </div>
                {wealth.earmarked > 0 && (
                  <p className={wealth.uncovered > 0 && accounts.length ? 'note note-warn' : 'note'}>
                    <Money value={wealth.earmarked} style="compact" /> of your cash and deposits is set aside for goals.
                    Goal money is counted once, inside those balances.
                    {accounts.length > 0 && wealth.uncovered > 0 && <> Your goals claim <Money value={wealth.uncovered} style="compact" /> more than you hold, so check the balances or the goals.</>}
                  </p>
                )}
              </Panel>
              <div className="grid-2">
                <Side title="What you own" rows={owned} total={wealth.assets} onEdit={setEditing} onRemove={setRemoving} empty="Add bank accounts, deposits or property." />
                <Side title="What you owe" rows={owed} total={wealth.debts} onEdit={setEditing} onRemove={setRemoving} empty="No cards or loans recorded." />
              </div>
              <p className="fineprint">Balances change only when you update them. Recording an expense does not move a bank balance.</p>
            </div>
          );
        }}
      </Loading>
      {editing && <AccountDialog account={editing} onClose={() => setEditing(null)} />}
      {removing && <Confirm title="Delete this balance?" message={`${removing.name} will leave your net worth.`} confirmLabel="Delete balance"
        onClose={() => setRemoving(null)} onConfirm={() => run(() => api.delete(`/wealth/accounts/${removing.id}`), 'Balance deleted')} />}
    </>
  );
}
