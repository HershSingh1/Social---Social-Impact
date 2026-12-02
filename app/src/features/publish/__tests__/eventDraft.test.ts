import { expect, jest, test } from '@jest/globals';
import { EMPTY_EVENT, EVENT_DURATION_MIN, draftFromEvent, eventPayload, parsePrice, validateEvent, type EventDraft } from '../eventDraft';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'key' }));

const NOW = new Date('2026-12-02T18:00:00Z');
const valid: EventDraft = { ...EMPTY_EVENT, name: ' Climbing Club Intro Night ', description: 'Meet the club, try the beginner wall and get fitted for shoes.',
  category: 'Active', startLocal: '2026-12-10T19:00', location: ' 979 Springdale Rd ', price: 'Free' };

test('an empty draft reports every required field', () => {
  expect(validateEvent(EMPTY_EVENT, NOW)).toEqual({ name: 'Enter a name.', description: 'Write at least 20 characters.', category: 'Choose a category.',
    startLocal: 'Choose a date and time.', location: 'Choose where it is.' });
});

test('a complete draft passes', () => { expect(validateEvent(valid, NOW)).toEqual({}); });

test('a start in the past, or on a time that does not exist, is refused with a reason', () => {
  expect(validateEvent({ ...valid, startLocal: '2026-12-01T19:00' }, NOW).startLocal).toBe('Pick a time in the future.');
  expect(validateEvent({ ...valid, startLocal: '2027-03-14T02:30' }, NOW).startLocal).toContain('doesn’t exist');
  expect(validateEvent({ ...valid, startLocal: '2027-11-07T01:30' }, new Date('2027-10-01T00:00:00Z')).startLocal).toBeUndefined();
});

test('price text is free, a dollar amount, or an error', () => {
  expect(parsePrice('Free')).toEqual({ kind: 'free' });
  expect(parsePrice(' $0 ')).toEqual({ kind: 'free' });
  expect(parsePrice('$12.50')).toEqual({ kind: 'exact', amount: 12.5 });
  expect(parsePrice('18')).toEqual({ kind: 'exact', amount: 18 });
  expect(parsePrice('cheap')).toBeNull();
  expect(parsePrice('-4')).toBeNull();
  expect(validateEvent({ ...valid, price: 'cheap' }, NOW).price).toBe('Enter a price like 12.50, or Free.');
});

test('a cover photo has to be confirmed as shareable', () => {
  expect(validateEvent({ ...valid, imageUrl: 'https://x.test/c.jpg' }, NOW).photoConfirmed).toBe('Confirm you may share this photo.');
  expect(validateEvent({ ...valid, imageUrl: 'https://x.test/c.jpg', photoConfirmed: true }, NOW)).toEqual({});
});

test('the payload is one fixed session with a default end, a free or exact price, and no host fields', () => {
  const free = eventPayload(valid);
  expect(free).toMatchObject({ name: 'Climbing Club Intro Night', address: '979 Springdale Rd', timing_kind: 'fixed', duration_min: EVENT_DURATION_MIN, price_kind: 'free',
    sessions: [{ start_local: '2026-12-10T19:00', end_local: '2026-12-10T21:00' }] });
  expect(free).not.toHaveProperty('price_min');
  expect(free).not.toHaveProperty('source');
  for (const key of ['host_id', 'added_by', 'origin', 'organization_id']) expect(free).not.toHaveProperty(key);
  expect(eventPayload({ ...valid, price: '$12.50', lat: 30.2, lng: -97.7, imageUrl: 'https://x.test/c.jpg', photoConfirmed: true }, 'sub-1'))
    .toMatchObject({ price_kind: 'exact', price_min: 12.5, lat: 30.2, lng: -97.7, image_url: 'https://x.test/c.jpg', photo_confirmed: true, submission_id: 'sub-1' });
});

test('the end of an event that crosses midnight lands on the next day', () => {
  expect(eventPayload({ ...valid, startLocal: '2026-12-10T23:00' }).sessions[0].end_local).toBe('2026-12-11T01:00');
});

test('a sent-back submission becomes the same draft again', () => {
  const payload = eventPayload({ ...valid, price: '20', lat: 30.2, lng: -97.7 });
  expect(draftFromEvent({ payload })).toEqual({ ...valid, name: 'Climbing Club Intro Night', location: '979 Springdale Rd', price: '20', lat: 30.2, lng: -97.7 });
});
