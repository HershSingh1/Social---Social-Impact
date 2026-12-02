import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { screensApi, type ActivityFilter } from '../../api';
import { ActivityPhone } from '../../components/screens/ActivityPhone';
import { DataState } from '../../components/ui';
import { Prompt, SubjectBar, useUserLabel, type ScreenProps } from './shared';
import { AddItemForm, ItemList, ReadControls } from './ActivityEdit';
import '../../styles/home-activity.css';

const FILTERS: { id: ActivityFilter; label: string }[] = [{ id: 'all', label: 'All' }, { id: 'invites', label: 'Invites' }, { id: 'reminders', label: 'Reminders' }];

/** Activity tab: Figma 6.1 Activity (4223:6160), Invites (4198:3841), Reminders (4198:4042), Empty (4175:1518). Data from admin_screen_activity. */
export function ActivityScreen({ params }: ScreenProps) {
  const userId = params.as;
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const who = useUserLabel(userId);
  const query = useQuery({ queryKey: ['screen', 'activity', userId, filter], queryFn: () => screensApi.activity({ user_id: userId, filter, lim: 50 }), enabled: !!userId });
  const shown = query.data && query.data.user_id === userId ? query.data : null;

  return (
    <>
      <section className="studio-col" aria-label="Activity preview">
        {!userId ? <Prompt title="Choose a user to view as">Activity shows one person{'’'}s feed. Pick someone under {'“'}View as{'”'} on the left.</Prompt> : (
          <div className="studio-stage">
            <SubjectBar kind="Viewing" name={who}>
              <div className="ha-seg" role="group" aria-label="Activity segment">
                {FILTERS.map(f => {
                  const count = shown?.counts[f.id];
                  const unread = shown?.unread_counts[f.id] ?? 0;
                  return (
                    <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                      {f.label}{count !== undefined ? ` (${count})` : ''}
                      {unread > 0 && <><span className="ha-dot" aria-hidden="true" /><span className="sr">, {unread} unread</span></>}
                    </button>
                  );
                })}
              </div>
            </SubjectBar>
            <DataState query={query} label="the Activity screen" empty="Activity has nothing to show for this user.">
              {data => (
                <>
                  <ActivityPhone data={data} filter={filter} loadedAt={query.dataUpdatedAt} />
                  <p className="hint">Matches Figma 6.1 Activity (4223:6160), Activity → Invites (4198:3841), Activity → Reminders (4198:4042) and Empty · Activity (4175:1518). Rows are New (unread) then Earlier, as in the app. Ages are counted from when this was loaded. The dot on a segment means it has unread items.</p>
                </>
              )}
            </DataState>
          </div>
        )}
      </section>
      <aside className="studio-col" aria-label="Edit this screen">
        <section className="section">
          <h2>Edit this screen</h2>
          {!userId ? <p className="hint">Choose a user to add to or clear their feed.</p> : (
            <div className="stack">
              <AddItemForm userId={userId} userName={who} />
              <ReadControls userId={userId} data={query.data ?? null} />
              {query.data === undefined
                ? <p className="hint" role="status">{query.isError ? 'The feed could not be loaded, so its items are not listed. Try again beside the phone.' : 'Loading this feed…'}</p>
                : query.data.items.length === 0 ? <p className="hint">This segment is empty, so there is nothing to delete.</p>
                : <ItemList data={query.data} userId={userId} userName={who} />}
            </div>
          )}
        </section>
      </aside>
    </>
  );
}
