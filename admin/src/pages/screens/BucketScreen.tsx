import '../../styles/profile-bucket-album.css';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, peopleApi, screensApi } from '../../api';
import { BucketPhone } from '../../components/screens/BucketPhone';
import { Badge, ConfirmButton, DataState, ErrorBanner, Select, TextField, errorText, useDebounced } from '../../components/ui';
import { b, rows, s } from '../../lib/json';
import { activeMemberships, describeBucketError, scopeLabel, sortBucketItems, wantLine, type Membership } from '../../lib/profileBucketAlbum';
import type { BucketScreen as BucketData } from '../../lib/profileBucketAlbumTypes';
import { Prompt, SubjectBar, useUserLabel, type ScreenProps } from './shared';

type Group = { id: string; name: string; label: string };
type Msg = { ok: boolean; text: string } | null;

/** Bucket list, Figma 6.4 (4223:6286) and the switcher (4171:1955). Data from admin_screen_bucket; scope is ?group= (none = personal). */
export function BucketScreen({ params, setParams }: ScreenProps) {
  const userId = params.as;
  const groupId = params.group;
  const [sheet, setSheet] = useState(false);
  const who = useUserLabel(userId);
  const user = useQuery({ queryKey: ['user', userId], queryFn: () => peopleApi.getUser(userId), enabled: !!userId, staleTime: 60_000 });
  const query = useQuery({ queryKey: ['screen', 'bucket', userId, groupId], queryFn: () => screensApi.bucket({ user_id: userId, group_id: groupId }), enabled: !!userId });

  const memberships: Membership[] = rows(user.data?.memberships).map(m => ({
    group_id: s(m, 'group_id'), group_name: s(m, 'group_name'), removed_at: s(m, 'removed_at') || null, blocked: b(m, 'blocked'), archived_at: s(m, 'archived_at') || null,
  }));
  const groups: Group[] = activeMemberships(memberships);
  // A group chosen in the URL that the user has left still has to be a valid option, so the drawing and the picker agree.
  const withCurrent: Group[] = groupId && !groups.some(g => g.id === groupId) ? [...groups, { id: groupId, name: 'Selected group', label: 'Selected group (not an active member)' }] : groups;

  return (
    <>
      <section className="studio-col" aria-label="Bucket list preview">
        {!userId ? <Prompt title="Choose a user to view as">Bucket list shows one person{'’'}s data. Pick someone under {'“'}View as{'”'} on the left.</Prompt> : (
          <div className="studio-stage">
            <SubjectBar kind="Viewing" name={`${who} · ${scopeLabel(groupId, withCurrent)}`}>
              <div className="tabs compact pba-tabs" role="group" aria-label="Bucket list preview view">
                <button type="button" className={sheet ? '' : 'on'} aria-pressed={!sheet} onClick={() => setSheet(false)}>List</button>
                <button type="button" className={sheet ? 'on' : ''} aria-pressed={sheet} onClick={() => setSheet(true)}>List picker</button>
              </div>
            </SubjectBar>
            {user.isError && <p className="hint">The user{'’'}s groups couldn{'’'}t be loaded, so the picker only lists the current choice.</p>}
            <DataState query={query} label="the bucket list" empty="Nothing to show." isEmpty={d => !d?.scope}>
              {data => (
                <>
                  <BucketPhone data={data} userName={who} groups={withCurrent} sheet={sheet} />
                  <p className="hint">
                    Matches Figma 6.4 Bucket List (4223:6286) with the switcher pill and sheet of 4171:1955. The add sheet (4199:4471) takes free text, cost, count and end date, which the backend can{'’'}t set,
                    so adding a published listing is in the panel. Seasonal ideas, the Done list and cost or progress lines need data admin_screen_bucket doesn{'’'}t return, so they are not drawn.
                  </p>
                </>
              )}
            </DataState>
          </div>
        )}
      </section>
      <aside className="studio-col" aria-label="Edit this screen">
        <section className="section">
          <h2>Edit this screen</h2>
          {!userId ? <p className="hint">Pick a user to change their bucket list.</p> : (
            <div className="stack">
              <Select label="Show bucket list for" value={groupId} onChange={group => setParams({ group })}
                options={[{ value: '', label: 'Mine (personal list)' }, ...withCurrent.map(g => ({ value: g.id, label: g.label }))]} />
              <DataState query={query} label="the bucket list" empty="Nothing to show." isEmpty={d => !d?.scope}>
                {data => <BucketEdit key={`${userId}-${groupId}`} userId={userId} userName={who} data={data} groups={withCurrent} />}
              </DataState>
            </div>
          )}
          <p style={{ marginTop: 12 }}><Link to="/users" className="btn">Open Users</Link></p>
        </section>
      </aside>
    </>
  );
}

function BucketEdit({ userId, userName, data, groups }: { userId: string; userName: string; data: BucketData; groups: Group[] }) {
  const qc = useQueryClient();
  const [msg, setMsg] = useState<Msg>(null);
  const setItem = useMutation({
    mutationFn: (a: { experience_id: string; group_id: string; wanted: boolean; name: string }) =>
      screensApi.setBucketItem({ user_id: userId, experience_id: a.experience_id, wanted: a.wanted, group_id: a.group_id }),
    onSuccess: (_r, v) => {
      setMsg({ ok: true, text: v.wanted ? `Added ${v.name} to ${userName}'s list.` : `Removed ${v.name} from ${userName}'s list.` });
      void qc.invalidateQueries({ queryKey: ['screen', 'bucket', userId] });
      void qc.invalidateQueries({ queryKey: ['screen', 'profile', userId] });
    },
    onError: e => setMsg({ ok: false, text: describeBucketError(e instanceof Error ? e.message : '') ?? errorText(e) }),
  });
  const busy = setItem.isPending;
  const canAdd = data.scope === 'personal' || data.is_member;
  const fixedGroup = data.scope === 'group' ? data.group.id : '';
  const listed = data.scope === 'group'
    ? new Set(data.items.filter(i => i.wanted_by_user).map(i => i.experience_id))
    : null;

  return (
    <div className="stack">
      {msg && (msg.ok ? <div className="banner ok" role="status">{msg.text}</div> : <ErrorBanner message={msg.text} />)}
      {data.scope === 'group' && !data.is_member && <p className="banner warn" role="status">{userName} isn{'’'}t an active member of {data.group.name}, so there is no list to change.</p>}

      {canAdd && <AddItem userName={userName} groups={groups} fixedGroup={fixedGroup} busy={busy} listed={listed} personalItems={data.scope === 'personal' ? data.items : []}
        onAdd={(experience_id, group_id, name) => setItem.mutate({ experience_id, group_id, wanted: true, name })} />}

      {data.scope === 'group' && data.is_member && (
        <>
          <h3>Items ({data.total_items})</h3>
          <p className="hint">{data.total_wants} wants in all. Remove changes {userName}{'’'}s own want only; other members{'’'} wants stay.</p>
          {data.items.length === 0 ? <p className="hint">Nothing on this list yet.</p> : (
            <ul className="pba-rows">
              {sortBucketItems(data.items).map(i => (
                <li key={i.experience_id}>
                  <span className="grow">{i.name} <span className="sub">{i.category}</span><br />
                    <span className="sub">{wantLine(i.want_count)}{i.added_by.length ? ` · ${i.added_by.map(a => a.display_name ?? 'Someone').join(', ')}` : ''}</span></span>
                  {i.wanted_by_user
                    ? <ConfirmButton label={`Remove ${i.name}`} prompt={`Remove ${i.name} from ${userName}'s list?`} confirmLabel="Remove" busy={busy}
                        onConfirm={() => setItem.mutate({ experience_id: i.experience_id, group_id: data.group.id, wanted: false, name: i.name })} />
                    : <button type="button" className="btn small" disabled={busy} aria-label={`Add ${i.name} for ${userName}`}
                        onClick={() => setItem.mutate({ experience_id: i.experience_id, group_id: data.group.id, wanted: true, name: i.name })}>Add for {userName}</button>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {data.scope === 'personal' && (
        <>
          <h3>Wanted ({data.total_items})</h3>
          {data.items.length === 0 ? <p className="hint">{userName} hasn{'’'}t added anything to a group list.</p> : (
            <ul className="pba-rows">
              {sortBucketItems(data.items).map(i => (
                <li key={`${i.experience_id}-${i.group_id}`}>
                  <span className="grow">{i.name} <span className="sub">{i.category}</span><br /><span className="sub">{i.group_name}</span></span>
                  <ConfirmButton label={`Remove ${i.name}`} prompt={`Remove ${i.name} from ${userName}'s list in ${i.group_name}?`} confirmLabel="Remove" busy={busy}
                    onConfirm={() => setItem.mutate({ experience_id: i.experience_id, group_id: i.group_id, wanted: false, name: i.name })} />
                </li>
              ))}
            </ul>
          )}
          <h3>Saved privately ({data.total_saved})</h3>
          {data.saved.length === 0 ? <p className="hint">No private saves.</p> : (
            <ul className="pba-rows">{data.saved.map(i => <li key={i.experience_id}><span className="grow">{i.name} <span className="sub">{i.category}</span></span><Badge>Read only</Badge></li>)}</ul>
          )}
          <p className="hint">Private saves belong to the person and can{'’'}t be changed from the admin.</p>
        </>
      )}
    </div>
  );
}

function AddItem({ userName, groups, fixedGroup, busy, listed, personalItems, onAdd }: {
  userName: string; groups: Group[]; fixedGroup: string; busy: boolean; listed: Set<string> | null;
  personalItems: { experience_id: string; group_id: string }[]; onAdd: (experienceId: string, groupId: string, name: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState('');
  const q = useDebounced(search.trim());
  const target = fixedGroup || picked || groups[0]?.id || '';
  const targetName = groups.find(g => g.id === target)?.name ?? 'the group';
  const results = useQuery({
    queryKey: ['experiences', 'published', 'bucket-add', q],
    queryFn: () => api.listExperiences({ search: q, status: 'published', placeholder_only: false, lim: 8, off: 0 }),
    enabled: q.length >= 2,
  });
  const onList = (experienceId: string) => (listed ? listed.has(experienceId) : personalItems.some(i => i.experience_id === experienceId && i.group_id === target));

  return (
    <div className="stack">
      <h3>Add an item</h3>
      {fixedGroup === '' && (groups.length === 0
        ? <p className="hint">{userName} isn{'’'}t in any group, and lists belong to a group for now, so nothing can be added.</p>
        : <Select label="Add to group" value={target} onChange={setPicked} options={groups.map(g => ({ value: g.id, label: g.label }))} />)}
      {target && (
        <>
          <TextField label="Search published listings" value={search} onChange={setSearch} hint="Type at least two letters." />
          {q.length >= 2 && (
            <DataState query={results} label="listings" empty="No published listing matches." isEmpty={d => d.length === 0}>
              {list => (
                <ul className="pba-rows">
                  {list.map(e => (
                    <li key={e.id}>
                      <span className="grow">{e.name} <span className="sub">{e.category}{e.area ? ` · ${e.area}` : ''}</span></span>
                      {onList(e.id)
                        ? <Badge tone="good">On the list</Badge>
                        : <button type="button" className="btn small" disabled={busy} aria-label={`Add ${e.name} to ${userName}'s list in ${targetName}`} onClick={() => onAdd(e.id, target, e.name)}>Add</button>}
                    </li>
                  ))}
                </ul>
              )}
            </DataState>
          )}
        </>
      )}
    </div>
  );
}
