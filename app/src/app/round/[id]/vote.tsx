import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/features/auth';
import { roundPlanHref } from '@/features/rounds/steps';
import { VoteScreen } from '@/features/rounds/vote/VoteScreen';

// /round/[id]/vote: 3.6 Vote, open and closed (PLAN-5, TEC-168).
export default function VoteRoute() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  return <VoteScreen viewerId={session?.user.id ?? ''} roundId={id} onBack={() => router.canGoBack() ? router.back() : router.replace('/')}
    onOpenExperience={experienceId => router.push(`/experience/${experienceId}` as never)}
    onOpenPlan={() => router.push(roundPlanHref(id) as never)}
    onOpenRound={roundId => router.replace(`/round/${roundId}` as never)} />;
}
