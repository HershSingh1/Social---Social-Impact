import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/features/auth';
import { RoundPlanScreen } from '@/features/rounds/plan/RoundPlanScreen';

// /round/[id]/plan: 3.7 Plan details and RSVP for the plan a round's vote confirmed (PLAN-6, TEC-168). The legacy
// /plan/[id] screen stays as it is for plans made the old way.
export default function RoundPlanRoute() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  return <RoundPlanScreen viewerId={session?.user.id ?? ''} roundId={id} onBack={() => router.back()} />;
}
