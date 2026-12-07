import { useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { peopleApi } from '../../api';
import { GroupSelect, userLabel } from '../../components/pickers';
import { Badge, DataState, Pager } from '../../components/ui';
import { n, s, when } from '../../lib/json';
import type { StudioParams } from '../../lib/screens';

export type ScreenProps = { params: StudioParams; setParams: (change: Partial<StudioParams>) => void };

/** Name of the "view as" user. Falls back to the id while loading or if the lookup fails. */
export function useUserLabel(id: string): string {
  const query = useQuery({ queryKey: ['user', id], queryFn: () => peopleApi.getUser(id), enabled: !!id, staleTime: 60_000 });
  return query.data ? userLabel(query.data) : id;
}

/** The line above the phone: what is being shown, who it is shown as, and the way to change the subject. */
export function SubjectBar({ kind, name, viewerId, onChange, children }: { kind: string; name: string; viewerId?: string; onChange?: (() => void) | undefined; children?: ReactNode }) {
  const viewer = useUserLabel(viewerId ?? '');
  return (
    <div className="studio-bar">
      <div className="viewas">
        <span><span className="sub">{kind}</span> <strong>{name}</strong>{viewerId ? <span className="sub"> · as {viewer}</span> : null}</span>
        {onChange && <button type="button" className="btn small" onClick={onChange}>Change {kind.toLowerCase()}</button>}
      </div>
      {children}
    </div>
  );
}

/** Plans to open, newest first, optionally narrowed to a group. Used by Plan detail and Album. */
export function PlanPicker({ onPick, label = 'Choose a plan' }: { onPick: (id: string) => void; label?: string }) {
  const [group, setGroup] = useState('');
  const [page, setPage] = useState(0);
  const size = 10;
  const query = useQuery({ queryKey: ['plans', group, '', page, 'studio'], queryFn: () => peopleApi.listPlans({ group_id: group, state: '', lim: size, off: page * size }), placeholderData: keepPreviousData });
  return (
    <div className="stack studio-bar" role="group" aria-label={label}>
      <h2>{label}</h2>
      <GroupSelect value={group} onChange={v => { setGroup(v); setPage(0); }} label="Only plans in group" />
      <DataState query={query} label="plans" empty="No plans match." isEmpty={d => d.length === 0}>
        {plans => (
          <>
            <ul className="picker-list">
              {plans.map(p => (
                <li key={s(p, 'id')}>
                  <span>{s(p, 'experience_name') || 'Untitled plan'} <Badge tone={s(p, 'state') === 'cancelled' ? 'bad' : s(p, 'state') === 'sent' ? 'good' : 'warn'}>{s(p, 'state')}</Badge>
                    <br /><span className="sub">{s(p, 'group_name')} · {when(p.start_at)} · {n(p, 'going')} going</span></span>
                  <button type="button" className="btn small" aria-label={`Open plan ${s(p, 'experience_name')} in ${s(p, 'group_name')}`} onClick={() => onPick(s(p, 'id'))}>Open</button>
                </li>
              ))}
            </ul>
            <Pager page={page} onPage={setPage} count={plans.length} size={size} />
          </>
        )}
      </DataState>
    </div>
  );
}

/** Shown in place of a phone when a screen has nothing to draw yet. */
export function Prompt({ title, children }: { title: string; children: ReactNode }) {
  return <div className="studio-bar"><h2>{title}</h2><p className="hint">{children}</p></div>;
}
