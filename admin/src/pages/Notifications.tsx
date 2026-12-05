import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { peopleApi } from '../api';
import { UserSearch, userLabel } from '../components/pickers';
import { Badge, DataState, MoreFields, PageHead } from '../components/ui';
import { s, when } from '../lib/json';

export function Notifications() {
  const [user, setUser] = useState<{ id: string; label: string } | null>(null);
  return (
    <>
      <PageHead title="Notifications" />
      {!user ? <><button type="button" className="btn" onClick={() => setUser({ id: '', label: 'everyone (latest 50)' })}>Show latest for everyone</button><UserSearch label="Find a user" action={u => <button type="button" className="btn small" aria-label={`Show notifications for ${userLabel(u)}`} onClick={() => setUser({ id: s(u, 'id'), label: userLabel(u) })}>Show</button>} /></> : (
        <>
          <p>Showing notifications for <strong>{user.label}</strong> <button type="button" className="link" onClick={() => setUser(null)}>Choose someone else</button></p>
          <List userId={user.id} />
        </>
      )}
    </>
  );
}

function List({ userId }: { userId: string }) {
  const query = useQuery({ queryKey: ['notifications', userId], queryFn: () => peopleApi.listNotifications(userId) });
  return (
    <DataState query={query} label="notifications" empty="No notifications for this user." isEmpty={d => d.length === 0}>
      {list => <div className="cards">{list.map((r, i) => (
        <article className="item" key={s(r, 'id') || i} aria-label={`Notification ${s(r, 'kind')}`}>
          <div className="row"><strong>{s(r, 'kind') || 'Notification'}</strong>{s(r, 'status') && <Badge tone={s(r, 'status') === 'sent' ? 'good' : 'warn'}>{s(r, 'status')}</Badge>}</div>
          <p className="sub" style={{ margin: 0 }}>{s(r, 'user_name') && <>For {s(r, 'user_name')} · </>}created {when(r.created_at)}{s(r, 'sent_at') ? <> · sent {when(r.sent_at)}</> : <> · not sent yet</>}</p>
          <MoreFields row={r} shown={['id', 'user_id', 'user_name', 'kind', 'status', 'created_at', 'sent_at']} />
        </article>
      ))}</div>}
    </DataState>
  );
}
