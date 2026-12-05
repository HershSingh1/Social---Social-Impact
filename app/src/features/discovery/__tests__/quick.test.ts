import { expect, test } from '@jest/globals';
import { isTonight, quickMatcher } from '../quick';
import type { Experience } from '../useExperiences';

const TODAY = '2026-12-04';
const item = (id: string, extra: Partial<Experience> = {}): Experience => ({
  id, name: id, category: 'Outdoors', area: 'Zilker', description: '', lat: 30.26, lng: -97.74, image_url: null, timing_kind: 'flexible',
  hours_text: 'Open daily', booking_required: false, price_kind: 'free', price_min: 0, price_max: 0, ...extra,
});
const event = (start: string) => item(start, { timing_kind: 'fixed', sessions: [{ start_local: start, end_local: null }] });

test('Tonight is an event starting today at 5 PM or later, Austin time', () => {
  expect(isTonight(event(`${TODAY}T17:00`), TODAY)).toBe(true);
  expect(isTonight(event(`${TODAY}T21:30`), TODAY)).toBe(true);
  expect(isTonight(event(`${TODAY}T16:59`), TODAY)).toBe(false);
  expect(isTonight(event('2026-12-05T19:00'), TODAY)).toBe(false);
  expect(isTonight(item('park'), TODAY)).toBe(false); // places with hours aren't events
});

test('quick filters combine; Saved is the viewer’s own saves and Friends is other people’s group saves', () => {
  const saves = [
    { experience_id: 'mine', user_id: 'me', group_id: null },
    { experience_id: 'shared', user_id: 'me', group_id: 'g1' },
    { experience_id: 'friend', user_id: 'maya', group_id: 'g1' },
    { experience_id: 'private', user_id: 'maya', group_id: null },
  ];
  const ids = (on: Parameters<typeof quickMatcher>[0]) =>
    ['mine', 'shared', 'friend', 'private'].map(id => item(id)).filter(quickMatcher(on, { saves, userId: 'me', today: TODAY })).map(i => i.id);
  expect(ids(new Set())).toEqual(['mine', 'shared', 'friend', 'private']);
  expect(ids(new Set(['saved']))).toEqual(['mine', 'shared']);
  expect(ids(new Set(['friends']))).toEqual(['friend']);
  expect(ids(new Set(['saved', 'friends']))).toEqual([]);
  expect(ids(new Set(['events']))).toEqual([]);
});

test('Top picks keeps what matches the person’s quiz interests', () => {
  const match = quickMatcher(new Set(['top-picks']), { saves: [], userId: 'me', today: TODAY });
  expect(match(item('a', { matchesInterests: true }))).toBe(true);
  expect(match(item('b'))).toBe(false);
});
