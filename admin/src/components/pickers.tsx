import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { peopleApi, type Row } from '../api';
import { s } from '../lib/json';
import { DataState, Select, TextField, useDebounced } from './ui';

export const userLabel = (u: Row) => s(u, 'display_name', 'name') || s(u, 'email') || s(u, 'id');

/** Searchable user list; `action` renders the per-row control (Add, Select, a checkbox...). */
export function UserSearch({ action, label = 'Search users' }: { action: (u: Row) => React.ReactNode; label?: string }) {
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const query = useQuery({ queryKey: ['users', q, 0, 'picker'], queryFn: () => peopleApi.listUsers({ search: q, lim: 15, off: 0 }), placeholderData: keepPreviousData });
  return (
    <div>
      <TextField label={label} value={search} onChange={setSearch} />
      <DataState query={query} label="users" empty="No users match." isEmpty={d => d.length === 0}>
        {users => (
          <ul className="picker-list" style={{ marginTop: 8 }}>
            {users.map(u => (
              <li key={s(u, 'id')}><span>{userLabel(u)} <span className="sub">{s(u, 'email')}</span></span>{action(u)}</li>
            ))}
          </ul>
        )}
      </DataState>
    </div>
  );
}

/** Group dropdown for filters. Loads up to 200 groups; plenty for a friends app. */
export function GroupSelect({ value, onChange, label = 'Group', includeAny = true, anyLabel }: { value: string; onChange: (v: string) => void; label?: string; includeAny?: boolean; anyLabel?: string }) {
  const query = useQuery({ queryKey: ['groups', 'all-for-select'], queryFn: () => peopleApi.listGroups({ search: '', include_archived: true, lim: 200, off: 0 }) });
  const opts = (query.data ?? []).map(g => ({ value: s(g, 'id'), label: s(g, 'name') || s(g, 'id') }));
  return (
    <div>
      <Select label={label} value={value} onChange={onChange} options={[{ value: '', label: anyLabel ?? (includeAny ? 'All groups' : 'Choose a group…') }, ...opts]} />
      {query.isError && <p className="field-error">Couldn't load groups.</p>}
    </div>
  );
}
