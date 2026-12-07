// /round/[id]/plan: the plan a round's vote confirmed. Once the round has a plan it is the same page as /plan/[id]
// (PlanScreen, F06); before that it says the plan is made when the vote closes.
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Empty, ErrorState, Loading } from '@/ui';
import { color, screenGradient } from '@/ui/theme';
import { HeroButton } from '../../plans/PlanParts';
import { PlanScreen } from '../../plans/PlanScreen';
import type { Id } from '../contract';
import { usePlanRound } from './api';

type Props = { viewerId: Id; roundId: Id; onBack: () => void };

export function RoundPlanScreen({ viewerId, roundId, onBack }: Props) {
  const round = usePlanRound(viewerId, roundId);
  if (round.data?.plan_id) return <PlanScreen planId={round.data.plan_id} viewerId={viewerId} fromVote onBack={onBack} />;
  return <SafeAreaView style={styles.screen}>
    <HeroButton icon="chevron-left" label="Back" onPress={onBack} />
    {round.isPending ? <Loading label="Loading the plan…" />
      : round.error ? <ErrorState title="Couldn’t load the plan" message="Check your connection and try again."
        onRetry={async () => { await round.refetch(); }} />
        : <Empty icon="calendar" title="No plan yet" description="This plan is made when the vote closes with a winner." />}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg, experimental_backgroundImage: screenGradient },
});
