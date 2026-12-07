// /plan/[id]: Home's Up next, the group's Plans tab, Activity, plan notifications and shared links all open this one page
// (F06). The round lookup only decides the "Confirmed by group vote" tag, so the page doesn't wait for it.
import { useQuery } from '@tanstack/react-query';
import { PlanScreen } from '../../plans/PlanScreen';
import { fetchRoundIdForPlan, roundPlanKeys } from './api';

type Props = { planId: string; viewerId: string; justSent: boolean };

export function PlanEntry({ planId, viewerId, justSent }: Props) {
  const round = useQuery({ queryKey: roundPlanKeys.roundFor(planId), queryFn: () => fetchRoundIdForPlan(planId), enabled: !!planId });
  return <PlanScreen planId={planId} viewerId={viewerId} justSent={justSent} fromVote={Boolean(round.data)} />;
}
