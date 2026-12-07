import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/features/auth';
import { offerNotifications } from '@/features/notifications';
import { PlanDraftScreen } from '@/features/plans/PlanDraftScreen';

// /plan/new?group=…&experience=…[&pick=…&start=ISO&repeat=rule], opened by Plan this (P0-10), Start a plan (P0-06)
// or a set-time idea on 3.1 New plan, which passes its Repeat choice (U3). An own idea with no listing sends
// idea=<title> instead of experience.
export default function NewPlanRoute() {
  const { group, experience, idea, note, pick, start, repeat } = useLocalSearchParams<{
    group: string; experience?: string; idea?: string; note?: string; pick?: string; start?: string; repeat?: string }>();
  const repeatRule = repeat === 'weekly' || repeat === 'every_2_weeks' || repeat === 'monthly' ? repeat : undefined;
  const { session } = useAuth();
  if (!session) return null;
  return <PlanDraftScreen source={{ groupId: group, experienceId: idea ? '' : experience ?? '', idea: idea || undefined, pickId: pick || undefined }}
    organizerId={session.user.id} proposedStart={start} initialNote={note} repeatRule={repeatRule} onSent={id => { router.replace(`/plan/${id}?sent=1`); offerNotifications(); }} />;
}
