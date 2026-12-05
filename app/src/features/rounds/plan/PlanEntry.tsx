// /plan/[id]: Home's Up next, the group's Plans tab, Plans and plan notifications all link here by plan id. A plan a
// round's vote made opens 3.7 (4223:5688) with Yes / Maybe / No (RoundPlanScreen); any other plan keeps PlanScreen.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ErrorState, Loading, Screen } from '@/ui';
import { PlanScreen } from '../../plans/PlanScreen';
import { fetchRoundIdForPlan, roundPlanKeys } from './api';
import { RoundPlanScreen } from './RoundPlanScreen';

type Props = { planId: string; viewerId: string; justSent: boolean };

export function PlanEntry({ planId, viewerId, justSent }: Props) {
  const round = useQuery({ queryKey: roundPlanKeys.roundFor(planId), queryFn: () => fetchRoundIdForPlan(planId), enabled: !!planId });
  if (round.isPending) return <Screen><Loading label="Loading the plan…" /></Screen>;
  if (round.isError) return <Screen><ErrorState title="Couldn’t load the plan" message="Check your connection and try again."
    onRetry={async () => { await round.refetch(); }} /></Screen>;
  if (round.data) return <RoundPlanScreen viewerId={viewerId} roundId={round.data} onBack={() => router.back()} />;
  return <PlanScreen planId={planId} viewerId={viewerId} justSent={justSent} />;
}
