// The onboarding steps: ProfileStep (Figma 1.3, 28:3089), InterestsStep (1.4, 28:3118), CalendarStep (1.5, 28:3178), then
// the optional join (Figma 4223:5169 1.2 Join with Code, invalid code 4191:1701; file 2kbelG2zUMSgjLrSy0YLUF).
import { useState } from 'react';
import { JoinScreen } from '../groups/JoinScreen';
import { signOut, type ProfileInput } from './api';
import { hasPendingLink, savePendingLink, useAuth } from './AuthProvider';
import { CalendarStep } from './CalendarStep';
import { InterestsStep, type Picks } from './InterestsStep';
import { PreviousStep } from './OnboardingFrame';
import { rememberStep, type OnboardingStep } from './onboarding';
import { ProfileStep } from './ProfileStep';

// The gate keeps `needs-profile` until the last step is finished or skipped (profile setup stays required, rule D1).
// Progress is kept on the phone, so reopening the app lands on the first step that isn't done. Back only changes
// what is on screen; it never forgets progress or what was typed.
export function ProfileSetupScreen() {
  const { session, onboarding, refresh } = useAuth();
  const userId = session?.user.id;
  const [step, setStep] = useState<1 | 2 | 3 | 4>(onboarding.step === 'done' ? 4 : onboarding.step);
  const [profile, setProfile] = useState<ProfileInput>({ name: '', username: '', city: '', age: '' });
  const [picks, setPicks] = useState<Picks>({ selected: [], spend: null });
  // The step on screen before this one, so steps 1 to 3 animate in from the right direction (OnboardingFrame).
  const [shown, setShown] = useState<{ now: number; before: number | null }>({ now: step, before: null });
  if (shown.now !== step) setShown({ now: step, before: shown.now });

  async function advance(next: OnboardingStep) {
    if (userId) await rememberStep(userId, next);
    if (next === 'done') await refresh();
    else setStep(next);
  }

  // Joining is optional and comes last. Someone who opened a group or plan link before signing in skips it: the gate
  // opens that link as soon as setup is done, ahead of the quiz offer.
  async function finishCalendar() {
    await advance((await hasPendingLink()) ? 'done' : 4);
  }

  if (step === 4) {
    // Joined: the group is opened by the gate the same way as a kept link, once the app is open. Skip lands on Home.
    return <JoinScreen onBack={() => setStep(3)} onSkip={() => advance('done')}
      onJoined={async groupId => { await savePendingLink(`/groups/${groupId}`); await advance('done'); }} />;
  }
  const screen = step === 2
    ? <InterestsStep initial={picks} onBack={() => setStep(1)} onSkip={() => advance(3)}
      onSaved={async saved => { setPicks(saved); await advance(3); }} />
    : step === 3
      ? <CalendarStep onBack={() => setStep(2)} onFinish={finishCalendar} />
      : <ProfileStep initial={profile} userId={userId} onBack={() => { void signOut(); }}
        onSaved={async saved => { setProfile(saved); await advance(2); }} />;
  return <PreviousStep.Provider value={shown.before}>{screen}</PreviousStep.Provider>;
}
