// The planning card on 2.4 Group Hub (4223:5309): which steps are done and where the button goes.
// The step to open comes from the round's own rule (rounds/steps.ts), so the hub and /round/[id] never disagree.
import { supabase } from '../../lib/supabase';
import { formatDay, zonedParts } from '../../lib/time';
import { fetchActiveRoundId, fetchRound } from '../rounds/api';
import type { PlanningRoundRow, RepeatRule } from '../rounds/contract';
import { roundStep, roundStepHref } from '../rounds/steps';

export type StepState = 'done' | 'current' | 'todo';
export type RoundCard = { title: string; steps: { label: string; state: StepState }[]; action: { label: string; href: string } };
type Round = Pick<PlanningRoundRow, 'id' | 'title' | 'stage' | 'mode'> & { pick_id?: string | null; collect_by?: string; organizer_id?: string };

export const activeRoundKey = (viewerId: string, groupId: string) => ['group-active-round', viewerId, groupId] as const;

/** The group's active round and whether the viewer has sent its quiz, or null when nothing is being planned. */
export async function fetchActiveRound(groupId: string, userId: string): Promise<{ round: Round; quizSubmitted: boolean; availabilitySubmitted: boolean } | null> {
  const roundId = await fetchActiveRoundId(groupId);
  if (!roundId) return null;
  const [round, me] = await Promise.all([
    fetchRound(roundId),
    supabase.from('round_members').select('quiz_submitted_at,availability_submitted_at').eq('round_id', roundId).eq('user_id', userId).maybeSingle(),
  ]);
  if (me.error) throw me.error;
  return { round, quizSubmitted: Boolean(me.data?.quiz_submitted_at),
    availabilitySubmitted: Boolean(me.data?.availability_submitted_at) };
}

const ACTIONS = {
  quiz: 'Take the activity quiz',
  availability: 'Add your availability',
  'best-times': 'See best times',
  suggestions: 'See suggestions',
  vote: 'Go to vote',
  overview: 'Open plan',
} as const;

export function roundCard(round: Round, quizSubmitted: boolean, availabilitySubmitted = false, isOrganizer = false): RoundCard {
  const step = round.stage === 'collecting' && isOrganizer
    && (availabilitySubmitted || (round.collect_by && Date.parse(round.collect_by) <= Date.now()))
    ? 'best-times' : roundStep(round, quizSubmitted);
  const labels = [...(round.mode === 'quiz' ? ['Activity quiz'] : []), 'Availability', 'Group vote', 'Confirm plan'];
  // Collecting is the quiz or availability step; best times and voting both count as the vote step.
  const current = step === 'quiz' ? 0 : step === 'availability' ? labels.indexOf('Availability') : labels.indexOf('Group vote');
  return {
    title: round.title,
    steps: labels.map((label, index) => ({ label, state: index < current ? 'done' : index === current ? 'current' : 'todo' })),
    action: { label: ACTIONS[step], href: step === 'overview' ? `/round/${round.id}` : roundStepHref(round.id, step) },
  };
}

// --- Recurring rows on the hub (U3, 4192:3722) ---

export type RepeatRow = {
  kind: 'plan' | 'round'; id: string; title: string; repeat_rule: RepeatRule;
  start_at: string | null; next_at: string | null; can_stop: boolean;
};

export const repeatsKey = (viewerId: string, groupId: string) => ['group-repeats', viewerId, groupId] as const;

/** Repeating plans the viewer can read and active rounds they're in that will repeat. The server decides who sees what. */
export async function fetchRepeats(groupId: string): Promise<RepeatRow[]> {
  const { data, error } = await supabase.rpc('group_repeats', { group_id: groupId });
  if (error) throw error;
  return (data ?? []) as RepeatRow[];
}

/** A plan stops through set_repeat, which also cancels a reminder that hasn't gone out; a round drops its intent. */
export async function stopRepeat(row: Pick<RepeatRow, 'kind' | 'id'>): Promise<void> {
  const { error } = row.kind === 'plan'
    ? await supabase.rpc('set_repeat', { plan_id: row.id, rule: null })
    : await supabase.rpc('stop_round_repeat', { round_id: row.id });
  if (error) throw error;
}

// The 3.1 picker's words (rounds/newPlan/draft.ts REPEAT_LABEL), kept here so the hub doesn't load draft storage.
const ROUND_REPEAT: Record<RepeatRule, string> = { weekly: 'Every week', every_2_weeks: 'Every other week', monthly: 'Every month' };
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "Every other Friday" once a plan has a date; a round without one reads like the 3.1 picker ("Every other week"). */
export function repeatTitle(row: Pick<RepeatRow, 'repeat_rule' | 'start_at'>): string {
  if (!row.start_at || row.repeat_rule === 'monthly') return ROUND_REPEAT[row.repeat_rule];
  const day = WEEKDAY_NAMES[zonedParts(row.start_at).weekday];
  return row.repeat_rule === 'weekly' ? `Every ${day}` : `Every other ${day}`;
}

/** "Comedy night · next on Nov 28", or what happens to a round that hasn't confirmed. */
export function repeatDetail(row: Pick<RepeatRow, 'title' | 'next_at'>): string {
  return row.next_at ? `${row.title} · next on ${formatDay(row.next_at).replace(/^\w+, /, '')}`
    : `${row.title} · repeats once the plan is confirmed`;
}

const STOP_ERRORS: Record<string, string> = {
  not_organizer: 'Only the person who made this plan can stop it repeating.',
  round_not_active: 'This plan was just confirmed. Open it from Upcoming to stop it repeating.',
};
export const stopFailed = (error: unknown) => {
  const text = String((error as { message?: unknown } | null)?.message ?? '');
  const known = Object.keys(STOP_ERRORS).find(code => text.includes(code));
  return known ? STOP_ERRORS[known] : 'Couldn’t stop repeating. Try again.';
};
