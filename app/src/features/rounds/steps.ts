// PLAN-1 (TEC-163): which step of a round to open. /round/[id] sends people here by stage and mode.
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
