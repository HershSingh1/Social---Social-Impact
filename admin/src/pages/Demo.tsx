import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { peopleApi, type Row } from '../api';
import { UserSearch, userLabel } from '../components/pickers';
import { ErrorBanner, KeyValues, PageHead, TextField, errorText } from '../components/ui';
import { s } from '../lib/json';

export function Demo() {
  return (
    <>
      <PageHead title="Demo data" />
      <Seed />
      <Reset />
    </>
  );
}

function Seed() {
  const [members, setMembers] = useState<{ id: string; label: string }[]>([]);
  const [name, setName] = useState('Demo crew');
  const [error, setError] = useState<string | null>(null);
  const key = useRef(crypto.randomUUID()); // reused if the same seed is retried; rotated once it succeeds
  const seed = useMutation({
    mutationFn: () => peopleApi.seedDemo({ client_key: key.current, member_ids: members.map(m => m.id), group_name: name.trim() }),
    onSuccess: () => { key.current = crypto.randomUUID(); },
  });
  const toggle = (u: Row) => {
    const id = s(u, 'id');
    setMembers(m => (m.some(x => x.id === id) ? m.filter(x => x.id !== id) : [...m, { id, label: userLabel(u) }]));
  };
  const go = () => {
    if (members.length === 0 || members.length > 30) { setError('Pick 1 to 30 members. The first one you pick becomes the group owner.'); return; }
    if (!name.trim()) { setError('Enter a group name.'); return; }
    setError(null); seed.mutate();
  };
  return (
    <section className="section" aria-labelledby="seed-h">
      <h2 id="seed-h">Seed a demo group</h2>
      <p className="hint">Creates a group with sample plans for 1 to 30 existing users. The first person picked becomes the owner. Everyone needs a display name.</p>
      <TextField label="Group name" value={name} onChange={setName} />
      <h3 style={{ marginTop: 12 }}>Members ({members.length})</h3>
      <p>{members.length ? members.map(m => m.label).join(', ') : 'None chosen.'}</p>
      <UserSearch action={u => {
        const on = members.some(m => m.id === s(u, 'id'));
        return <button type="button" className="btn small" aria-pressed={on} onClick={() => toggle(u)}>{on ? 'Remove' : 'Add'}<span className="sr"> {userLabel(u)}</span></button>;
      }} />
      {error && <div style={{ marginTop: 12 }}><ErrorBanner message={error} /></div>}
      {seed.isError && <div style={{ marginTop: 12 }}><ErrorBanner message={errorText(seed.error)} /></div>}
      {seed.isSuccess && <div className="banner ok" role="status" style={{ marginTop: 12 }}>Demo group created. <KeyValues entries={Object.entries(seed.data)} /></div>}
      <div style={{ marginTop: 12 }}><button type="button" className="btn primary" disabled={seed.isPending} aria-busy={seed.isPending} onClick={go}>{seed.isPending ? 'Seeding…' : 'Seed demo'}</button></div>
    </section>
  );
}

const PHRASE = 'reset demo';

function Reset() {
  const [typed, setTyped] = useState('');
  const reset = useMutation({ mutationFn: peopleApi.resetDemo, onSuccess: () => setTyped('') });
  return (
    <section className="section" aria-labelledby="reset-h">
      <h2 id="reset-h">Reset demo data</h2>
      <p>This removes only data the seeder created. Real groups, plans and photos are not touched. It can't be undone.</p>
      <TextField label={`Type "${PHRASE}" to enable the button`} value={typed} onChange={setTyped} />
      {reset.isError && <div style={{ marginTop: 12 }}><ErrorBanner message={errorText(reset.error)} /></div>}
      {reset.isSuccess && <div className="banner ok" role="status" style={{ marginTop: 12 }}>Demo data reset. <KeyValues entries={Object.entries(reset.data)} /></div>}
      <div style={{ marginTop: 12 }}><button type="button" className="btn danger-solid" disabled={typed.trim().toLowerCase() !== PHRASE || reset.isPending} aria-busy={reset.isPending} onClick={() => reset.mutate()}>{reset.isPending ? 'Resetting…' : 'Reset demo data'}</button></div>
    </section>
  );
}
