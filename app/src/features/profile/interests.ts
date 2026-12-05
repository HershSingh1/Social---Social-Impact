// The interest chips and the Yes list behind them (Figma 4209:5305). No network here.
import { INTEREST_GROUPS } from '../auth/onboarding';
import type { Answers } from '../quiz/quiz';

export const INTEREST_OPTIONS: { id: string; label: string }[] =
  INTEREST_GROUPS.flatMap(group => group.items.map(([id, label]) => ({ id, label })));
const labelOf = new Map(INTEREST_OPTIONS.map(option => [option.id, option.label]));

/** The categories the person said Yes to, in the order the chips appear when choosing. */
export function chosenInterests(answers: Answers): string[] {
  return INTEREST_OPTIONS.filter(option => answers[option.id] === 'yes').map(option => option.id);
}
export const interestLabel = (id: string) => labelOf.get(id) ?? id;

/**
 * set_interests replaces every row, so the Maybe and No answers the quiz saved go back with the new Yes list.
 * A chip that is switched off drops its row.
 */
export function interestAnswers(old: Answers, selected: string[]): Answers {
  const kept = Object.entries(old).filter(([id, answer]) => answer !== 'yes' && !selected.includes(id));
  return { ...Object.fromEntries(kept), ...Object.fromEntries(selected.map(id => [id, 'yes' as const])) };
}
