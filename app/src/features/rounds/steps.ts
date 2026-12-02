// PLAN-1 (TEC-163): which step of a round to open. /round/[id] sends people here by stage and mode.
import type { PlanningRoundRow } from './contract';

export type RoundStep = 'quiz' | 'availability' | 'best-times' | 'overview';

/** Help us decide starts with the quiz, then availability; an own idea goes straight to availability. Once the
 * organizer is choosing a time, everyone sees best times. Voting and results are later steps (PLAN-5/6). */
export function roundStep(round: Pick<PlanningRoundRow, 'stage' | 'mode'>, quizSubmitted: boolean): RoundStep {
  if (round.stage === 'collecting') return round.mode === 'quiz' && !quizSubmitted ? 'quiz' : 'availability';
  if (round.stage === 'shortlisting') return 'best-times';
  return 'overview';
}

export const roundStepHref = (roundId: string, step: Exclude<RoundStep, 'overview'>) => `/round/${roundId}/${step}`;
