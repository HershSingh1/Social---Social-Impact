import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { peopleApi } from '../api';
import { UserSearch, userLabel } from '../components/pickers';
import { Badge, ConfirmButton, DataState, ErrorBanner, KeyValues, MoreFields, PageHead, Pager, Table, TextField, errorText, useDebounced } from '../components/ui';
import { b, n, rec, rows, s, when } from '../lib/json';

const SIZE = 25;

export function Groups() {
  const [search, setSearch] = useState('');
  const [archived, setArchived] = useState(false);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const q = useDebounced(search.trim());
  const query = useQuery({ queryKey: ['groups', q, archived, page], queryFn: () => peopleApi.listGroups({ search: q, include_archived: archived, lim: SIZE, off: page * SIZE }), placeholderData: keepPreviousData });
  return (
    <>
      <PageHead title="Groups" />
      <div className="toolbar" role="search">
        <TextField label="Search by name" value={search} onChange={v => { setSearch(v); setPage(0); }} />
        <label className="check"><input type="checkbox" checked={archived} onChange={e => { setArchived(e.target.checked); setPage(0); }} /> Include archived</label>
      </div>
      <DataState query={query} label="groups" empty="No groups match." isEmpty={d => d.length === 0}>
        {groups => (<>
          <Table caption="Groups">
            <thead><tr><th>Name</th><th>Owner</th><th>Members</th><th>Plans</th><th>Status</th><th><span className="sr">Open</span></th></tr></thead>
            <tbody>{groups.map(g => (
              <tr key={s(g, 'id')}><td>{s(g, 'name')}</td><td>{s(g, 'owner_name')}</td><td>{n(g, 'member_count')}</td><td>{n(g, 'plan_count')}</td>
                <td>{s(g, 'archived_at') ? <Badge tone="warn">Archived</Badge> : <Badge tone="good">Active</Badge>}</td>
                <td><button type="button" className="btn small" aria-label={`Open ${s(g, 'name')}`} onClick={() => setSelected(s(g, 'id'))}>Open</button></td></tr>
            ))}</tbody>
          </Table>
          <Pager page={page} onPage={setPage} count={groups.length} size={SIZE} />
        </>)}
      </DataState>
      {selected && <GroupDetail key={selected} id={selected} onClose={() => setSelected(null)} />}
    </>
  );
}


function GroupDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['group', id], queryFn: () => peopleApi.getGroup(id) });
  const [name, setName] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const done = (text: string) => { setMsg({ ok: true, text }); void qc.invalidateQueries({ queryKey: ['group', id] }); void qc.invalidateQueries({ queryKey: ['groups'] }); };
  const fail = (e: unknown) => setMsg({ ok: false, text: errorText(e) });
  const rename = useMutation({ mutationFn: (v: string) => peopleApi.updateGroup(id, v), onSuccess: () => done('Name saved.'), onError: fail });
  const archive = useMutation({ mutationFn: (v: boolean) => peopleApi.setGroupArchived(id, v), onSuccess: () => done('Group updated.'), onError: fail });
  const add = useMutation({ mutationFn: (userId: string) => peopleApi.addGroupMember(id, userId, 'member'), onSuccess: () => done('Member added.'), onError: fail });
  const remove = useMutation({ mutationFn: (userId: string) => peopleApi.removeGroupMember(id, userId), onSuccess: () => done('Member removed.'), onError: fail });
  const transfer = useMutation({ mutationFn: (userId: string) => peopleApi.transferGroupOwner(id, userId), onSuccess: () => done('Ownership transferred.'), onError: fail });
  const busy = rename.isPending || archive.isPending || add.isPending || remove.isPending || transfer.isPending;

  return (
    <section className="section" style={{ marginTop: 16 }} aria-label="Group detail">
      <div className="pagehead"><h2>Group</h2><button type="button" className="btn small" onClick={onClose}>Close</button></div>
      {msg && (msg.ok ? <div className="banner ok" role="status">{msg.text}</div> : <ErrorBanner message={msg.text} />)}
      <DataState query={query} label="this group" empty="Group not found." isEmpty={d => !d}>
        {raw => {
          const g = raw; // flat object
          const current = s(g, 'name');
          const isArchived = !!s(g, 'archived_at');
          const members = rows(raw.members);
          const code = rec(raw.join_code);
          const plans = rows(raw.recent_plans);
          return (<>
            <div className="row">
              <TextField label="Group name" value={name ?? current} onChange={setName} />
              <button type="button" className="btn primary" disabled={busy || (name ?? current).trim() === '' || (name ?? current) === current} aria-busy={rename.isPending}
                onClick={() => rename.mutate((name ?? current).trim())}>{rename.isPending ? 'Saving…' : 'Save name'}</button>
              <ConfirmButton danger={!isArchived} label={isArchived ? 'Restore group' : 'Archive group'} prompt={isArchived ? `Restore ${current}?` : `Archive ${current}? Members lose access until it is restored.`}
                busy={busy} onConfirm={() => archive.mutate(!isArchived)} />
            </div>
            <p>{isArchived ? <Badge tone="warn">Archived</Badge> : <Badge tone="good">Active</Badge>} Owner: {s(g, 'owner_name') || 'none'} · Join code: <Badge>{s(code, 'status') || 'none'}</Badge>{s(code, 'expires_at') && <> expires {when(code.expires_at)}</>}{s(code, 'revoked_at') && <> revoked {when(code.revoked_at)}</>}</p>

            <h3>Members ({members.length})</h3>
            <Table caption="Members">
              <thead><tr><th>Name</th><th>Role</th><th>Joined</th><th>Status</th><th><span className="sr">Actions</span></th></tr></thead>
              <tbody>{members.map(m => {
                const uid = s(m, 'user_id'); const label = s(m, 'display_name') || uid; const gone = !!s(m, 'removed_at'); const owner = s(m, 'role') === 'owner';
                return (
                  <tr key={uid}><td>{label}</td><td>{s(m, 'role')}</td><td>{when(m.joined_at)}</td>
                    <td>{gone ? <Badge tone="bad">Removed</Badge> : b(m, 'blocked') ? <Badge tone="bad">Blocked</Badge> : <Badge tone="good">Active</Badge>}</td>
                    <td>{!gone && <div className="row">
                      {!owner && <ConfirmButton danger={false} label="Make owner" prompt={`Transfer ownership to ${label}?`} busy={busy} onConfirm={() => transfer.mutate(uid)} />}
                      <ConfirmButton label="Remove" prompt={`Remove ${label} from the group?`} busy={busy} onConfirm={() => remove.mutate(uid)} />
                    </div>}</td></tr>
                );
              })}</tbody>
            </Table>
            <button type="button" className="btn small" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? 'Hide add member' : 'Add member'}</button>
            {adding && <div style={{ marginTop: 8 }}><UserSearch label="Search users to add" action={u => (
              <button type="button" className="btn small" disabled={busy} aria-label={`Add ${userLabel(u)}`} onClick={() => add.mutate(s(u, 'id'))}>Add</button>
            )} /></div>}

            <h3 style={{ marginTop: 16 }}>Recent plans</h3>
            {plans.length === 0 ? <p className="hint">None.</p> : (
              <Table caption="Recent plans"><thead><tr><th>Plan</th><th>Organizer</th><th>State</th><th>Starts</th></tr></thead>
                <tbody>{plans.map((p, i) => <tr key={s(p, 'id') || i}><td>{s(p, 'experience_name')}</td><td>{s(p, 'organizer_name')}</td><td>{s(p, 'state')}</td><td>{when(p.start_at)}</td></tr>)}</tbody></Table>
            )}
            <Picks groupId={id} />
            <h3 style={{ marginTop: 16 }}>Counts</h3>
            <KeyValues entries={(['plan_count', 'pick_count', 'round_count', 'bucket_item_count', 'album_item_count'] as const).map(k => [k, raw[k] ?? 'not available'] as [string, unknown])} />
            <MoreFields row={raw} shown={['id', 'name', 'owner_name', 'archived_at', 'members', 'join_code', 'recent_plans', 'plan_count', 'pick_count', 'round_count', 'bucket_item_count', 'album_item_count']} />
          </>);
        }}
      </DataState>
    </section>
  );
}

function Picks({ groupId }: { groupId: string }) {
  const [open, setOpen] = useState(false);
  const query = useQuery({ queryKey: ['picks', groupId], queryFn: () => peopleApi.listPicks(groupId), enabled: open });
  return (
    <div style={{ marginTop: 16 }}>
      <button type="button" className="btn small" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide picks' : 'Show picks (read only)'}</button>
      {open && (
        <DataState query={query} label="picks" empty="No picks in this group." isEmpty={d => d.length === 0}>
          {list => (
            <div className="cards" style={{ marginTop: 8 }}>{list.map((p, i) => {
              const options = rows(p.options);
              return (
                <article className="item" key={s(p, 'id') || i} aria-label={`Pick ${s(p, 'title')}`}>
                  <div className="row"><h3>{s(p, 'title') || 'Pick'}</h3><Badge>{s(p, 'state')}</Badge></div>
                  <p className="sub" style={{ margin: 0 }}>By {s(p, 'organizer_name') || 'unknown'} · deadline {when(p.deadline)}{s(p, 'closed_at') && <> · closed {when(p.closed_at)}</>} · {n(p, 'voter_count')} voters{s(p, 'tie_rule') && <> · tie rule: {s(p, 'tie_rule')}</>}</p>
                  <Table caption={`Options for ${s(p, 'title')}`}>
                    <thead><tr><th>#</th><th>Activity</th><th>Proposed start</th><th>Yes</th><th>Maybe</th><th>No</th><th>Result</th></tr></thead>
                    <tbody>{options.map(o => (
                      <tr key={s(o, 'id')}><td>{n(o, 'position')}</td><td>{s(o, 'experience_name')}</td><td>{when(o.proposed_start)}</td>
                        <td>{n(o, 'yes')}</td><td>{n(o, 'maybe')}</td><td>{n(o, 'no')}</td>
                        <td>{s(o, 'id') === s(p, 'winner_option_id') ? <Badge tone="good">Winner</Badge> : ''}</td></tr>
                    ))}</tbody>
                  </Table>
                  <MoreFields row={p} shown={['id', 'title', 'state', 'organizer_id', 'organizer_name', 'created_at', 'deadline', 'closed_at', 'winner_option_id', 'tie_rule', 'voter_count', 'options']} />
                </article>
              );
            })}</div>
          )}
        </DataState>
      )}
    </div>
  );
}
