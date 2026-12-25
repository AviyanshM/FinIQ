import { useState } from 'react';
import { CURRENCIES } from '../../../shared/constants.js';
import { api, download, setToken } from '../lib/api.js';
import { useApp } from '../lib/context.jsx';
import { useMoney } from '../lib/money.jsx';
import { Dialog, Field, Form, Input, PageHead, Panel, Segmented, Select, ThemePicker } from '../components/ui.jsx';

export function Settings() {
  const { user, setUser, toast, privacy, setPrivacy, refresh, signOut } = useApp();
  const money = useMoney();
  const [deleting, setDeleting] = useState(false);
  const [passwordKey, setPasswordKey] = useState(0);

  const save = async (data) => {
    const body = { ...data };
    if (body.monthlyIncome !== undefined) {
      // The income field was filled in the currency shown before this save.
      body.monthlyIncome = body.monthlyIncome === '' ? '' : money.toInr(body.monthlyIncome);
    }
    setUser(await api.patch('/account', body));
    refresh();
    toast('Settings saved');
  };

  return (
    <>
      <PageHead title="Settings" />
      <div className="settings">
        <Panel title="Appearance">
          <div className="setting"><div><h3>Theme</h3><p className="muted">System follows your device.</p></div><ThemePicker /></div>
          <div className="setting">
            <div><h3>Amounts</h3><p className="muted">Hide them when someone is looking over your shoulder.</p></div>
            <Segmented label="Amounts" options={[[false, 'Shown'], [true, 'Hidden']]} value={privacy} onChange={setPrivacy} />
          </div>
        </Panel>

        <Panel title="Profile">
          <Form key={user.currency} submitLabel="Save settings" onSubmit={save}>
            <div className="form-row">
              <Field label="Name"><Input name="name" required defaultValue={user.name} /></Field>
              <Field label="Email"><Input value={user.email} disabled /></Field>
            </div>
            <div className="form-row">
              <Field label={`Monthly income (${money.symbol})`} hint="Used for savings rate and health score.">
                <Input name="monthlyIncome" type="number" min="0" step="any" defaultValue={user.monthlyIncome ? money.fromInr(user.monthlyIncome) : ''} />
              </Field>
              <Field label="Display currency" hint="Converted at fixed, indicative rates.">
                <Select name="currency" defaultValue={user.currency} options={Object.fromEntries(Object.entries(CURRENCIES).map(([k, c]) => [k, `${k}, ${c.label}`]))} />
              </Field>
              <Field label="Alert on daily moves of (%)"><Input name="moveThreshold" type="number" min="0.5" max="50" step="0.5" defaultValue={user.moveThreshold} required /></Field>
            </div>
          </Form>
        </Panel>

        <Panel title="Password" note="Changing it signs out your other devices.">
          <Form key={passwordKey} submitLabel="Change password"
            onSubmit={async (data) => {
              const session = await api.put('/account/password', data);
              setToken(session.token);
              setPasswordKey((k) => k + 1);
              toast('Password changed');
            }}>
            <div className="form-row">
              <Field label="Current password"><Input name="current" type="password" autoComplete="current-password" required /></Field>
              <Field label="New password" hint="At least 10 characters."><Input name="next" type="password" autoComplete="new-password" minLength="10" required /></Field>
            </div>
          </Form>
        </Panel>

        <Panel title="Your data">
          <div className="setting">
            <div><h3>Export everything</h3><p className="muted">Trades, expenses, budgets and goals as one JSON file.</p></div>
            <button className="btn" onClick={async () => download('finiq-export.json', JSON.stringify(await api.get('/account/export'), null, 2), 'application/json')}>Download</button>
          </div>
          <div className="setting">
            <div><h3>Delete account</h3><p className="muted">Removes your account and everything in it.</p></div>
            <button className="btn btn-danger" onClick={() => setDeleting(true)}>Delete account</button>
          </div>
        </Panel>
      </div>
      {deleting && (
        <Dialog title="Delete your account?" onClose={() => setDeleting(false)}>
          <Form submitLabel="Delete permanently" onCancel={() => setDeleting(false)}
            onSubmit={async (data) => { await api.post('/account/delete', data); toast('Account deleted'); signOut(); }}>
            <Field label="Enter your password to confirm" hint="This cannot be undone."><Input name="password" type="password" required autoFocus /></Field>
          </Form>
        </Dialog>
      )}
    </>
  );
}
