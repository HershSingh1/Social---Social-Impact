import { useRef, useState } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { peopleApi, screensApi } from '../../api';
import { GroupSelect, UserSearch, userLabel } from '../../components/pickers';
import { Badge, ConfirmButton, ErrorBanner, Pager, Select } from '../../components/ui';
import {
  ADD_KINDS, EMPTY_ADD, TARGET_WORD, activeMember, activityRow, activityWriteError, addItemArgs, addKind, addSignature, clientKeyFor,
  itemTarget, kindLabel, planVisibleTo, validateAddItem, type AddErrors, type AddForm, type KeyState,
} from '../../lib/homeActivity';
import type { ActivityData } from '../../lib/homeActivityTypes';
import { n, s, when } from '../../lib/json';
import '../../styles/home-activity.css';

// Edit panel for the Activity screen: add an item to the user's feed, delete one, mark everything read or unread.
// Every write ends by refetching the feed (and nothing else reads it).

const feedKey = (userId: string) => ['screen', 'activity', userId];

function useInvalidate(userId: string) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: feedKey(userId) });
}

// ---- Targets ---------------------------------------------------------------------------------------

/** Plans the user is on, newest first. admin_list_plans knows nothing about the user, so each plan is checked with admin_get_plan. */
function PlanTarget({ userId, userName, value, onPick }: { userId: string; userName: string; value: string; onPick: (id: string) => void }) {
  const [group, setGroup] = useState('');
  const [page, setPage] = useState(0);
  const size = 10;
  const list = useQuery({ queryKey: ['plans', group, '', page, 'studio'], queryFn: () => peopleApi.listPlans({ group_id: group, state: '', lim: size, off: page * size }) });
  const plans = (list.data ?? []).filter(p => s(p, 'state') !== 'draft');
  const details = useQueries({ queries: plans.map(p => ({ queryKey: ['plan', s(p, 'id')], queryFn: () => peopleApi.getPlan(s(p, 'id')), staleTime: 60_000 })) });
  const checking = details.some(d => d.isPending);
  const rows = plans.map((p, i) => ({ plan: p, detail: details[i]?.data, failed: !!details[i]?.isError }));
  // A plan whose check failed stays listed: the server has the final say and refuses with words.
  const mine = rows.filter(r => r.failed || (r.detail && planVisibleTo(r.detail, userId)));
  return (
    <div className="stack" role="group" aria-label="Choose a plan">
      <GroupSelect value={group} onChange={v => { setGroup(v); setPage(0); }} label="Only plans in group" />
      {list.isError && <ErrorBanner message="Couldn’t load plans." onRetry={() => void list.refetch()} />}
      {list.isPending && <p className="hint" role="status">Loading plans…</p>}
      {!list.isPending && checking && <p className="hint" role="status">Checking which plans {userName} is on…</p>}
      {!list.isPending && !checking && mine.length === 0 && <p className="hint">None of these {plans.length} plans include {userName}. Try another group or the next page.</p>}
      <ul className="picker-list">
        {mine.map(({ plan }) => {
          const id = s(plan, 'id'); const on = value === id;
          return (
            <li key={id}>
              <span>{s(plan, 'experience_name') || 'Untitled plan'} <Badge tone={s(plan, 'state') === 'cancelled' ? 'bad' : 'good'}>{s(plan, 'state')}</Badge>
                <br /><span className="sub">{s(plan, 'group_name')} · {when(plan.start_at)} · {n(plan, 'going')} going</span></span>
              <button type="button" className={`btn small ${on ? 'primary' : ''}`} aria-pressed={on} aria-label={`${on ? 'Chosen' : 'Choose'} plan ${s(plan, 'experience_name')} in ${s(plan, 'group_name')}`} onClick={() => onPick(id)}>{on ? 'Chosen' : 'Choose'}</button>
            </li>
          );
        })}
      </ul>
      <Pager page={page} onPage={setPage} count={list.data?.length ?? 0} size={size} />
    </div>
  );
}

/** Says so when the user is not in the group, since the app would then show the item as unavailable. */
function MembershipNote({ groupId, userId, userName }: { groupId: string; userId: string; userName: string }) {
  const group = useQuery({ queryKey: ['group', groupId], queryFn: () => peopleApi.getGroup(groupId), enabled: !!groupId, staleTime: 60_000 });
  if (!groupId || !group.data) return null;
  return activeMember(group.data, userId) ? null : <p className="ha-note" role="status">{userName} isn{'’'}t an active member of this group, so the save will be refused.</p>;
}

function PickTarget({ userId, userName, value, onPick }: { userId: string; userName: string; value: string; onPick: (id: string) => void }) {
  const [group, setGroup] = useState('');
  const picks = useQuery({ queryKey: ['picks', group], queryFn: () => peopleApi.listPicks(group), enabled: !!group });
  return (
    <div className="stack" role="group" aria-label="Choose a vote">
      <GroupSelect value={group} onChange={v => { setGroup(v); onPick(''); }} label="Group the vote is in" includeAny={false} />
      <MembershipNote groupId={group} userId={userId} userName={userName} />
      {group && picks.isError && <ErrorBanner message="Couldn’t load votes." onRetry={() => void picks.refetch()} />}
      {group && picks.isPending && <p className="hint" role="status">Loading votes…</p>}
      {group && picks.data && picks.data.length === 0 && <p className="hint">This group has no votes yet.</p>}
      <ul className="picker-list">
        {(picks.data ?? []).map(p => {
          const id = s(p, 'id'); const on = value === id;
          return (
            <li key={id}>
              <span>{s(p, 'title') || 'Untitled vote'} <Badge tone={s(p, 'state') === 'open' ? 'warn' : 'neutral'}>{s(p, 'state')}</Badge>
                <br /><span className="sub">Closes {when(p.deadline)} · {n(p, 'voter_count')} voted</span></span>
              <button type="button" className={`btn small ${on ? 'primary' : ''}`} aria-pressed={on} aria-label={`${on ? 'Chosen' : 'Choose'} vote ${s(p, 'title')}`} onClick={() => onPick(id)}>{on ? 'Chosen' : 'Choose'}</button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---- Add form --------------------------------------------------------------------------------------

export function AddItemForm({ userId, userName }: { userId: string; userName: string }) {
  const invalidate = useInvalidate(userId);
  const [form, setForm] = useState<AddForm>(EMPTY_ADD);
  const [errors, setErrors] = useState<AddErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [actorName, setActorName] = useState('');
  const [choosingActor, setChoosingActor] = useState(false);
  // One key per request, kept across retries of the same request and replaced after a success (clientKeyFor).
  const key = useRef<KeyState | null>(null);
  const kind = addKind(form.kind);

  const set = (change: Partial<AddForm>) => { setForm(f => ({ ...f, ...change })); setDone(null); };
  const add = useMutation({
    mutationFn: (args: ReturnType<typeof addItemArgs>) => screensApi.addActivityItem(args),
    onSuccess: () => {
      key.current = null;
      setForm(EMPTY_ADD); setActorName(''); setErrors({}); setFormError(null);
      setDone(`Added to ${userName}’s Activity. No push was sent.`);
      void invalidate();
    },
    onError: e => {
      const w = activityWriteError(e);
      setDone(null);
      if (w.field === 'form') { setFormError(w.text); setErrors({}); } else { setErrors({ [w.field]: w.text }); setFormError(null); }
    },
  });

  function submit() {
    if (add.isPending) return;
    const found = validateAddItem(form, userId);
    setErrors(found); setFormError(found.user ?? null);
    if (Object.keys(found).length > 0) return;
    const args = addItemArgs('', userId, form);
    key.current = clientKeyFor(key.current, addSignature(args), () => crypto.randomUUID());
    add.mutate({ ...args, client_key: key.current.key });
  }

  const target = kind?.target;
  return (
    <div className="ha-form" role="group" aria-label="Add activity item">
      <h3>Add activity item</h3>
      {done && <div className="banner ok" role="status">{done}</div>}
      {formError && <ErrorBanner message={formError} />}
      <Select label="Kind of item" value={form.kind} onChange={v => { set({ kind: v }); setErrors(e => ({ ...e, kind: undefined, target: undefined })); }} error={errors.kind}
        options={[{ value: '', label: 'Choose a kind…', disabled: true }, ...ADD_KINDS.map(k => ({ value: k.kind, label: `${k.label} (${k.segment})` }))]} />
      {kind && <p className="hint">{kind.label} points at {TARGET_WORD[kind.target]}. In the app it shows under {kind.segment === 'All only' ? 'All only' : kind.segment}.</p>}

      {target && (
        <div className="stack">
          <h3 style={{ fontSize: 13 }}>{kind ? `Which ${target === 'plan' ? 'plan' : target === 'pick' ? 'vote' : 'group'}?` : ''}</h3>
          {target === 'plan' && <PlanTarget userId={userId} userName={userName} value={form.planId} onPick={planId => { set({ planId }); setErrors(e => ({ ...e, target: undefined })); }} />}
          {target === 'pick' && <PickTarget userId={userId} userName={userName} value={form.pickId} onPick={pickId => { set({ pickId }); setErrors(e => ({ ...e, target: undefined })); }} />}
          {target === 'group' && (
            <>
              <GroupSelect value={form.groupId} onChange={groupId => { set({ groupId }); setErrors(e => ({ ...e, target: undefined })); }} label="Group to invite them to" includeAny={false} />
              <MembershipNote groupId={form.groupId} userId={userId} userName={userName} />
            </>
          )}
          {errors.target && <p className="field-error" role="alert">{errors.target}</p>}
        </div>
      )}

      <div>
        <h3 style={{ fontSize: 13, marginBottom: 6 }}>From (optional)</h3>
        {form.actorId ? (
          <div className="ha-chosen">
            <span>{actorName || form.actorId}</span>
            <button type="button" className="btn small" onClick={() => { set({ actorId: '' }); setActorName(''); }}>Clear</button>
          </div>
        ) : (
          <>
            <button type="button" className="btn small" aria-expanded={choosingActor} onClick={() => setChoosingActor(!choosingActor)}>{choosingActor ? 'Hide people' : 'Choose who it is from'}</button>
            {choosingActor && <div style={{ marginTop: 8 }}><UserSearch label="Search users for “from”" action={u => <button type="button" className="btn small" aria-label={`From ${userLabel(u)}`} onClick={() => { set({ actorId: s(u, 'id') }); setActorName(userLabel(u)); setChoosingActor(false); setErrors(e => ({ ...e, actor: undefined })); }}>Select</button>} /></div>}
          </>
        )}
        <p className="hint" style={{ marginTop: 6 }}>Shown as the person{'’'}s name in the row, such as {'“'}Maya invited you{'”'}. Leave empty for an item with no sender.</p>
        {errors.actor && <p className="field-error" role="alert">{errors.actor}</p>}
      </div>

      <p className="ha-note">No push notification is sent. The item only appears in {userName}{'’'}s Activity.</p>
      <div>
        <button type="button" className="btn primary" disabled={add.isPending} aria-busy={add.isPending} onClick={submit}>{add.isPending ? 'Saving…' : 'Add to Activity'}</button>
      </div>
    </div>
  );
}

// ---- Mark all read / unread ------------------------------------------------------------------------

export function ReadControls({ userId, data }: { userId: string; data: ActivityData | null }) {
  const invalidate = useInvalidate(userId);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const mark = useMutation({
    mutationFn: (read: boolean) => screensApi.setActivityRead({ user_id: userId, read }).then(count => ({ read, count })),
    onSuccess: ({ read, count }) => { setMsg({ ok: true, text: count === 0 ? `Nothing to mark ${read ? 'read' : 'unread'}.` : `Marked ${count} ${count === 1 ? 'item' : 'items'} ${read ? 'read' : 'unread'}.` }); void invalidate(); },
    onError: e => setMsg({ ok: false, text: activityWriteError(e).text }),
  });
  const unread = data?.unread_count ?? 0;
  const read = data ? data.counts.all - unread : 0;
  return (
    <div className="ha-sub" style={{ marginTop: 0 }}>
      <h3>Read state</h3>
      {msg && (msg.ok ? <div className="banner ok" role="status">{msg.text}</div> : <ErrorBanner message={msg.text} />)}
      <div className="ha-links">
        <button type="button" className="btn small" disabled={mark.isPending || unread === 0} aria-busy={mark.isPending} onClick={() => mark.mutate(true)}>Mark all read{data ? ` (${unread})` : ''}</button>
        <button type="button" className="btn small" disabled={mark.isPending || read === 0} aria-busy={mark.isPending} onClick={() => mark.mutate(false)}>Mark all unread{data ? ` (${read})` : ''}</button>
      </div>
      <p className="hint" style={{ marginTop: 6 }}>Applies to every segment of this user{'’'}s feed.</p>
    </div>
  );
}

// ---- Items with Delete -----------------------------------------------------------------------------

export function ItemList({ data, userId, userName }: { data: ActivityData; userId: string; userName: string }) {
  const invalidate = useInvalidate(userId);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const now = Date.now();
  const remove = useMutation({
    mutationFn: (id: string) => screensApi.deleteActivityItem(id),
    onSuccess: () => { setMsg({ ok: true, text: 'Item deleted.' }); void invalidate(); },
    onError: e => { setMsg({ ok: false, text: activityWriteError(e).text }); void invalidate(); },
  });
  return (
    <div className="ha-sub" style={{ marginTop: 0 }}>
      <h3>Items in this segment ({data.items.length})</h3>
      {msg && (msg.ok ? <div className="banner ok" role="status">{msg.text}</div> : <ErrorBanner message={msg.text} />)}
      <ul className="ha-list">
        {data.items.map(item => {
          const row = activityRow(item, now);
          return (
            <li key={item.id} className="ha-item">
              <div className="ha-item-head">
                <Badge>{kindLabel(item.kind)}</Badge>
                {row.unread ? <Badge tone="warn">Unread</Badge> : <Badge>Read</Badge>}
                {!row.available && <Badge tone="bad">Unavailable to the user</Badge>}
              </div>
              <span className="ha-item-title">{row.title}</span>
              <span className="ha-item-sub">{itemTarget(item)} · {when(item.created_at)}</span>
              <div>
                <ConfirmButton label="Delete" prompt={`Delete this item from ${userName}’s Activity? It can’t be undone.`} confirmLabel="Delete item" busy={remove.isPending} onConfirm={() => remove.mutate(item.id)} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
