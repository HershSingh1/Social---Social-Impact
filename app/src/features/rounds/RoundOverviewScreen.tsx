// PLAN-1 (TEC-163): /round/[id] opens the step the round is on. No Figma frame of its own: it shows only while
// loading, on an error, or for stages whose screens come later (voting and results, PLAN-5/6).
import { useQuery } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { Empty, ErrorState, Loading, Screen } from '@/ui';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth';
import { fetchRound, roundErrorMessage, roundKey } from './api';
import { roundStep, roundStepHref } from './steps';

async function fetchOverview(roundId: string, userId: string) {
  const round = await fetchRound(roundId);
  const me = await supabase.from('round_members').select('quiz_submitted_at').eq('round_id', roundId).eq('user_id', userId).maybeSingle();
  if (me.error) throw me.error;
  return { round, quizSubmitted: Boolean((me.data as { quiz_submitted_at: string | null } | null)?.quiz_submitted_at) };
}

export function RoundOverviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const userId = session?.user.id;
  const query = useQuery({ queryKey: [...roundKey(userId, id), 'overview'], enabled: Boolean(userId),
    queryFn: () => fetchOverview(id, userId!) });
  if (!userId) return null;
  if (query.isLoading) return <Screen><Loading label="Opening plan…" /></Screen>;
  if (query.isError || !query.data) return <Screen><ErrorState message={roundErrorMessage(query.error)} onRetry={async () => { await query.refetch(); }} /></Screen>;
  const { round, quizSubmitted } = query.data;
  const step = roundStep(round, quizSubmitted);
  if (step !== 'overview') return <Redirect href={roundStepHref(round.id, step)} />;
  if (round.plan_id) return <Redirect href={`/plan/${round.plan_id}`} />;
  return <Screen><Empty title={round.title} description={round.stage === 'voting' ? 'Voting is open. The vote screen is coming soon.'
    : round.stage === 'cancelled' ? 'This plan was cancelled.' : 'No votes came in, so no plan was made.'} /></Screen>;
}
