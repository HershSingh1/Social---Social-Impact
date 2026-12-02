import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, peopleApi, type Row } from '../../api';
import { PlanPhone } from '../../components/screens/PlanPhone';
import { Badge, DataState, ErrorBanner, Field, errorText } from '../../components/ui';
import { n, rows, s } from '../../lib/json';
import { PlanPicker, SubjectBar, type ScreenProps } from './shared';

const REASONS_HINT = 'Weather, Not enough people, Venue closed, or your own words.';

/** Plan detail with the "Who's going" sheet, Figma 4193:3675. Data from admin_get_plan; edit panel cancels the plan. */
export function PlanScreen({ params, setParams }: ScreenProps) {
  const id = params.plan;
  const [sheet, setSheet] = useState(true);
  const query = useQuery({ queryKey: ['plan', id], queryFn: () => peopleApi.getPlan(id), enabled: !!id });
  const experienceId = query.data ? s(query.data, 'experience_id') : '';
  const experience = useQuery({ queryKey: ['experience', experienceId], queryFn: () => api.getExperience(experienceId), enabled: !!experienceId, staleTime: 60_000 });
  const reviews = useQuery({ queryKey: ['public-reviews', 'visible', 200], queryFn: () => api.listPublicReviews(false, 200), enabled: !!experienceId, staleTime: 60_000 });
  const listingReviews = (reviews.data ?? []).filter(r => r.experience_id === experienceId);

  return (
    <>
      <section className="studio-col" aria-label="Plan preview">
        {!id ? <PlanPicker onPick={plan => setParams({ plan })} /> : (
          <div className="studio-stage">
            <DataState query={query} label="this plan" empty="Plan not found." isEmpty={d => !d}>
              {plan => (
                <>
                  <SubjectBar kind="Plan" name={`${s(plan, 'experience_name')} · ${s(plan, 'group_name')}`} viewerId={params.as} onChange={() => setParams({ plan: '' })}>
                    <div className="tabs compact" role="group" aria-label="Plan preview view">
                      <button type="button" className={sheet ? '' : 'on'} aria-pressed={!sheet} onClick={() => setSheet(false)}>Plan</button>
                      <button type="button" className={sheet ? 'on' : ''} aria-pressed={sheet} onClick={() => setSheet(true)}>Who{'’'}s going</button>
                    </div>
                  </SubjectBar>
                  {(experience.isError || reviews.isError) && <p className="hint">The listing photo, description or reviews couldn{'’'}t be loaded, so they are left out of the drawing.</p>}
                  <PlanPhone plan={plan} experience={experience.data ?? null} reviews={listingReviews} viewerId={params.as} sheet={sheet} />
                  <p className="hint">Matches Figma {'“'}Plan, who{'’'}s going{'”'} (4193:3675). Times show in the plan{'’'}s zone; in the app they are the viewer{'’'}s. The Yes / Maybe / No answer needs a {'“'}view as{'”'} user; without one no answer is lit.</p>
                </>
              )}
            </DataState>
          </div>
        )}
      </section>
      <aside className="studio-col" aria-label="Edit this screen">
        <section className="section">
          <h2>Edit this screen</h2>
          {!id ? <p className="hint">Open a plan to change it.</p> : (
            <DataState query={query} label="this plan" empty="Plan not found." isEmpty={d => !d}>
              {plan => <PlanEdit id={id} plan={plan} />}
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
    onSuccess: () => { setAsking(false); setReason(''); setMsg({ ok: true, text: 'Plan cancelled. Everyone invited is told.' }); void qc.invalidateQueries({ queryKey: ['plan', id] }); void qc.invalidateQueries({ queryKey: ['plans'] }); },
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
      {state === 'sent' && (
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
          <p className="hint">RSVPs can{'’'}t be changed from the admin. People answer in the app.</p>
        </>
      )}
    </div>
  );
}
