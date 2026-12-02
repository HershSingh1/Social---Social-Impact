import { useRef, useState } from 'react';
import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, api, type Collection } from '../api';
import { Badge, ConfirmButton, DataState, ErrorBanner, PageHead, Table, TextField, errorText, useDebounced } from '../components/ui';
import { chicagoToday, seasonOf } from '../lib/collections';
import { fieldMessages, parseFieldErrors } from '../lib/errors';

const SEASON = { live: ['Live today', 'good'], upcoming: ['Upcoming', 'warn'], ended: ['Ended', 'neutral'] } as const;

export function Collections() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['collections'], queryFn: api.listCollections });
  const [editing, setEditing] = useState<Collection | 'new' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const del = useMutation({
    mutationFn: (id: string) => api.deleteCollection(id),
    onSuccess: () => { setNotice('Collection deleted.'); setEditing(null); void qc.invalidateQueries({ queryKey: ['collections'] }); },
    onError: e => setNotice(`Couldn't delete: ${errorText(e)}`),
  });
  const now = new Date();

  return (
    <>
      <PageHead title="Collections">
        <button type="button" className="btn primary" onClick={() => { setNotice(null); setEditing('new'); }}>New collection</button>
      </PageHead>
      <p className="hint">Live means today's Austin date ({chicagoToday(now)}) is between the start and end dates.</p>
      {notice && <div className="banner ok" role="status">{notice}</div>}
      <DataState query={query} label="collections" empty="No collections yet." isEmpty={d => d.length === 0}>
        {cols => (
          <Table caption="Collections">
            <thead><tr><th>Name</th><th>Curator</th><th>Dates</th><th>Review on</th><th>Items</th><th>Season</th><th><span className="sr">Actions</span></th></tr></thead>
            <tbody>
              {cols.map(c => {
                const [label, tone] = SEASON[seasonOf(c, now)];
                return (
                  <tr key={c.id}>
                    <td>{c.name}</td><td>{c.curator_name}</td><td>{c.starts_on} to {c.ends_on}</td><td>{c.review_on}</td><td>{c.item_count}</td>
                    <td><Badge tone={tone}>{label}</Badge></td>
                    <td><div className="row">
                      <button type="button" className="btn small" aria-label={`Edit ${c.name}`} onClick={() => { setNotice(null); setEditing(c); }}>Edit</button>
                      <ConfirmButton label="Delete" prompt={`Delete ${c.name}?`} confirmLabel="Delete collection" busy={del.isPending} onConfirm={() => del.mutate(c.id)} />
                    </div></td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </DataState>
      {editing && <CollectionForm key={editing === 'new' ? 'new' : editing.id} initial={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function CollectionForm({ initial, onClose }: { initial: Collection | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [saved, setSaved] = useState<Collection | null>(initial);
  const [f, setF] = useState({ name: initial?.name ?? '', curator_name: initial?.curator_name ?? '', starts_on: initial?.starts_on ?? '', ends_on: initial?.ends_on ?? '', review_on: initial?.review_on ?? '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const key = useRef(crypto.randomUUID());
  const inFlight = useRef(false);

  const save = useMutation({
    mutationFn: async () => {
      const id = await api.saveCollection({ client_key: key.current, ...f, ...(saved ? { id: saved.id } : {}) });
      return id;
    },
    onSuccess: id => {
      key.current = crypto.randomUUID();
      setErrors({}); setFormError(null);
      setSaved(s => ({ item_count: 0, experience_ids: [], ...s, ...f, id: typeof id === 'string' ? id : s!.id }));
      void qc.invalidateQueries({ queryKey: ['collections'] });
    },
    onError: e => {
      if (e instanceof ApiError) {
        const m = fieldMessages(parseFieldErrors(e.details)); // invalid_collection carries {field: code}
        if (Object.keys(m).length) setErrors(m);
        if (e.isKeyReused) key.current = crypto.randomUUID();
      }
      setFormError(errorText(e));
    },
    onSettled: () => { inFlight.current = false; },
  });

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (inFlight.current || save.isPending) return;
    const local: Record<string, string> = {};
    if (!f.name.trim()) local.name = 'Enter a name.';
    if (!f.curator_name.trim()) local.curator_name = 'Enter a curator.';
    if (!f.starts_on) local.starts_on = 'Choose a start date.';
    if (!f.ends_on) local.ends_on = 'Choose an end date.';
    else if (f.starts_on && f.ends_on < f.starts_on) local.ends_on = 'The end date can\'t be before the start.';
    if (!f.review_on) local.review_on = 'Choose a review date.';
    setErrors(local);
    if (Object.keys(local).length) return;
    inFlight.current = true;
    save.mutate();
  };

  return (
    <section className="section" aria-label={saved ? `Edit ${saved.name}` : 'New collection'} style={{ marginTop: 16 }}>
      <h2>{saved ? 'Edit collection' : 'New collection'}</h2>
      <form onSubmit={submit} noValidate>
        {formError && <ErrorBanner message={formError} />}
        <div className="grid">
          <TextField label="Name" value={f.name} onChange={v => setF({ ...f, name: v })} error={errors.name} />
          <TextField label="Curator" value={f.curator_name} onChange={v => setF({ ...f, curator_name: v })} error={errors.curator_name} />
          <TextField label="Starts on" type="date" value={f.starts_on} onChange={v => setF({ ...f, starts_on: v })} error={errors.starts_on} />
          <TextField label="Ends on" type="date" value={f.ends_on} onChange={v => setF({ ...f, ends_on: v })} error={errors.ends_on} />
          <TextField label="Review on" type="date" value={f.review_on} onChange={v => setF({ ...f, review_on: v })} error={errors.review_on} hint="When someone should re-check this collection." />
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <button type="submit" className="btn primary" disabled={save.isPending} aria-busy={save.isPending}>{save.isPending ? 'Saving…' : 'Save collection'}</button>
          <button type="button" className="btn" onClick={onClose}>Close</button>
          {save.isSuccess && !save.isPending && <span role="status">Saved.</span>}
        </div>
      </form>
      {saved ? <ItemPicker collection={saved} /> : <p className="hint">Save the collection first, then add listings to it.</p>}
    </section>
  );
}

function ItemPicker({ collection }: { collection: Collection }) {
  const qc = useQueryClient();
  const [ids, setIds] = useState<string[]>(collection.experience_ids);
  const [base, setBase] = useState<string[]>(collection.experience_ids); // what the server has, so Save items disables after a save
  const [search, setSearch] = useState('');
  const [includeAll, setIncludeAll] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const q = useDebounced(search.trim());

  const results = useQuery({
    queryKey: ['picker', q, includeAll],
    queryFn: () => api.listExperiences({ search: q, status: includeAll ? '' : 'published', placeholder_only: false, lim: 15, off: 0 }),
    placeholderData: keepPreviousData,
  });
  // The collection RPC returns ids only, so names come from the experience cache (shared with the editor).
  const names = useQueries({ queries: ids.map(id => ({ queryKey: ['experience', id], queryFn: () => api.getExperience(id), staleTime: 60_000 })) });
  const nameOf = (id: string, i: number) => names[i]?.data?.name ?? results.data?.find(e => e.id === id)?.name ?? (names[i]?.isError ? 'Listing (name unavailable)' : 'Loading…');

  const dirty = ids.length !== base.length || ids.some(i => !base.includes(i));
  const save = useMutation({
    mutationFn: () => api.setCollectionItems(collection.id, ids),
    onSuccess: () => { setBase(ids); setMessage('Items saved.'); void qc.invalidateQueries({ queryKey: ['collections'] }); },
    onError: e => setMessage(`Couldn't save items: ${errorText(e)}`),
  });

  return (
    <div style={{ marginTop: 20 }}>
      <h3>Listings in this collection ({ids.length})</h3>
      {ids.length === 0 ? <p className="hint">None yet.</p> : (
        <ul className="picker-list">
          {ids.map((id, i) => (
            <li key={id}><span>{nameOf(id, i)}</span>
              <button type="button" className="btn small" aria-label={`Remove ${nameOf(id, i)}`} onClick={() => setIds(ids.filter(x => x !== id))}>Remove</button></li>
          ))}
        </ul>
      )}
      <div className="toolbar" style={{ marginTop: 12 }}>
        <TextField label="Search listings to add" value={search} onChange={setSearch} />
        <label className="check"><input type="checkbox" checked={includeAll} onChange={e => setIncludeAll(e.target.checked)} /> Include unpublished</label>
      </div>
      <DataState query={results} label="listings" empty="No listings match." isEmpty={d => d.length === 0}>
        {list => (
          <ul className="picker-list">
            {list.map(e => (
              <li key={e.id}><span>{e.name} <span className="sub">({e.status})</span></span>
                <button type="button" className="btn small" disabled={ids.includes(e.id)} aria-label={`Add ${e.name}`} onClick={() => setIds([...ids, e.id])}>{ids.includes(e.id) ? 'Added' : 'Add'}</button></li>
            ))}
          </ul>
        )}
      </DataState>
      <div className="row" style={{ marginTop: 12 }}>
        <button type="button" className="btn primary" disabled={!dirty || save.isPending} aria-busy={save.isPending} onClick={() => { setMessage(null); save.mutate(); }}>{save.isPending ? 'Saving…' : 'Save items'}</button>
        {message && <span role="status">{message}</span>}
      </div>
    </div>
  );
}
