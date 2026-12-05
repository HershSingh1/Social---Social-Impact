import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, api, type Experience, type PriceKind, type TimingKind } from '../api';
import { Badge, DataState, ErrorBanner, Field, PageHead, Select, TextField, errorText } from '../components/ui';
import { fieldMessages, parseFieldErrors } from '../lib/errors';
import { CATEGORIES, EMPTY_FORM, buildPayload, formFromExperience, validateForm, type ListingForm } from '../lib/listingForm';
import { needsChecking } from '../lib/checking';
import { StatusBadge } from './Catalog';
import { AppPreview } from '../components/AppPreview';

type SettableStatus = 'draft' | 'published' | 'hidden';

export function ListingEditor() {
  const { id } = useParams();
  const query = useQuery({ queryKey: ['experience', id], queryFn: () => api.getExperience(id!), enabled: !!id });
  if (!id) return <Editor key="new" existing={null} />;
  return (
    <>
      <p><Link to="/catalog">Back to catalog</Link></p>
      <DataState query={query} label="this listing" empty="Listing not found." isEmpty={d => !d}>
        {e => <Editor key={`${e.id}`} existing={e} />}
      </DataState>
    </>
  );
}

function Editor({ existing }: { existing: Experience | null }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [form, setForm] = useState<ListingForm>(existing ? formFromExperience(existing) : EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [version, setVersion] = useState(existing?.version ?? 0);
  const [status, setStatus] = useState<SettableStatus>(existing && existing.status !== 'removed' && existing.status !== 'pending' ? existing.status : 'draft');
  // One key per create form; a retry after a network failure must not create a second listing.
  const clientKey = useRef(crypto.randomUUID());
  const inFlight = useRef(false);

  const set = <K extends keyof ListingForm>(k: K, v: ListingForm[K]) => setForm(f => ({ ...f, [k]: v }));
  const err = (k: string) => fieldErrors[k];

  const afterWrite = () => { void qc.invalidateQueries({ queryKey: ['experiences'] }); void qc.invalidateQueries({ queryKey: ['experience'] }); };

  const save = useMutation({
    mutationFn: async () => {
      // Create carries the chosen status (the server defaults to draft). An update omits it so a stale
      // select can't undo a status change made with the buttons below.
      return api.saveExperience({
        client_key: clientKey.current, payload: { ...buildPayload(form), ...(existing ? {} : { status }) },
        ...(existing ? { id: existing.id, expected_version: version } : {}),
      });
    },
    onSuccess: res => {
      clientKey.current = crypto.randomUUID(); // the next save is a new request
      setVersion(res.version); setFieldErrors({}); setFormError(null); setConflict(false); setNotice('Saved.');
      afterWrite();
      if (!existing) nav(`/listings/${res.id}`, { replace: true });
    },
    onError: e => {
      setNotice(null);
      if (e instanceof ApiError && e.isVersionConflict) { setConflict(true); return; }
      if (e instanceof ApiError && e.isInvalidListing) {
        setFieldErrors(fieldMessages(parseFieldErrors(e.details)));
        setFormError('Some fields need attention.');
        return;
      }
      if (e instanceof ApiError && e.isKeyReused) {
        clientKey.current = crypto.randomUUID();
        setFormError('That request was already used with different contents. Press Save again to send it as a new one.');
        return;
      }
      setFormError(errorText(e));
    },
    onSettled: () => { inFlight.current = false; },
  });

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (inFlight.current || save.isPending) return; // the ref closes the gap before React re-renders the disabled state
    const local = validateForm(form);
    setFieldErrors(local);
    if (Object.keys(local).length) { setFormError('Some fields need attention.'); return; }
    setFormError(null); setConflict(false);
    inFlight.current = true;
    save.mutate();
  };

  const setStatusNow = useMutation({
    mutationFn: (s: SettableStatus) => api.setExperienceStatus({ id: existing!.id, status: s, expected_version: version }),
    onSuccess: (v, s) => { setVersion(v); setStatus(s); setNotice(`Status is now ${s}.`); setFormError(null); setConflict(false); afterWrite(); },
    onError: e => {
      if (e instanceof ApiError && e.isVersionConflict) setConflict(true); else setFormError(errorText(e));
    },
  });

  const busy = save.isPending || setStatusNow.isPending;
  const removed = existing?.status === 'removed';
  const priced = form.price_kind === 'exact' || form.price_kind === 'estimated';
  const categories = form.category && !CATEGORIES.includes(form.category as never) ? [form.category, ...CATEGORIES] : [...CATEGORIES];
  const reasons = existing ? needsChecking(buildPayload(form)) : [];

  return (
    <div className="editor">
    <form onSubmit={submit} noValidate aria-label={existing ? 'Edit listing' : 'New listing'}>
      <PageHead title={existing ? existing.name : 'New listing'}>
        {existing && <StatusBadge status={existing.status} />}
        {existing?.origin === 'local_spot' && <Badge>Local spot</Badge>}
      </PageHead>

      {conflict && (
        <div className="banner warn" role="alert">
          <span>Someone else changed this listing. Reload to see their changes.</span>
          <button type="button" className="btn small" onClick={() => window.location.reload()}>Reload</button>
        </div>
      )}
      {formError && <ErrorBanner message={formError} />}
      {notice && <div className="banner ok" role="status">{notice}</div>}
      {reasons.length > 0 && <div className="banner warn" role="note">Needs checking: {reasons.join(', ')}.</div>}

      <section className="section" aria-labelledby="s-basics">
        <h2 id="s-basics">Basics</h2>
        <div className="grid">
          <TextField label="Name" value={form.name} onChange={v => set('name', v)} error={err('name')} />
          <Select label="Category" value={form.category} onChange={v => set('category', v)} error={err('category')}
            options={[{ value: '', label: 'Choose…' }, ...categories.map(c => ({ value: c, label: c }))]} />
          <TextField label="Provider" value={form.provider_name} onChange={v => set('provider_name', v)} error={err('provider_name')} />
          <div className="wide"><Field label="Description" error={err('description')} hint={`${form.description.length} of 2000 characters`}>
            {p => <textarea {...p} value={form.description} onChange={e => set('description', e.target.value)} />}
          </Field></div>
          <TextField label="Image URL" type="url" inputMode="url" value={form.image_url} onChange={v => set('image_url', v)} error={err('image_url')} />
          <div className="wide">
            {form.image_url.trim() ? <img className="preview" src={form.image_url.trim()} alt={`Preview of ${form.name || 'listing'}`} /> : <p className="hint">No image set.</p>}
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="s-loc">
        <h2 id="s-loc">Location</h2>
        <div className="grid">
          <TextField label="Address" value={form.address} onChange={v => set('address', v)} error={err('address')} />
          <TextField label="Area" value={form.area} onChange={v => set('area', v)} error={err('area')} />
          <TextField label="Meeting point" value={form.meeting_point} onChange={v => set('meeting_point', v)} error={err('meeting_point')} />
          <TextField label="Latitude" inputMode="decimal" value={form.lat} onChange={v => set('lat', v)} error={err('lat')} />
          <TextField label="Longitude" inputMode="decimal" value={form.lng} onChange={v => set('lng', v)} error={err('lng')} />
        </div>
      </section>

      <section className="section" aria-labelledby="s-price">
        <h2 id="s-price">Price</h2>
        <div className="grid">
          <Select<PriceKind> label="Price type" value={form.price_kind} onChange={v => set('price_kind', v)} error={err('price_kind')}
            options={[{ value: 'unknown', label: 'Unknown' }, { value: 'free', label: 'Free' }, { value: 'exact', label: 'Exact' }, { value: 'estimated', label: 'Estimated' }]} />
          {priced && <>
            <TextField label="Minimum price (USD)" inputMode="decimal" value={form.price_min} onChange={v => set('price_min', v)} error={err('price_min')} />
            <TextField label="Maximum price (USD)" inputMode="decimal" value={form.price_max} onChange={v => set('price_max', v)} error={err('price_max')} />
          </>}
        </div>
      </section>

      <section className="section" aria-labelledby="s-timing">
        <h2 id="s-timing">Timing</h2>
        <div className="grid">
          <Select<TimingKind> label="Timing type" value={form.timing_kind} onChange={v => set('timing_kind', v)} error={err('timing_kind')}
            options={[{ value: 'unknown', label: 'Unknown' }, { value: 'flexible', label: 'Flexible (opening hours)' }, { value: 'fixed', label: 'Fixed sessions' }]} />
          <TextField label="Duration (minutes)" inputMode="numeric" value={form.duration_min} onChange={v => set('duration_min', v)} error={err('duration_min')} />
        </div>
        {form.timing_kind === 'flexible' && <div style={{ marginTop: 12 }}><TextField label="Opening hours" value={form.hours_text} onChange={v => set('hours_text', v)} error={err('hours_text')} /></div>}
        {form.timing_kind === 'fixed' && (
          <fieldset style={{ marginTop: 12, border: 0, padding: 0 }}>
            <legend>Sessions (Austin time, America/Chicago)</legend>
            {form.sessions.map((s, i) => (
              <div className="session" key={i}>
                <TextField label={`Session ${i + 1} start`} type="datetime-local" value={s.start_local} onChange={v => set('sessions', form.sessions.map((x, j) => (j === i ? { ...x, start_local: v } : x)))} />
                <TextField label={`Session ${i + 1} end`} type="datetime-local" value={s.end_local} onChange={v => set('sessions', form.sessions.map((x, j) => (j === i ? { ...x, end_local: v } : x)))} />
                <button type="button" className="btn small danger" aria-label={`Remove session ${i + 1}`} onClick={() => set('sessions', form.sessions.filter((_, j) => j !== i))}>Remove</button>
              </div>
            ))}
            {err('sessions') && <p className="field-error">{err('sessions')}</p>}
            <button type="button" className="btn small" onClick={() => set('sessions', [...form.sessions, { start_local: '', end_local: '' }])}>Add session</button>
          </fieldset>
        )}
      </section>

      <section className="section" aria-labelledby="s-book">
        <h2 id="s-book">Booking</h2>
        <div className="grid">
          <Select label="Booking required" value={form.booking_required} onChange={v => set('booking_required', v)}
            options={[{ value: 'unknown', label: 'Not known' }, { value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} error={err('booking_required')} />
          <TextField label="Booking URL" type="url" inputMode="url" value={form.booking_url} onChange={v => set('booking_url', v)} error={err('booking_url')} />
        </div>
      </section>

      <section className="section" aria-labelledby="s-prov">
        <h2 id="s-prov">Provenance</h2>
        <div className="grid">
          <TextField label="Source" value={form.source} onChange={v => set('source', v)} error={err('source')} hint="Rows that still need checking start with PLACEHOLDER:" />
          <TextField label="Last checked on" type="date" value={form.checked_on} onChange={v => set('checked_on', v)} error={err('checked_on')} />
        </div>
      </section>

      <section className="section" aria-labelledby="s-status">
        <h2 id="s-status">Status</h2>
        {removed ? <p>This listing was removed and can't be changed here.</p> : (
          <div className="row">
            <Select<SettableStatus> label="Status" value={status} onChange={setStatus}
              options={[{ value: 'draft', label: 'Draft' }, { value: 'published', label: 'Published' }, { value: 'hidden', label: 'Hidden' }]} />
            {existing && <>
              <button type="button" className="btn small" disabled={busy} onClick={() => setStatusNow.mutate(status)}>Apply status</button>
              <button type="button" className="btn small primary" disabled={busy || existing.status === 'published'} onClick={() => setStatusNow.mutate('published')}>Publish</button>
              <button type="button" className="btn small" disabled={busy} onClick={() => setStatusNow.mutate('hidden')}>Hide</button>
              <button type="button" className="btn small" disabled={busy} onClick={() => setStatusNow.mutate('draft')}>Move to draft</button>
            </>}
          </div>
        )}
        {existing && <p className="hint">Status changes apply immediately. Unsaved edits above are not included.</p>}
        {!existing && <p className="hint">New listings are saved with this status. Draft keeps it out of the app.</p>}
      </section>

      <div className="row">
        <button type="submit" className="btn primary" disabled={busy} aria-busy={save.isPending}>{save.isPending ? 'Saving…' : 'Save listing'}</button>
        <Link to="/catalog" className="btn">Cancel</Link>
      </div>
    </form>
    <AppPreview form={form} />
    </div>
  );
}
