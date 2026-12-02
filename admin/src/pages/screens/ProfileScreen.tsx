import '../../styles/profile-bucket-album.css';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { peopleApi, screensApi } from '../../api';
import { ProfilePhone } from '../../components/screens/ProfilePhone';
import { Badge, DataState, ErrorBanner, TextField, errorText } from '../../components/ui';
import {
  ANSWERS, ANSWER_LABEL, answersFromInterests, answersPayload, describeInterestError, diffAnswers, handleLine, interestLabel, validateAnswers,
} from '../../lib/profileBucketAlbum';
import type { InterestAnswer, ProfileScreen as ProfileData } from '../../lib/profileBucketAlbumTypes';
import { Prompt, SubjectBar, useUserLabel, type ScreenProps } from './shared';

type Draft = Record<string, InterestAnswer | ''>;

/** My Profile, Figma 6.3 (4223:6224) and Profile -> edit interests (4209:5305). Data from admin_screen_profile. */
export function ProfileScreen({ params }: ScreenProps) {
  const id = params.as;
  const [sheet, setSheet] = useState(false);
  const query = useQuery({ queryKey: ['screen', 'profile', id], queryFn: () => screensApi.profile({ user_id: id }), enabled: !!id });
  const who = useUserLabel(id);

  return (
    <>
      <section className="studio-col" aria-label="Profile preview">
        {!id ? <Prompt title="Choose a user to view as">Profile shows one person{'’'}s data. Pick someone under {'“'}View as{'”'} on the left.</Prompt> : (
          <div className="studio-stage">
            <SubjectBar kind="Viewing" name={who}>
              <div className="tabs compact pba-tabs" role="group" aria-label="Profile preview view">
                <button type="button" className={sheet ? '' : 'on'} aria-pressed={!sheet} onClick={() => setSheet(false)}>Profile</button>
                <button type="button" className={sheet ? 'on' : ''} aria-pressed={sheet} onClick={() => setSheet(true)}>Edit interests sheet</button>
              </div>
            </SubjectBar>
            <DataState query={query} label="the profile" empty="Profile not found." isEmpty={d => !d?.id}>
              {profile => (
                <>
                  <ProfilePhone profile={profile} sheet={sheet} />
                  <p className="hint">
                    Matches Figma 6.3 My Profile (4223:6224) and Profile {'→'} edit interests (4209:5305). Levels have no approved thresholds, so the level card shows plans done and says so; the {'“'}Levels{'”'} sheet (4199:4317) is not drawn.
                    The photo is initials. Maybe and No interests are an admin addition below the amber Yes chips. The bucket card shows counts, as the response has no items.
                  </p>
                </>
              )}
            </DataState>
          </div>
        )}
      </section>
      <aside className="studio-col" aria-label="Edit this screen">
        <section className="section">
          <h2>Edit this screen</h2>
          {!id ? <p className="hint">Pick a user to change their profile.</p> : (
            <DataState query={query} label="the profile" empty="Profile not found." isEmpty={d => !d?.id}>
              {profile => <ProfileEdit key={id} id={id} profile={profile} />}
            </DataState>
          )}
          <p style={{ marginTop: 12 }}><Link to="/users" className="btn">Open Users</Link></p>
        </section>
      </aside>
    </>
  );
}

function ProfileEdit({ id, profile }: { id: string; profile: ProfileData }) {
  const qc = useQueryClient();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  const current = profile.display_name ?? '';
  const saved = answersFromInterests(profile.interests);
  const shown: Draft = draft ?? saved;
  const changes = diffAnswers(saved, shown);
  const problems = validateAnswers(shown, profile.interest_vocabulary);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['screen', 'profile', id] }); void qc.invalidateQueries({ queryKey: ['user', id] }); void qc.invalidateQueries({ queryKey: ['users'] }); };
  const fail = (e: unknown) => setMsg({ ok: false, text: describeInterestError(e instanceof Error ? e.message : '') ?? errorText(e) });

  const rename = useMutation({
    mutationFn: (v: string) => peopleApi.updateUser(id, v),
    onSuccess: () => { setName(null); setMsg({ ok: true, text: 'Name saved.' }); refresh(); },
    onError: e => setMsg({ ok: false, text: errorText(e) }),
  });
  const saveInterests = useMutation({
    mutationFn: () => screensApi.setUserInterests({ user_id: id, answers: answersPayload(shown) }),
    onSuccess: () => { setDraft(null); setMsg({ ok: true, text: 'Interests saved.' }); refresh(); },
    onError: fail,
  });
  const busy = rename.isPending || saveInterests.isPending;
  const nameDraft = name ?? current;

  return (
    <div className="stack">
      {msg && (msg.ok ? <div className="banner ok" role="status">{msg.text}</div> : <ErrorBanner message={msg.text} />)}
      <p style={{ margin: 0 }}>
        <strong>{current || 'Unnamed'}</strong> <span className="sub">{handleLine(profile.username, profile.city)}</span>
        <br /><span className="sub">{profile.age != null ? `Age ${profile.age} · ` : ''}{profile.stats.plans_organized} plans organized</span>
      </p>
      <div className="row">
        <TextField label="Display name" value={nameDraft} onChange={setName} />
        <button type="button" className="btn primary" disabled={busy || nameDraft.trim() === '' || nameDraft.trim() === current} aria-busy={rename.isPending}
          onClick={() => { if (!rename.isPending) rename.mutate(nameDraft.trim()); }}>{rename.isPending ? 'Saving…' : 'Save name'}</button>
      </div>

      <h3>Edit interests</h3>
      {profile.interest_vocabulary.length === 0 ? <p className="hint">The app{'’'}s interest list could not be read, so interests can{'’'}t be edited.</p> : (
        <>
          <fieldset className="pba-answers" disabled={saveInterests.isPending}>
            <legend>Answer for each interest</legend>
            {profile.interest_vocabulary.map(category => (
              <AnswerRow key={category} category={category} value={shown[category] ?? ''} changed={changes.some(c => c.category === category)}
                onChange={v => { setDraft({ ...shown, [category]: v }); setMsg(null); }} />
            ))}
          </fieldset>
          {problems.length > 0 && <ErrorBanner message={problems.join(' ')} />}
          <div className="actions">
            <button type="button" className="btn primary" disabled={busy || changes.length === 0 || problems.length > 0} aria-busy={saveInterests.isPending}
              onClick={() => { if (!saveInterests.isPending) saveInterests.mutate(); }}>
              {saveInterests.isPending ? 'Saving…' : changes.length ? `Save interests (${changes.length} ${changes.length === 1 ? 'change' : 'changes'})` : 'Save interests'}
            </button>
            <button type="button" className="btn" disabled={busy || draft === null} onClick={() => setDraft(null)}>Discard changes</button>
          </div>
          <p className="hint">Saving sends every answer and replaces what the person had. Interests left on {'“'}Not answered{'”'} are cleared. <Badge>{Object.keys(saved).length} answered now</Badge></p>
        </>
      )}
    </div>
  );
}

function AnswerRow({ category, value, changed, onChange }: { category: string; value: InterestAnswer | ''; changed: boolean; onChange: (v: InterestAnswer | '') => void }) {
  const id = useId();
  return (
    <div className={`pba-answer ${changed ? 'changed' : ''}`}>
      <label htmlFor={id}>{interestLabel(category)}{changed ? <span className="sub"> · changed</span> : null}</label>
      <select id={id} value={value} onChange={e => onChange(e.target.value as InterestAnswer | '')}>
        <option value="">Not answered</option>
        {ANSWERS.map(a => <option key={a} value={a}>{ANSWER_LABEL[a]}</option>)}
      </select>
    </div>
  );
}
