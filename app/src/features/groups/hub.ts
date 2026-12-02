// The planning card on 2.4 Group Hub (4223:5309): which steps are done and where the button goes.
// The step to open comes from the round's own rule (rounds/steps.ts), so the hub and /round/[id] never disagree.
import { supabase } from '../../lib/supabase';
import { fetchActiveRoundId, fetchRound } from '../rounds/api';
import type { PlanningRoundRow } from '../rounds/contract';
import { roundStep, roundStepHref } from '../rounds/steps';

export type StepState = 'done' | 'current' | 'todo';
export type RoundCard = { title: string; steps: { label: string; state: StepState }[]; action: { label: string; href: string } };
type Round = Pick<PlanningRoundRow, 'id' | 'title' | 'stage' | 'mode'>;

export const activeRoundKey = (viewerId: string, groupId: string) => ['group-active-round', viewerId, groupId] as const;

/** The group's active round and whether the viewer has sent its quiz, or null when nothing is being planned. */
export async function fetchActiveRound(groupId: string, userId: string): Promise<{ round: Round; quizSubmitted: boolean } | null> {
  const roundId = await fetchActiveRoundId(groupId);
  if (!roundId) return null;
  const [round, me] = await Promise.all([
    fetchRound(roundId),
    supabase.from('round_members').select('quiz_submitted_at').eq('round_id', roundId).eq('user_id', userId).maybeSingle(),
  ]);
  if (me.error) throw me.error;
  return { round, quizSubmitted: Boolean((me.data as { quiz_submitted_at: string | null } | null)?.quiz_submitted_at) };
}

const ACTIONS = {
  quiz: 'Take the activity quiz',
  availability: 'Add your availability',
  'best-times': 'See best times',
  suggestions: 'See suggestions',
  vote: 'Go to vote',
  overview: 'Open plan',
} as const;

export function roundCard(round: Round, quizSubmitted: boolean): RoundCard {
  const step = roundStep(round, quizSubmitted);
  const labels = [...(round.mode === 'quiz' ? ['Activity quiz'] : []), 'Availability', 'Group vote', 'Confirm plan'];
  // Collecting is the quiz or availability step; best times and voting both count as the vote step.
  const current = step === 'quiz' ? 0 : step === 'availability' ? labels.indexOf('Availability') : labels.indexOf('Group vote');
  return {
    title: round.title,
    steps: labels.map((label, index) => ({ label, state: index < current ? 'done' : index === current ? 'current' : 'todo' })),
    action: { label: ACTIONS[step], href: step === 'overview' ? `/round/${round.id}` : roundStepHref(round.id, step) },
  };
}
