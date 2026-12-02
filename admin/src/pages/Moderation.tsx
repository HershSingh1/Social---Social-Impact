import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type AdminSubmission, type PublicReview } from '../api';
import { Badge, ConfirmButton, DataState, ErrorBanner, Field, KeyValues, PageHead, Table, Tabs, errorText } from '../components/ui';
import { when } from '../lib/json';

type Tab = 'submissions' | 'reports' | 'removals' | 'reviews';
const TABS: { id: Tab; label: string }[] = [
  { id: 'submissions', label: 'Submissions' }, { id: 'reports', label: 'Reports' },
  { id: 'removals', label: 'Removal requests' }, { id: 'reviews', label: 'Public reviews' },
];

export function Moderation() {
  const [tab, setTab] = useState<Tab>('submissions');
  return (
    <>
      <PageHead title="Moderation" />
      <Tabs tabs={TABS} value={tab} onChange={setTab} label="Moderation queues" />
      <div role="tabpanel">
        {tab === 'submissions' && <Submissions />}
        {tab === 'reports' && <Reports />}
        {tab === 'removals' && <Removals />}
        {tab === 'reviews' && <Reviews />}
      </div>
    </>
  );
}

const LABELS: Record<string, string> = {
  name: 'Name', category: 'Category', description: 'Description', address: 'Address', meeting_point: 'Meeting point', price_kind: 'Price type',
  price_min: 'Min price', price_max: 'Max price', timing_kind: 'Timing', hours_text: 'Hours', duration_min: 'Duration (min)', source: 'Source',
  image_url: 'Image', photo_confirmed: 'Photo rights confirmed', lat: 'Latitude', lng: 'Longitude',
};

/** Submission payloads are jsonb written by the app, so show every key rather than a fixed set. */
function PayloadView({ payload }: { payload: Record<string, unknown> }) {
  const entries: [string, unknown][] = Object.entries(payload)
    .filter(([k, v]) => v != null && v !== '' && k !== 'submission_id' && k !== 'experience_id' && k !== 'sessions')
    .map(([k, v]) => [LABELS[k] ?? k, typeof v === 'boolean' ? (v ? 'Yes' : 'No') : v]);
  const sessions = Array.isArray(payload.sessions) ? (payload.sessions as { start_local?: string; end_local?: string }[]) : [];
  if (sessions.length) entries.push(['Sessions (Austin time)', sessions.map(s => `${s.start_local ?? '?'} to ${s.end_local ?? '?'}`).join('; ')]);
  const image = typeof payload.image_url === 'string' ? payload.image_url : null;
  return (<>
    <KeyValues entries={entries} />
    {image && <img className="preview" src={image} alt="Submitted" />}
  </>);
}

function SubmissionCard({ s }: { s: AdminSubmission }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const review = useMutation({
    mutationFn: (d: 'approve' | 'needs_changes' | 'reject') => api.reviewSubmission(s.id, d, reason),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['submissions'] }); void qc.invalidateQueries({ queryKey: ['experiences'] }); },
  });
  const decide = (d: 'approve' | 'needs_changes' | 'reject') => {
    if (d !== 'approve' && !reason.trim()) { setReasonError('Say why, so the author knows what to do next.'); return; }
    setReasonError(null);
    review.mutate(d);
  };
  const name = typeof s.payload.name === 'string' ? s.payload.name : 'Untitled';
  return (
    <article className="item" aria-label={`Submission: ${name}`}>
      <div className="row"><h3>{name}</h3><Badge>{s.kind === 'local_spot' ? 'Local spot' : 'Listing'}</Badge><Badge tone="warn">Pending</Badge></div>
      <p className="sub">From {s.author ?? 'unknown'} on {when(s.created_at)}{s.experience_id && <> · edit of <Link to={`/listings/${s.experience_id}`}>existing listing</Link></>}</p>
      <PayloadView payload={s.payload} />
      <Field label="Reason (required for Needs changes and Reject)" error={reasonError ?? undefined}>
        {p => <textarea {...p} value={reason} onChange={e => setReason(e.target.value)} />}
      </Field>
      {review.isError && <ErrorBanner message={errorText(review.error)} />}
      <div className="row">
        <button type="button" className="btn primary" disabled={review.isPending} onClick={() => decide('approve')}>Approve</button>
        <button type="button" className="btn" disabled={review.isPending} onClick={() => decide('needs_changes')}>Needs changes</button>
        <button type="button" className="btn danger" disabled={review.isPending} onClick={() => decide('reject')}>Reject</button>
        {review.isPending && <span role="status">Saving…</span>}
      </div>
    </article>
  );
}

function Submissions() {
  const query = useQuery({ queryKey: ['submissions', 'pending'], queryFn: () => api.listSubmissions('pending') });
  return (
    <DataState query={query} label="submissions" empty="No pending submissions." isEmpty={d => d.length === 0}>
      {list => <div className="cards">{list.map(s => <SubmissionCard key={s.id} s={s} />)}</div>}
    </DataState>
  );
}

function Reports() {
  const query = useQuery({ queryKey: ['reports'], queryFn: () => api.listReports() });
  return (
    <DataState query={query} label="reports" empty="No open reports." isEmpty={d => d.length === 0}>
      {list => (
        <Table caption="Listing reports">
          <thead><tr><th>Listing</th><th>Issue</th><th>Reported by</th><th>When</th><th>Freshness</th></tr></thead>
          <tbody>{list.map((r, i) => (
            <tr key={`${r.experience_id}-${i}`}>
              <td><Link to={`/listings/${r.experience_id}`}>{r.experience_name}</Link> </td>
              <td>{r.issue}</td><td>{r.reporter ?? 'Unknown'}</td><td>{when(r.created_at)}</td>
              <td>{r.version < r.current_version ? <Badge tone="warn">Stale: listing edited since (v{r.version} to v{r.current_version})</Badge> : <Badge tone="good">Current</Badge>}</td>
            </tr>
          ))}</tbody>
        </Table>
      )}
    </DataState>
  );
}

function Removals() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['removals'], queryFn: api.listRemovalRequests });
  const remove = useMutation({
    mutationFn: (id: string) => api.removeLocalSpot(id),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['removals'] }); void qc.invalidateQueries({ queryKey: ['experiences'] }); },
  });
  return (
    <>
      {remove.isError && <ErrorBanner message={`Couldn't remove: ${errorText(remove.error)}`} />}
      <DataState query={query} label="removal requests" empty="No removal requests." isEmpty={d => d.length === 0}>
        {list => (
          <Table caption="Removal requests">
            <thead><tr><th>Spot</th><th>Requested by</th><th>When</th><th><span className="sr">Action</span></th></tr></thead>
            <tbody>{list.map(r => (
              <tr key={r.experience_id}>
                <td><Link to={`/listings/${r.experience_id}`}>{r.experience_name}</Link></td><td>{r.requested_by ?? 'Unknown'}</td><td>{when(r.created_at)}</td>
                <td><ConfirmButton label="Remove spot" prompt={`Remove ${r.experience_name}?`} confirmLabel="Remove spot" busy={remove.isPending} onConfirm={() => remove.mutate(r.experience_id)} /></td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </DataState>
    </>
  );
}

function ReviewRow({ r }: { r: PublicReview }) {
  const qc = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const hide = useMutation({
    mutationFn: () => api.hidePublicReview(r.id, reason),
    onSuccess: () => { setAsking(false); void qc.invalidateQueries({ queryKey: ['public-reviews'] }); },
  });
  return (
    <article className="item" aria-label={`Review of ${r.experience_name} by ${r.author ?? 'unknown'}`}>
      <div className="row"><h3><Link to={`/listings/${r.experience_id}`}>{r.experience_name}</Link></h3>
        <span>{r.stars} of 5 stars</span>{r.hidden_at ? <Badge tone="bad">Hidden</Badge> : <Badge tone="good">Visible</Badge>}</div>
      {r.tags && r.tags.length > 0 && <div className="badges">{r.tags.map(t => <Badge key={t}>{t}</Badge>)}</div>}
      {r.comment && <p style={{ margin: 0 }}>{r.comment}</p>}
      <p className="sub" style={{ margin: 0 }}>{r.author ?? 'Unknown'} on {when(r.published_at)}{r.hidden_at && <> · hidden {when(r.hidden_at)}</>}</p>
      {hide.isError && <ErrorBanner message={errorText(hide.error)} />}
      {!r.hidden_at && (asking ? (
        <div className="row">
          <Field label="Reason (optional)">{p => <input {...p} value={reason} onChange={e => setReason(e.target.value)} />}</Field>
          <button type="button" className="btn danger-solid" disabled={hide.isPending} onClick={() => hide.mutate()}>{hide.isPending ? 'Hiding…' : 'Hide review'}</button>
          <button type="button" className="btn" onClick={() => setAsking(false)}>Cancel</button>
        </div>
      ) : <div><button type="button" className="btn small danger" onClick={() => setAsking(true)}>Hide</button></div>)}
    </article>
  );
}

function Reviews() {
  const [hidden, setHidden] = useState(false);
  const query = useQuery({ queryKey: ['public-reviews', hidden], queryFn: () => api.listPublicReviews(hidden) });
  return (
    <>
      <label className="check"><input type="checkbox" checked={hidden} onChange={e => setHidden(e.target.checked)} /> Include hidden reviews</label>
      <DataState query={query} label="reviews" empty="No reviews to show." isEmpty={d => d.length === 0}>
        {list => <div className="cards">{list.map(r => <ReviewRow key={r.id} r={r} />)}</div>}
      </DataState>
    </>
  );
}
