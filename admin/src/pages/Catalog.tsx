import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, type ExperienceStatus } from '../api';
import { Badge, DataState, Pager, PageHead, Select, Table, TextField, useDebounced } from '../components/ui';
import { needsChecking } from '../lib/checking';

const SIZE = 25;
const STATUS_TONE = { pending: 'warn', published: 'good', draft: 'warn', hidden: 'warn', removed: 'bad' } as const;
export const StatusBadge = ({ status }: { status: ExperienceStatus }) => <Badge tone={STATUS_TONE[status]}>{status[0]!.toUpperCase() + status.slice(1)}</Badge>;

export function Catalog() {
  const nav = useNavigate();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<ExperienceStatus | ''>('');
  const [placeholderOnly, setPlaceholderOnly] = useState(false);
  const [page, setPage] = useState(0);
  const q = useDebounced(search.trim());
  const query = useQuery({
    queryKey: ['experiences', q, status, placeholderOnly, page],
    queryFn: () => api.listExperiences({ search: q, status, placeholder_only: placeholderOnly, lim: SIZE, off: page * SIZE }),
    placeholderData: keepPreviousData,
  });
  const reset = () => setPage(0);

  return (
    <>
      <PageHead title="Catalog"><Link to="/listings/new" className="btn primary">New listing</Link></PageHead>
      <div className="toolbar" role="search">
        <TextField label="Search by name" value={search} onChange={v => { setSearch(v); reset(); }} />
        <Select label="Status" value={status} onChange={v => { setStatus(v); reset(); }}
          options={[{ value: '', label: 'All' }, ...(['draft', 'published', 'hidden', 'removed'] as const).map(v => ({ value: v, label: v[0]!.toUpperCase() + v.slice(1) }))]} />
        <label className="check"><input type="checkbox" checked={placeholderOnly} onChange={e => { setPlaceholderOnly(e.target.checked); reset(); }} /> Needs checking only</label>
      </div>
      <DataState query={query} label="listings" empty="No listings match these filters." isEmpty={d => d.length === 0}>
        {rows => (
          <>
            <Table caption="Listings">
              <thead><tr><th>Name</th><th>Category</th><th>Status</th><th>Checked</th><th>Needs checking</th></tr></thead>
              <tbody>
                {rows.map(e => {
                  const reasons = needsChecking(e);
                  return (
                    <tr key={e.id} className="click" onClick={() => nav(`/listings/${e.id}`)}>
                      <td><Link to={`/listings/${e.id}`} onClick={ev => ev.stopPropagation()}>{e.name}</Link>{e.origin === 'local_spot' && <div className="sub">Local spot</div>}</td>
                      <td>{e.category}</td>
                      <td><StatusBadge status={e.status} /></td>
                      <td>{e.checked_on ?? 'Never'}</td>
                      <td><div className="badges">{reasons.length === 0 ? <span className="sub">None</span> : reasons.map(r => <Badge key={r} tone="warn">{r}</Badge>)}</div></td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <Pager page={page} onPage={setPage} count={rows.length} size={SIZE} />
          </>
        )}
      </DataState>
    </>
  );
}
