import { expect, jest, test } from '@jest/globals';
import { roundCard } from '../hub';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));

const round = (stage: 'collecting' | 'shortlisting' | 'voting', mode: 'quiz' | 'find_time' = 'quiz') =>
  ({ id: 'r1', title: 'Saturday hangout', stage, mode });
const states = (card: ReturnType<typeof roundCard>) => card.steps.map(step => `${step.label}:${step.state}`);

test('a quiz round opens the quiz until it is sent, then availability', () => {
  const before = roundCard(round('collecting'), false);
  expect(before.action).toEqual({ label: 'Take the activity quiz', href: '/round/r1/quiz' });
  expect(states(before)).toEqual(['Activity quiz:current', 'Availability:todo', 'Group vote:todo', 'Confirm plan:todo']);
  const after = roundCard(round('collecting'), true);
  expect(after.action).toEqual({ label: 'Add your availability', href: '/round/r1/availability' });
  expect(states(after)).toEqual(['Activity quiz:done', 'Availability:current', 'Group vote:todo', 'Confirm plan:todo']);
});

test('an own-idea round has no quiz step and goes straight to availability', () => {
  const card = roundCard(round('collecting', 'find_time'), false);
  expect(card.action.href).toBe('/round/r1/availability');
  expect(states(card)).toEqual(['Availability:current', 'Group vote:todo', 'Confirm plan:todo']);
});

test('a committed time opens suggestions; voting opens the round, which picks the screen', () => {
  expect(roundCard(round('shortlisting'), true).action).toEqual({ label: 'See suggestions', href: '/round/r1/suggestions' });
  const voting = roundCard(round('voting'), true);
  expect(voting.action).toEqual({ label: 'Go to vote', href: '/round/r1/vote' });
  expect(states(voting)).toEqual(['Activity quiz:done', 'Availability:done', 'Group vote:current', 'Confirm plan:todo']);
});
