import '../../styles/profile-bucket-album.css';
import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { peopleApi, screensApi } from '../../api';
import { BucketPhone } from '../../components/screens/BucketPhone';
import { ConfirmButton, DataState, ErrorBanner, Select, errorText } from '../../components/ui';
import { b, rows, s } from '../../lib/json';
import { activeMemberships, bucketIdeaDetail, scopeLabel, type Membership } from '../../lib/profileBucketAlbum';
import type { BucketIdeaChange, BucketScreen as BucketData } from '../../lib/profileBucketAlbumTypes';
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
                {data => <BucketEdit key={`${userId}-${groupId}`} userId={userId} userName={who} data={data} />}
              </DataState>
            </div>
          )}
          <p style={{ marginTop: 12 }}><Link to="/users" className="btn">Open Users</Link></p>
        </section>
      </aside>
    </>
  );
}

type IdeaFields = Omit<BucketIdeaChange, 'user_id' | 'group_id' | 'client_key'>;
type Detail = 'none' | 'cost' | 'progress' | 'end_date';
const DETAILS: { value: Detail; label: string }[] = [
  { value: 'none', label: 'No detail' },
  { value: 'cost', label: 'Cost' },
  { value: 'progress', label: 'Progress' },
  { value: 'end_date', label: 'End date' },
];

function BucketEdit({ userId, userName, data }: { userId: string; userName: string; data: BucketData }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState<Detail>('none');
  const [cost, setCost] = useState('');
  const [done, setDone] = useState('');
  const [total, setTotal] = useState('');
  const [end, setEnd] = useState('');
  const [msg, setMsg] = useState<Msg>(null);
  const request = useRef<{ fingerprint: string; key: string } | null>(null);
  const groupId = data.scope === 'group' ? data.group.id : null;
  const groupName = data.scope === 'group' ? data.group.name : 'Mine';
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ['screen', 'bucket'] });
  };
  const change = useMutation({
    mutationFn: (fields: IdeaFields) => {
      const fingerprint = JSON.stringify(fields);
      if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, key: crypto.randomUUID() };
      return screensApi.setBucketIdea({ ...fields, user_id: userId, group_id: groupId, client_key: request.current.key });
    },
    onSuccess: async (_idea, fields) => {
      request.current = null;
      if (!fields.idea_id) {
        setTitle(''); setDetail('none'); setCost(''); setDone(''); setTotal(''); setEnd('');
      }
      setMsg({ ok: true, text: fields.done ? 'Idea marked done.' : 'Idea added.' });
      await refresh();
    },
    onError: async e => {
      setMsg({ ok: false, text: errorText(e) });
      await refresh();
    },
  });
  const busy = change.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || busy) return;
    const fields: IdeaFields = { title: title.trim() };
    if (detail === 'cost') fields.cost_cents = Math.round(Number(cost) * 100);
    if (detail === 'progress') {
      fields.progress_done = Number(done || 0);
      fields.progress_total = Number(total);
    }
    if (detail === 'end_date') {
      const date = new Date(end + 'T00:00:00Z');
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== end) {
        setMsg({ ok: false, text: 'Enter the last day as YYYY-MM-DD, for example 2026-12-24.' });
        return;
      }
      const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Chicago' }).format(new Date());
      if (end < today) {
        setMsg({ ok: false, text: 'That day has passed. Pick today or later.' });
        return;
      }
      fields.ends_on = end;
    }
    change.mutate(fields);
  }

  if (data.scope === 'group' && !data.is_member) {
    return <p className="banner warn" role="status">{userName} isn’t an active member of {data.group.name}.</p>;
  }

  return (
    <div className="stack">
      {msg && (msg.ok ? <div className="banner ok" role="status">{msg.text}</div> : <ErrorBanner message={msg.text} />)}
      <form className="stack" aria-label={`Add an idea to ${groupName}`} onSubmit={submit}>
        <h3>Add to bucket list</h3>
        <label className="field">What do you want to do?
          <input value={title} maxLength={120} required disabled={busy} placeholder="Kayak Lady Bird Lake" onChange={e => setTitle(e.target.value)} />
        </label>
        <Select label="Add one detail (optional)" value={detail} onChange={setDetail} options={DETAILS} disabled={busy} />
        {detail === 'cost' && <label className="field">Cost in dollars
          <input type="number" min="0" max="1000000" step="0.01" placeholder="25" value={cost} required disabled={busy} onChange={e => setCost(e.target.value)} />
        </label>}
        {detail === 'progress' && <>
          <label className="field">Done so far
            <input type="number" min="0" max={total || '1000'} placeholder="0" value={done} disabled={busy} onChange={e => setDone(e.target.value)} />
          </label>
          <label className="field">In all
            <input type="number" min="1" max="1000" placeholder="4" value={total} required disabled={busy} onChange={e => setTotal(e.target.value)} />
          </label>
        </>}
        {detail === 'end_date' && <label className="field">Last day (YYYY-MM-DD)
          <input pattern="[0-9]{4}-[0-9]{2}-[0-9]{2}" placeholder="2026-12-24" value={end} required disabled={busy} onChange={e => setEnd(e.target.value)} />
        </label>}
        <div><button type="submit" className="btn primary" disabled={!title.trim() || busy}>{busy ? 'Saving…' : 'Add idea'}</button></div>
      </form>
      {data.ideas.length > 0 && (
        <ul className="pba-rows">
          {data.ideas.map(idea => (
            <li key={idea.id}>
              <span className="grow">{idea.title}<br /><span className="sub">{bucketIdeaDetail(idea)}</span></span>
              {idea.done_at ? <span className="sub">Done</span> : (
                <ConfirmButton label={`Mark ${idea.title} done`} prompt={`Mark ${idea.title} done on ${groupName}?`}
                  confirmLabel="Mark done" danger={false} busy={busy}
                  onConfirm={() => change.mutate({ idea_id: idea.id, expected_version: idea.version, done: true })} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
