import { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { peopleApi, screensApi, type Row } from '../../api';
import { UserSearch, userLabel } from '../../components/pickers';
import { GroupPhone } from '../../components/screens/GroupPhone';
import { Badge, ConfirmButton, DataState, ErrorBanner, TextField, errorText, useDebounced } from '../../components/ui';
import { b, n, rows, s } from '../../lib/json';
import { SubjectBar, type ScreenProps } from './shared';

/** Group hub, Figma 2.4 Group Hub (4223:5309). Data from admin_get_group; edit panel renames, archives and manages members. */
export function GroupScreen({ params, setParams }: ScreenProps) {
  const id = params.group;
  const query = useQuery({ queryKey: ['group', id], queryFn: () => peopleApi.getGroup(id), enabled: !!id });
  const viewer = params.as;
  const preview = useQuery({ queryKey: ['screen', 'group', id, viewer], queryFn: () => screensApi.group(id, viewer), enabled: !!id && !!viewer });
  return (
    <>
      <section className="studio-col" aria-label="Group preview">
        {!id ? <GroupPicker onPick={group => setParams({ group })} /> : (
          <div className="studio-stage">
            <DataState query={query} label="this group" empty="Group not found." isEmpty={d => !d}>
              {group => (
                <>
                  <SubjectBar kind="Group" name={s(group, 'name')} onChange={() => setParams({ group: '' })} />
                  {!viewer ? <p className="hint">Choose a person to see their group hub.</p> : preview.isError && !preview.data ? <>
                    <GroupPhone group={group} upcoming={[]} failed />
                    <ErrorBanner message="Couldn’t load plans. Check your connection and try again." onRetry={() => void preview.refetch()} />
                  </> : (
                    <DataState query={preview} label="the group hub" empty="Group not found.">
                      {data => data.is_member ? <GroupPhone group={group} upcoming={data.upcoming} />
                        : <p className="banner warn">You’re no longer in this group</p>}
                    </DataState>
                  )}
                </>
              )}
            </DataState>
          </div>
        )}
      </section>
      <aside className="studio-col" aria-label="Edit this screen">
        <section className="section">
          <h2>Edit this screen</h2>
          {!id ? <p className="hint">Open a group to change it.</p> : (
            <DataState query={query} label="this group" empty="Group not found." isEmpty={d => !d}>
              {group => <GroupEdit id={id} group={group} />}
            </DataState>
          )}
          <p style={{ marginTop: 12 }}><Link to="/groups" className="btn">Open Groups</Link></p>
        </section>
      </aside>
    </>
  );
}

function GroupPicker({ onPick }: { onPick: (id: string) => void }) {
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const query = useQuery({ queryKey: ['groups', q, true, 0, 'studio'], queryFn: () => peopleApi.listGroups({ search: q, include_archived: true, lim: 10, off: 0 }), placeholderData: keepPreviousData });
  return (
    <div className="stack studio-bar" role="search" aria-label="Choose a group">
      <h2>Choose a group</h2>
      <TextField label="Search groups by name" value={search} onChange={setSearch} />
      <DataState query={query} label="groups" empty="No groups match." isEmpty={d => d.length === 0}>
        {groups => (
          <ul className="picker-list">
            {groups.map(g => (
              <li key={s(g, 'id')}>
                <span>{s(g, 'name')} {s(g, 'archived_at') ? <Badge tone="warn">Archived</Badge> : null}<br /><span className="sub">{n(g, 'member_count')} members · {n(g, 'plan_count')} plans</span></span>
                <button type="button" className="btn small" aria-label={`Open group ${s(g, 'name')}`} onClick={() => onPick(s(g, 'id'))}>Open</button>
              </li>
            ))}
          </ul>
        )}
      </DataState>
    </div>
  );
}

function GroupEdit({ id, group }: { id: string; group: Row }) {
  const qc = useQueryClient();
  const current = s(group, 'name');
  const [name, setName] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const done = (text: string) => { setMsg({ ok: true, text }); void qc.invalidateQueries({ queryKey: ['group', id] }); void qc.invalidateQueries({ queryKey: ['screen', 'group', id] }); void qc.invalidateQueries({ queryKey: ['groups'] }); };
  const fail = (e: unknown) => setMsg({ ok: false, text: errorText(e) });
  const rename = useMutation({ mutationFn: (v: string) => peopleApi.updateGroup(id, v), onSuccess: () => { setName(null); done('Name saved.'); }, onError: fail });
  const archive = useMutation({ mutationFn: (v: boolean) => peopleApi.setGroupArchived(id, v), onSuccess: () => done('Group updated.'), onError: fail });
  const add = useMutation({ mutationFn: (userId: string) => peopleApi.addGroupMember(id, userId, 'member'), onSuccess: () => done('Member added.'), onError: fail });
  const remove = useMutation({ mutationFn: (userId: string) => peopleApi.removeGroupMember(id, userId), onSuccess: () => done('Member removed.'), onError: fail });
  const transfer = useMutation({ mutationFn: (userId: string) => peopleApi.transferGroupOwner(id, userId), onSuccess: () => done('Ownership transferred.'), onError: fail });
  const busy = rename.isPending || archive.isPending || add.isPending || remove.isPending || transfer.isPending;
  const isArchived = !!s(group, 'archived_at');
  const members = rows(group.members).filter(m => !s(m, 'removed_at'));
  const draft = name ?? current;

  return (
    <div className="stack">
      {msg && (msg.ok ? <div className="banner ok" role="status">{msg.text}</div> : <ErrorBanner message={msg.text} />)}
      <div className="row">
        <TextField label="Group name" value={draft} onChange={setName} />
        <button type="button" className="btn primary" disabled={busy || draft.trim() === '' || draft.trim() === current} aria-busy={rename.isPending} onClick={() => rename.mutate(draft.trim())}>{rename.isPending ? 'Saving…' : 'Save name'}</button>
      </div>
      <div>
        <p style={{ margin: '0 0 8px' }}>{isArchived ? <Badge tone="warn">Archived</Badge> : <Badge tone="good">Active</Badge>} <span className="sub">Owner: {s(group, 'owner_name') || 'none'}</span></p>
        <ConfirmButton danger={!isArchived} label={isArchived ? 'Restore group' : 'Archive group'} prompt={isArchived ? `Restore ${current}?` : `Archive ${current}? Members lose access until it is restored.`} busy={busy} onConfirm={() => archive.mutate(!isArchived)} />
      </div>
      <h3>Members ({members.length})</h3>
      {members.length === 0 ? <p className="hint">No active members.</p> : (
        <ul className="picker-list">
          {members.map(m => {
            const uid = s(m, 'user_id'); const label = s(m, 'display_name') || uid; const owner = s(m, 'role') === 'owner';
            return (
              <li key={uid}>
                <span>{label} <span className="sub">{s(m, 'role')}{b(m, 'blocked') ? ' · blocked' : ''}</span></span>
                <span className="actions">
                  {!owner && <ConfirmButton danger={false} label="Make owner" prompt={`Transfer ownership to ${label}?`} busy={busy} onConfirm={() => transfer.mutate(uid)} />}
                  <ConfirmButton label="Remove" prompt={`Remove ${label} from the group?`} busy={busy} onConfirm={() => remove.mutate(uid)} />
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <div>
        <button type="button" className="btn small" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? 'Hide add member' : 'Add member'}</button>
        {adding && <div style={{ marginTop: 8 }}><UserSearch label="Search users to add" action={u => <button type="button" className="btn small" disabled={busy} aria-label={`Add ${userLabel(u)}`} onClick={() => add.mutate(s(u, 'id'))}>Add</button>} /></div>}
      </div>
    </div>
  );
}
