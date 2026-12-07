import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { peopleApi } from '../api';
import { GroupSelect } from '../components/pickers';
import { Badge, DataState, ErrorBanner, Field, MoreFields, PageHead, Pager, Select, Table, errorText } from '../components/ui';
import { n, rec, rows, s, when } from '../lib/json';

const SIZE = 25;
const STATES = [{ value: '', label: 'All states' }, { value: 'draft', label: 'Draft' }, { value: 'sent', label: 'Sent' }, { value: 'cancelled', label: 'Cancelled' }];
// RSVPs are read-only: the backend has no admin_set_rsvp.
const RSVP = [{ value: 'going', label: 'Going' }, { value: 'maybe', label: 'Maybe' }, { value: 'cant_go', label: "Can't go" }, { value: 'awaiting', label: 'Awaiting' }];

export function Plans() {
  const [group, setGroup] = useState('');
  const [state, setState] = useState('');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const query = useQuery({ queryKey: ['plans', group, state, page], queryFn: () => peopleApi.listPlans({ group_id: group, state, lim: SIZE, off: page * SIZE }), placeholderData: keepPreviousData });
  return (
    <>
      <PageHead title="Plans" />
      <div className="toolbar">
        <GroupSelect value={group} onChange={v => { setGroup(v); setPage(0); }} />
        <Select label="State" value={state} onChange={v => { setState(v); setPage(0); }} options={STATES} />
      </div>
      <DataState query={query} label="plans" empty="No plans match." isEmpty={d => d.length === 0}>
        {plans => (<>
          <Table caption="Plans">
            <thead><tr><th>Activity</th><th>Group</th><th>Organizer</th><th>When</th><th>State</th><th>RSVPs</th><th><span className="sr">Open</span></th></tr></thead>
            <tbody>{plans.map(p => (
              <tr key={s(p, 'id')}><td>{s(p, 'experience_name')}</td><td>{s(p, 'group_name')}</td><td>{s(p, 'organizer_name')}</td><td>{when(p.start_at)}</td>
                <td><Badge tone={s(p, 'state') === 'cancelled' ? 'bad' : s(p, 'state') === 'sent' ? 'good' : 'warn'}>{s(p, 'state')}</Badge></td>
                <td>{n(p, 'going')} going, {n(p, 'maybe')} maybe, {n(p, 'cant_go')} can't, {n(p, 'awaiting')} awaiting{n(p, 'needs_reconfirm') > 0 && <> ({n(p, 'needs_reconfirm')} to reconfirm)</>}</td>
                <td><button type="button" className="btn small" aria-label={`Open plan ${s(p, 'experience_name')}`} onClick={() => setSelected(s(p, 'id'))}>Open</button></td></tr>
            ))}</tbody>
          </Table>
          <Pager page={page} onPage={setPage} count={plans.length} size={SIZE} />
        </>)}
      </DataState>
      {selected && <PlanDetail key={selected} id={selected} onClose={() => setSelected(null)} />}
    </>
  );
}

function PlanDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['plan', id], queryFn: () => peopleApi.getPlan(id) });
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['plan', id] }); void qc.invalidateQueries({ queryKey: ['plans'] }); };
  const cancel = useMutation({ mutationFn: () => peopleApi.cancelPlan(id, reason.trim()), onSuccess: () => { setAsking(false); setMsg({ ok: true, text: 'Plan cancelled.' }); refresh(); }, onError: e => setMsg({ ok: false, text: errorText(e) }) });

  return (
    <section className="section" style={{ marginTop: 16 }} aria-label="Plan detail">
      <div className="pagehead"><h2>Plan</h2><button type="button" className="btn small" onClick={onClose}>Close</button></div>
      {msg && (msg.ok ? <div className="banner ok" role="status">{msg.text}</div> : <ErrorBanner message={msg.text} />)}
      <DataState query={query} label="this plan" empty="Plan not found." isEmpty={d => !d}>
        {raw => {
          const p = raw; // flat object
          const rev = rec(raw.revision);
          const list = rows(raw.rsvps);
          const cancelled = s(p, 'state') === 'cancelled';
          return (<>
            <p><strong>{s(p, 'experience_name')}</strong> ({s(p, 'experience_category')}) <Badge tone={cancelled ? 'bad' : 'neutral'}>{s(p, 'state')}</Badge></p>
            <p>{s(p, 'group_name')} · organized by {s(p, 'organizer_name')}{cancelled && s(p, 'cancel_reason') && <> · cancelled because: {s(p, 'cancel_reason')}</>}</p>
            <p>{when(rev.start_at)} to {when(rev.end_at)} ({s(rev, 'time_zone') || 'America/Chicago'}) · Meeting point: {s(rev, 'meeting_point') || 'none'} · Revision {s(rev, 'revision')}</p>
            <h3>RSVPs ({list.length})</h3>
            {list.length === 0 ? <p className="hint">No RSVPs.</p> : (
              <Table caption="RSVPs"><thead><tr><th>Person</th><th>Status</th><th>Revision</th></tr></thead>
                <tbody>{list.map(r => {
                  const uid = s(r, 'user_id'); const name = s(r, 'display_name') || uid;
                  return <tr key={uid}><td>{name}</td><td>{s(r, 'removed_at') ? 'Left the group' : (RSVP.find(o => o.value === s(r, 'status'))?.label ?? (s(r, 'status') || 'Unknown'))}</td><td>{s(r, 'revision')}</td></tr>;
                })}</tbody></Table>
            )}
            {!cancelled && (asking ? (
              <div className="row" style={{ marginTop: 12 }}>
                <Field label="Reason for cancelling (required)" error={reasonError ?? undefined}>{pr => <input {...pr} value={reason} onChange={e => setReason(e.target.value)} />}</Field>
                <button type="button" className="btn danger-solid" disabled={cancel.isPending} onClick={() => { if (!reason.trim()) { setReasonError('Enter a reason.'); return; } setReasonError(null); cancel.mutate(); }}>{cancel.isPending ? 'Cancelling…' : 'Cancel plan'}</button>
                <button type="button" className="btn" onClick={() => setAsking(false)}>Keep plan</button>
              </div>
            ) : <div style={{ marginTop: 12 }}><button type="button" className="btn danger" onClick={() => setAsking(true)}>Cancel plan…</button></div>)}
            <MoreFields row={raw} shown={['id', 'group_name', 'organizer_name', 'experience_name', 'experience_category', 'state', 'cancel_reason', 'revision', 'rsvps']} />
          </>);
        }}
      </DataState>
    </section>
  );
}
