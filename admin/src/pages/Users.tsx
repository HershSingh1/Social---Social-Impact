import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { peopleApi } from '../api';
import { Badge, ConfirmButton, DataState, ErrorBanner, KeyValues, MoreFields, PageHead, Pager, Table, TextField, errorText, useDebounced } from '../components/ui';
import { b, n, rec, rows, s, when } from '../lib/json';

const SIZE = 25;

export function Users() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const q = useDebounced(search.trim());
  const query = useQuery({ queryKey: ['users', q, page], queryFn: () => peopleApi.listUsers({ search: q, lim: SIZE, off: page * SIZE }), placeholderData: keepPreviousData });
  return (
    <>
      <PageHead title="Users" />
      <div className="toolbar" role="search"><TextField label="Search name or email" value={search} onChange={v => { setSearch(v); setPage(0); }} /></div>
      <DataState query={query} label="users" empty="No users match." isEmpty={d => d.length === 0}>
        {users => (
          <>
            <Table caption="Users">
              <thead><tr><th>Name</th><th>Email</th><th>Groups</th><th>Role</th><th>Joined</th><th><span className="sr">Open</span></th></tr></thead>
              <tbody>{users.map(u => (
                <tr key={s(u, 'id')}>
                  <td>{s(u, 'display_name') || 'No name'}</td>
                  <td>{s(u, 'email')}</td><td>{n(u, 'group_count')}</td>
                  <td>{b(u, 'is_admin') ? <Badge tone="good">Admin</Badge> : 'Member'}</td><td>{when(u.created_at)}</td>
                  <td><button type="button" className="btn small" aria-label={`Open ${s(u, 'display_name', 'email')}`} onClick={() => setSelected(s(u, 'id'))}>Open</button></td>
                </tr>
              ))}</tbody>
            </Table>
            <Pager page={page} onPage={setPage} count={users.length} size={SIZE} />
          </>
        )}
      </DataState>
      {selected && <UserDetail key={selected} id={selected} onClose={() => setSelected(null)} />}
    </>
  );
}

function UserDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['user', id], queryFn: () => peopleApi.getUser(id) });
  const [name, setName] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const done = (text: string) => { setMsg({ ok: true, text }); void qc.invalidateQueries({ queryKey: ['user', id] }); void qc.invalidateQueries({ queryKey: ['users'] }); };
  const fail = (e: unknown) => setMsg({ ok: false, text: errorText(e) });
  const rename = useMutation({ mutationFn: (v: string) => peopleApi.updateUser(id, v), onSuccess: () => done('Name saved.'), onError: fail });
  const admin = useMutation({ mutationFn: (v: boolean) => peopleApi.setAdmin(id, v), onSuccess: () => done('Admin access updated.'), onError: fail });

  return (
    <section className="section" style={{ marginTop: 16 }} aria-label="User detail">
      <div className="pagehead"><h2>User</h2><button type="button" className="btn small" onClick={onClose}>Close</button></div>
      {msg && (msg.ok ? <div className="banner ok" role="status">{msg.text}</div> : <ErrorBanner message={msg.text} />)}
      <DataState query={query} label="this user" empty="User not found." isEmpty={d => !d}>
        {raw => {
          const u = raw; // the detail object is flat
          const current = s(u, 'display_name');
          const isAdmin = b(u, 'is_admin', 'admin');
          const memberships = rows(raw.memberships);
          const plans = rows(raw.plans_organized);
          const rsvps = Object.entries(rec(raw.rsvp_counts));
          const prefs = rows(raw.notification_prefs);
          return (
            <>
              <div className="row">
                <TextField label="Display name" value={name ?? current} onChange={setName} />
                <button type="button" className="btn primary" disabled={rename.isPending || (name ?? current).trim() === '' || (name ?? current) === current} aria-busy={rename.isPending}
                  onClick={() => rename.mutate((name ?? current).trim())}>{rename.isPending ? 'Saving…' : 'Save name'}</button>
              </div>
              <p>{s(u, 'email')} · {isAdmin ? <Badge tone="good">Admin</Badge> : 'Not an admin'} · {n(raw, 'push_token_count')} push tokens</p>
              <ConfirmButton danger={isAdmin} label={isAdmin ? 'Remove admin' : 'Make admin'} prompt={isAdmin ? `Remove admin access from ${current}?` : `Give ${current} admin access?`}
                busy={admin.isPending} onConfirm={() => admin.mutate(!isAdmin)} />
              <h3 style={{ marginTop: 16 }}>Groups</h3>
              {memberships.length === 0 ? <p className="hint">Not in any group.</p> : (
                <Table caption="Memberships"><thead><tr><th>Group</th><th>Role</th><th>Status</th></tr></thead>
                  <tbody>{memberships.map((m, i) => (
                    <tr key={i}><td>{s(m, 'group_name')}</td><td>{s(m, 'role')}</td>
                      <td>{s(m, 'removed_at') ? <Badge tone="bad">Removed</Badge> : b(m, 'blocked') ? <Badge tone="bad">Blocked</Badge> : <Badge tone="good">Active</Badge>}{s(m, 'archived_at') && <> <Badge tone="warn">Group archived</Badge></>}</td></tr>
                  ))}</tbody></Table>
              )}
              <h3>Plans organized (latest 20)</h3>
              {plans.length === 0 ? <p className="hint">None.</p> : (
                <Table caption="Recent plans"><thead><tr><th>Plan</th><th>State</th><th>Starts</th></tr></thead>
                  <tbody>{plans.map((p, i) => <tr key={i}><td>{s(p, 'experience_name', 'name')}</td><td>{s(p, 'state')}</td><td>{when(p.start_at)}</td></tr>)}</tbody></Table>
              )}
              <h3 style={{ marginTop: 16 }}>RSVPs</h3>
              {rsvps.length === 0 ? <p className="hint">None.</p> : <KeyValues entries={rsvps} />}
              <h3 style={{ marginTop: 16 }}>Notification settings</h3>
              {prefs.length === 0 ? <p className="hint">Defaults (nothing customised).</p> : (
                <ul>{prefs.map(k => <li key={s(k, 'kind')}>{s(k, 'kind')}: {b(k, 'enabled') ? 'On' : 'Off'}</li>)}</ul>
              )}
              <MoreFields row={raw} shown={['id', 'display_name', 'email', 'is_admin', 'memberships', 'plans_organized', 'rsvp_counts', 'notification_prefs', 'push_token_count']} />
            </>
          );
        }}
      </DataState>
    </section>
  );
}
