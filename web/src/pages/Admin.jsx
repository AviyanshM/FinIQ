import { useDeferredValue, useState } from 'react';
import { api } from '../lib/api.js';
import { useAction, useApp, useResource } from '../lib/context.jsx';
import { fullDay, shortDay } from '../lib/money.jsx';
import { Confirm, Empty, Loading, PageHead, Panel } from '../components/ui.jsx';

function Signups({ data }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  const total = data.reduce((s, d) => s + d.count, 0);
  return (
    <Panel title="Signups" note={`${total} in the last 30 days`}>
      <div className="signups" role="img" aria-label={`${total} signups in the last 30 days`}>
        {data.map((d) => <i key={d.day} title={`${shortDay(d.day)}: ${d.count}`} style={{ height: `${(d.count / max) * 100}%` }} />)}
      </div>
      <div className="signups-axis"><span>{shortDay(data[0].day)}</span><span>{shortDay(data.at(-1).day)}</span></div>
    </Panel>
  );
}

function Users() {
  const { user: me } = useApp();
  const run = useAction();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState(null);
  const query = useDeferredValue(q);
  const resource = useResource(`/admin/users?page=${page}&q=${encodeURIComponent(query)}`);

  const update = (u, body, message) => run(() => api.patch(`/admin/users/${u.id}`, body), message);

  return (
    <Panel title="Accounts" note="You can see record counts, never amounts."
      action={<input className="input filter" placeholder="Search name or email" aria-label="Search accounts" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />}>
      <Loading resource={resource}>
        {({ users, total, pageSize }) => !users.length ? <Empty title="No accounts match">Try a different search.</Empty> : (
          <>
            <div className="table-wrap">
              <table className="users-table">
                <thead><tr><th>Person</th><th>Status</th><th className="num">Records</th><th>Last sign-in</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td><div className="cell-title">{u.name} {u.role === 'ADMIN' && <span className="tag">Admin</span>}</div><div className="cell-sub">{u.email}</div></td>
                      <td><span className={`tag ${u.status === 'ACTIVE' ? 'tag-good' : 'tag-bad'}`}>{u.status === 'ACTIVE' ? 'Active' : 'Suspended'}</span></td>
                      <td className="num">{u.trades + u.expenses + u.goals}</td>
                      <td>{u.lastLoginAt ? fullDay(u.lastLoginAt) : 'Never'}</td>
                      <td className="num">
                        {u.id === me.id ? <span className="muted">You</span> : (
                          <>
                            <button className="btn btn-small" onClick={() => update(u, { role: u.role === 'ADMIN' ? 'USER' : 'ADMIN' }, 'Role updated')}>{u.role === 'ADMIN' ? 'Remove admin' : 'Make admin'}</button>{' '}
                            <button className="btn btn-small" onClick={() => update(u, { status: u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' }, 'Status updated')}>{u.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}</button>{' '}
                            <button className="btn btn-small btn-danger" onClick={() => setConfirm(u)}>Delete</button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pager">
              <span className="muted">{total} accounts</span>
              <button className="btn btn-small" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <button className="btn btn-small" disabled={page * pageSize >= total} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          </>
        )}
      </Loading>
      {confirm && <Confirm title="Delete this account?" message={`${confirm.email} and all their records will be removed permanently.`} confirmLabel="Delete account"
        onClose={() => setConfirm(null)} onConfirm={() => run(() => api.delete(`/admin/users/${confirm.id}`), 'Account deleted')} />}
    </Panel>
  );
}

export function Admin() {
  const resource = useResource('/admin/stats');
  return (
    <>
      <PageHead title="Admin" note="Who is using this server." />
      <div className="stack">
        <Loading resource={resource}>
          {(s) => (
            <>
              <dl className="stat-row">
                <div><dt>Accounts</dt><dd>{s.users}</dd></div>
                <div><dt>Active in 30 days</dt><dd>{s.active}</dd></div>
                <div><dt>Suspended</dt><dd>{s.suspended}</dd></div>
                <div><dt>Records</dt><dd>{s.trades + s.expenses + s.goals}</dd></div>
              </dl>
              <Signups data={s.signups} />
            </>
          )}
        </Loading>
        <Users />
      </div>
    </>
  );
}
