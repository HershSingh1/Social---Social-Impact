// PLAN-1 (TEC-163): which step of a round to open. /round/[id] sends people here by stage and mode.
import { closesIn } from '@/lib/time';
import type { PlanningRoundRow } from './contract';

export type RoundStep = 'quiz' | 'availability' | 'best-times' | 'suggestions' | 'vote' | 'overview';

/** Help us decide starts with the quiz, then availability; an own idea goes straight to availability. Once the
 * organizer has committed a time, everyone sees the suggestions for it (PLAN-4); the vote and its frozen result are
 * one screen (PLAN-5), which also says when a round was cancelled. */
export function roundStep(round: Pick<PlanningRoundRow, 'stage' | 'mode'>, quizSubmitted: boolean): RoundStep {
  if (round.stage === 'collecting') return round.mode === 'quiz' && !quizSubmitted ? 'quiz' : 'availability';
  if (round.stage === 'shortlisting') return 'suggestions';
  return 'vote';
}

export const roundStepHref = (roundId: string, step: Exclude<RoundStep, 'overview'>) => `/round/${roundId}/${step}`;

/** 3.7, the plan a confirmed round's vote made (PLAN-6). The vote's frozen result links here with See plan. */
export const roundPlanHref = (roundId: string) => `/round/${roundId}/plan`;

export type RoundProgress = Pick<PlanningRoundRow, 'id' | 'title' | 'stage' | 'mode' | 'organizer_id' | 'pick_id' | 'collect_by' | 'vote_by'> & {
  round_members: { quiz_submitted_at: string | null; availability_submitted_at: string | null }[];
  voted: boolean;
};

export function roundState(round: RoundProgress, now: number, viewerId?: string): string {
  const member = round.round_members[0];
  if (round.stage === 'voting') {
    if (member && viewerId === round.organizer_id && (round.voted || Date.parse(round.vote_by) <= now))
      return 'Vote open · Ready to close';
    if (member && !round.voted && Date.parse(round.vote_by) > now) return 'Vote open · Your vote is needed';
    return `Vote open · ${closesIn(round.vote_by, now)}`;
  }
  if (round.stage === 'shortlisting') return 'Choosing vote options';
  if (member && Date.parse(round.collect_by) > now) {
    if (round.mode === 'quiz' && !member.quiz_submitted_at) return 'Finding a time · Activity quiz';
    if (!member.availability_submitted_at) return 'Finding a time · Add availability';
  }
  return 'Finding a time';
}
