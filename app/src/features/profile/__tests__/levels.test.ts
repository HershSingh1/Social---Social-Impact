import { expect, test } from '@jest/globals';
import { LEVELS, levelProgress, plansText } from '../levels';

test('the level list is the one on the levels sheet (4199:4317)', () => {
  expect(LEVELS.map(l => [l.name, l.level, l.minPlans])).toEqual([
    ['Newcomer', 1, 0], ['Regular', 2, 5], ['Explorer', 3, 15], ['Trailblazer', 4, 30], ['Legend', 5, 50],
  ]);
});

test('23 plans at level 3 reads as the profile frame does: 7 more to Trailblazer', () => {
  const progress = levelProgress(3, 23);
  expect(progress.title).toBe('Explorer · Level 3');
  expect(progress.hint).toBe('7 more plans to reach Trailblazer');
  expect(progress.fraction).toBeCloseTo(8 / 15);
});

test('a new person is a Newcomer five plans from Regular, with an empty bar', () => {
  const progress = levelProgress(1, 0);
  expect(progress.title).toBe('Newcomer · Level 1');
  expect(progress.hint).toBe('5 more plans to reach Regular');
  expect(progress.fraction).toBe(0);
  expect(levelProgress(2, 14).hint).toBe('1 more plan to reach Explorer');
});

test('the top level has no next level and a full bar', () => {
  const progress = levelProgress(5, 80);
  expect(progress.next).toBeNull();
  expect(progress.fraction).toBe(1);
  expect(progress.hint).toBe('You’ve reached the top level');
});

test('an unknown level from the server falls back to the first, and the bar stays between 0 and 1', () => {
  expect(levelProgress(9, 3).title).toBe('Newcomer · Level 1');
  expect(levelProgress(2, 2).fraction).toBe(0);
});

test('plan counts are singular at one', () => {
  expect(plansText(1)).toBe('1 plan');
  expect(plansText(0)).toBe('0 plans');
});
