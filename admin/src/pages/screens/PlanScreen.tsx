import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, peopleApi, screensApi, type Row } from '../../api';
import { PlanPhone } from '../../components/screens/PlanPhone';
import { Badge, ConfirmButton, DataState, ErrorBanner, Field, errorText } from '../../components/ui';
import { n, rec, rows, s } from '../../lib/json';
import { PlanPicker, SubjectBar, type ScreenProps } from './shared';

const REASONS_HINT = 'Weather, Not enough people, Venue closed, or your own words.';

/** Plan detail with the "Who's going" sheet, Figma 4193:3675. Data from admin_get_plan; edit panel cancels the plan. */
export function PlanScreen({ params, setParams }: ScreenProps) {
  const id = params.plan;
  const [sheet, setSheet] = useState(true);
  const query = useQuery({ queryKey: ['screen', 'plan', id], queryFn: () => screensApi.plan(id), enabled: !!id });
  const experienceId = query.data ? s(query.data, 'experience_id') : '';
  const experience = useQuery({ queryKey: ['experience', experienceId], queryFn: () => api.getExperience(experienceId), enabled: !!experienceId, staleTime: 60_000 });

  return (
    <>
      <section className="studio-col" aria-label="Plan preview">
        {!id ? <PlanPicker onPick={plan => setParams({ plan })} /> : (
          <div className="studio-stage">
            <DataState query={query} label="this plan" empty="Plan not found." isEmpty={d => !d}>
              {plan => {
                const onRoster = rows(plan.rsvps).some(row => s(row, 'user_id') === params.as && !row.removed_at);
                const canView = s(plan, 'state') !== 'draft' && (onRoster || s(plan, 'organizer_id') === params.as);
                return (
                <>
                  <SubjectBar kind="Plan" name={`${s(plan, 'experience_name')} · ${s(plan, 'group_name')}`} viewerId={params.as} onChange={() => setParams({ plan: '' })}>
                    {canView && <div className="tabs compact" role="group" aria-label="Plan preview view">
                      <button type="button" className={sheet ? '' : 'on'} aria-pressed={!sheet} onClick={() => setSheet(false)}>Plan</button>
                      <button type="button" className={sheet ? 'on' : ''} aria-pressed={sheet} onClick={() => setSheet(true)}>Who{'’'}s going</button>
                    </div>}
                  </SubjectBar>
                  {!params.as ? <p className="hint">Choose a person to see their plan view.</p> : canView
                    ? <PlanPhone plan={plan} experience={experience.data?.status === 'published' ? experience.data : null} viewerId={params.as} sheet={sheet} />
                    : <div className="banner warn"><strong>This plan isn’t available to you</strong><p>Only people invited to a plan can see it.</p></div>}
                </>
                );
              }}
            </DataState>
          </div>
        )}
      </section>
      <aside className="studio-col" aria-label="Edit this screen">
        <section className="section">
          <h2>Edit this screen</h2>
          {!id ? <p className="hint">Open a plan to change it.</p> : (
            <DataState query={query} label="this plan" empty="Plan not found." isEmpty={d => !d}>
              {plan => <PlanEdit key={id} id={id} plan={plan} />}
            </DataState>
          )}
          <p style={{ marginTop: 12 }}><Link to="/plans" className="btn">Open Plans</Link></p>
        </section>
      </aside>
    </>
  );
}

function PlanEdit({ id, plan }: { id: string; plan: Row }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const state = s(plan, 'state');
  const cancel = useMutation({
    mutationFn: () => peopleApi.cancelPlan(id, reason.trim()),
    onSuccess: () => { setAsking(false); setReason(''); setMsg({ ok: true, text: 'Plan cancelled. Everyone invited is told.' }); void qc.invalidateQueries({ queryKey: ['screen', 'plan', id] }); void qc.invalidateQueries({ queryKey: ['plan', id] }); void qc.invalidateQueries({ queryKey: ['plans'] }); },
    onError: e => { setAsking(false); setMsg({ ok: false, text: errorText(e) }); },
  });
  const rsvps = rows(plan.rsvps);
  const why = s(plan, 'cancel_reason');

  return (
    <div className="stack">
      {msg && (msg.ok ? <div className="banner ok" role="status">{msg.text}</div> : <ErrorBanner message={msg.text} />)}
      <p style={{ margin: 0 }}><Badge tone={state === 'cancelled' ? 'bad' : state === 'sent' ? 'good' : 'warn'}>{state}</Badge> {n(plan, 'current_revision') ? <span className="sub">revision {n(plan, 'current_revision')}</span> : null} · {rsvps.filter(r => !s(r, 'removed_at')).length} on the roster</p>
      {state === 'cancelled' && <p style={{ margin: 0 }}>Cancelled{why ? <>: {why}</> : '.'}</p>}
      {state === 'draft' && <p className="hint">This plan is still a draft. Drafts have no invitees, so they can{'’'}t be cancelled here.</p>}
      {state === 'sent' && <RsvpEdit id={id} plan={plan} />}
      {state === 'sent' && Date.parse(s(rec(plan.revision), 'end_at')) > Date.now() && (
        <>
          <Field label="Reason for cancelling (required)" error={error ?? undefined} hint={error ? undefined : REASONS_HINT}>
            {p => <input {...p} value={reason} maxLength={200} onChange={e => { setReason(e.target.value); setError(null); }} />}
          </Field>
          {asking ? (
            <span className="confirm" role="group" aria-label="Confirm cancelling this plan">
              <span>Cancel this plan for everyone invited?</span>
              <button type="button" className="btn small danger-solid" disabled={cancel.isPending} onClick={() => cancel.mutate()}>{cancel.isPending ? 'Cancelling…' : 'Yes, cancel plan'}</button>
              <button type="button" className="btn small" onClick={() => setAsking(false)}>Keep plan</button>
            </span>
          ) : (
            <div><button type="button" className="btn danger" onClick={() => { if (!reason.trim()) { setError('Enter a reason.'); return; } setAsking(true); }}>Cancel plan…</button></div>
          )}
        </>
      )}
    </div>
  );
}

const ANSWERS = [
  { status: 'going', roundLabel: 'Yes', legacyLabel: 'Going' },
  { status: 'maybe', roundLabel: 'Maybe', legacyLabel: 'Maybe' },
  { status: 'cant_go', roundLabel: 'No', legacyLabel: 'Can’t go' },
] as const;

function RsvpEdit({ id, plan }: { id: string; plan: Row }) {
  const qc = useQueryClient();
  const [invitee, setInvitee] = useState('');
  const [message, setMessage] = useState('');
  const roster = rows(plan.rsvps).filter(row => !row.removed_at && s(row, 'user_id') !== s(plan, 'organizer_id'));
  const selected = roster.find(row => s(row, 'user_id') === invitee);
  const round = plan.is_round === true;
  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['screen', 'plan', id] }),
      qc.invalidateQueries({ queryKey: ['plan', id] }),
      qc.invalidateQueries({ queryKey: ['plans'] }),
      qc.invalidateQueries({ queryKey: ['screen', 'home'] }),
    ]);
  };
  const change = useMutation({
    mutationFn: (status: (typeof ANSWERS)[number]['status']) => screensApi.setRsvp({
      user_id: invitee, plan_id: id, revision: n(plan, 'current_revision'), status,
    }),
    onSuccess: async () => { setMessage('RSVP updated.'); await refresh(); },
    onError: async () => { setMessage(''); await refresh(); },
  });
  if (Date.parse(s(rec(plan.revision), 'start_at')) <= Date.now()) {
    return <p className="hint">This plan has started, so answers are closed.</p>;
  }
  if (!roster.length) return null;

  return (
    <div className="stack">
      <h3>Change an RSVP</h3>
      <Field label="Invitee">{props => (
        <select {...props} value={invitee} disabled={change.isPending} onChange={event => {
          setInvitee(event.target.value); change.reset(); setMessage('');
        }}>
          <option value="">Choose an invitee</option>
          {roster.map(row => <option key={s(row, 'user_id')} value={s(row, 'user_id')}>{s(row, 'display_name') || 'Unnamed invitee'}</option>)}
        </select>
      )}</Field>
      {selected && <div className="actions">
        {ANSWERS.filter(a => round || a.status !== 'maybe').map(a => (
          <ConfirmButton key={`${invitee}-${a.status}`} label={round ? a.roundLabel : a.legacyLabel}
            prompt={`Change ${s(selected, 'display_name') || 'this invitee'}’s RSVP to ${round ? a.roundLabel : a.legacyLabel}?`}
            confirmLabel="Change RSVP" danger={false} busy={change.isPending || s(selected, 'status') === a.status}
            onConfirm={() => { setMessage(''); change.mutate(a.status); }} />
        ))}
      </div>}
      {change.isPending && <p role="status">Saving RSVP…</p>}
      {change.isError && <ErrorBanner message={errorText(change.error)} />}
      {message && <p className="banner ok" role="status">{message}</p>}
    </div>
  );
}
