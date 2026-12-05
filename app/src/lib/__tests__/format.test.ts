import { describe, expect, test } from '@jest/globals';
import {
  formatCardDateLine, formatCompactCount, formatCount, formatDate, formatDateRange, formatDeadline, formatDistance,
  formatDuration, formatInterested, formatMoney, formatPriceLevel, formatProgress, formatRating, formatRelative, formatTime,
  formatTimeRange, joinMeta,
} from '../format';

// Fixtures follow the text guide (Figma 4212:5070). "Now" is noon Wed, Dec 2 2026 in Austin.
const now = '2026-12-02T18:00:00Z';
const opts = { now };

describe('dates and times', () => {
  test('a 6 PM Austin December outing shows 7 PM in New York', () => {
    const outing = '2026-12-16T00:00:00Z';
    expect(formatCardDateLine(outing, opts)).toBe('Tue, Dec 15 · 6 PM');
    expect(formatCardDateLine(outing, { ...opts, timeZone: 'America/New_York' })).toBe('Tue, Dec 15 · 7 PM');
    expect(formatTime(outing, { style: 'full', timeZone: 'America/New_York' })).toBe('7:00 PM');
  });

  test('compact drops :00, full always shows minutes', () => {
    expect(formatTime('2026-11-15T00:00:00Z')).toBe('6 PM');
    expect(formatTime('2026-11-15T02:30:00Z')).toBe('8:30 PM');
    expect(formatTime('2026-11-15T00:00:00Z', { style: 'full' })).toBe('6:00 PM');
  });

  test('ranges write AM/PM once when both ends share it', () => {
    expect(formatTimeRange('2026-11-15T00:00:00Z', '2026-11-15T05:00:00Z', { style: 'full' })).toBe('6:00–11:00 PM');
    expect(formatTimeRange('2026-11-14T17:00:00Z', '2026-11-14T20:00:00Z')).toBe('11 AM–2 PM');
    expect(formatTimeRange('2026-11-14T20:00:00Z', '2026-11-15T00:00:00Z')).toBe('2–6 PM');
  });

  test('date ranges use a spaced en dash', () => {
    expect(formatDateRange('2026-11-14T18:00:00Z', '2026-11-15T18:00:00Z', opts)).toBe('Sat, Nov 14 – Sun, Nov 15');
    expect(formatDateRange('2026-11-14T15:00:00Z', '2026-11-14T23:00:00Z', opts)).toBe('Sat, Nov 14');
  });

  test('midnight is 12 AM and belongs to the new day', () => {
    expect(formatCardDateLine('2026-11-15T06:00:00Z', opts)).toBe('Sun, Nov 15 · 12 AM');
    expect(formatCardDateLine('2026-11-15T05:59:00Z', opts)).toBe('Sat, Nov 14 · 11:59 PM');
    expect(formatTimeRange('2026-11-15T05:00:00Z', '2026-11-15T07:00:00Z', opts)).toBe('Sat, Nov 14, 11 PM – Sun, Nov 15, 1 AM');
  });

  test('spring forward: 1:30 AM CST is followed an hour later by 3:30 AM CDT', () => {
    expect(formatTime('2027-03-14T07:30:00Z')).toBe('1:30 AM');
    expect(formatTime('2027-03-14T08:30:00Z')).toBe('3:30 AM');
    expect(formatTimeRange('2027-03-14T07:30:00Z', '2027-03-14T08:30:00Z')).toBe('1:30–3:30 AM');
    expect(formatDuration(60)).toBe('1 hr');
  });

  test('fall back: both 1:30 AMs show as 1:30 AM on Sun, Nov 1', () => {
    expect(formatCardDateLine('2026-11-01T06:30:00Z', opts)).toBe('Sun, Nov 1 · 1:30 AM');
    expect(formatCardDateLine('2026-11-01T07:30:00Z', opts)).toBe('Sun, Nov 1 · 1:30 AM');
  });

  test('the year shows only outside the current year, judged in the display zone', () => {
    // 11:30 PM Dec 31 in Austin is already 2027 in UTC.
    const newYearsEve = { now: '2027-01-01T05:30:00Z' };
    expect(formatDate('2026-12-31T20:00:00Z', newYearsEve)).toBe('Thu, Dec 31');
    expect(formatDate('2027-01-01T06:00:00Z', newYearsEve)).toBe('Fri, Jan 1, 2027');
    expect(formatDate('2027-01-03T18:00:00Z', opts)).toBe('Sun, Jan 3, 2027');
  });

  test('relative past time', () => {
    expect(formatRelative('2026-12-02T17:59:30Z', opts)).toBe('Just now');
    expect(formatRelative('2026-12-02T17:58:00Z', opts)).toBe('2m ago');
    expect(formatRelative('2026-12-02T13:00:00Z', opts)).toBe('5h ago');
    expect(formatRelative('2026-12-01T15:00:00Z', opts)).toBe('Yesterday');
    expect(formatRelative('2026-11-01T18:00:00Z', opts)).toBe('Nov 1');
    expect(formatRelative('2025-11-01T18:00:00Z', opts)).toBe('Nov 1, 2025');
  });

  test('deadlines count down under 24 h, then show the day and full time', () => {
    expect(formatDeadline('2026-12-02T23:12:00Z', opts)).toBe('Closes in 5h 12m');
    expect(formatDeadline('2026-12-02T18:12:00Z', opts)).toBe('Closes in 12m');
    expect(formatDeadline('2026-12-02T20:00:00Z', opts)).toBe('Closes in 2h');
    expect(formatDeadline('2026-12-03T18:00:00Z', opts)).toBe('Closes tomorrow at noon');
    expect(formatDeadline('2026-12-05T03:00:00Z', opts)).toBe('Closes Fri, Dec 4 at 9:00 PM');
    expect(formatDeadline('2026-12-02T17:00:00Z', opts)).toBe('Closed');
  });

  test('duration', () => {
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(150)).toBe('2.5 hrs');
    expect(formatDuration(120)).toBe('2 hrs');
    expect(formatDuration(null)).toBeNull();
    expect(formatDuration(0)).toBeNull();
  });
});

describe('money, distance, ratings', () => {
  test('prices', () => {
    expect(formatMoney({ min: 0 })).toBe('Free');
    expect(formatMoney({ min: 0 }, { unit: 'each' })).toBe('Free');
    expect(formatMoney({ min: 18 })).toBe('$18');
    expect(formatMoney({ min: 18, max: 18 })).toBe('$18');
    expect(formatMoney({ min: 12.5 })).toBe('$12.50');
    expect(formatMoney({ min: 5, max: 10 })).toBe('$5–10');
    expect(formatMoney({ min: 0, max: 10 })).toBe('Free–$10');
    expect(formatMoney({ min: 35, from: true })).toBe('$35+');
    expect(formatMoney({ min: 18 }, { unit: 'each' })).toBe('$18 each');
    expect(formatMoney({ min: 5, max: 10 }, { unit: 'per person' })).toBe('$5–10 per person');
  });

  test('an unknown price is null, never Free or $0', () => {
    expect(formatMoney({ min: null })).toBeNull();
    expect(formatMoney({ min: undefined, max: 10 })).toBeNull();
    expect(formatMoney({ min: Number.NaN })).toBeNull();
  });

  test('price level', () => {
    expect(formatPriceLevel(2)).toBe('$$');
    expect(formatPriceLevel(4)).toBe('$$$$');
    expect(formatPriceLevel(0)).toBeNull();
    expect(formatPriceLevel(null)).toBeNull();
  });

  test('distance: one decimal under 10 mi, whole from 10', () => {
    expect(formatDistance(0.94)).toBe('0.9 mi');
    expect(formatDistance(3.2)).toBe('3.2 mi');
    expect(formatDistance(9.96)).toBe('10 mi');
    expect(formatDistance(12.4)).toBe('12 mi');
    expect(formatDistance(null)).toBeNull();
  });

  test('rating uses the real review count and hides when there are no reviews', () => {
    expect(formatRating(4.5, 2100)).toBe('4.5★ (2.1k)');
    expect(formatRating(4, 950)).toBe('4.0★ (950)');
    expect(formatRating(4.5, 0)).toBeNull();
    expect(formatRating(null, 12)).toBeNull();
    expect(formatCompactCount(1000)).toBe('1k');
    expect(formatCompactCount(12_345)).toBe('12k');
    expect(formatCompactCount(1_250_000)).toBe('1.3M');
  });
});

describe('people and metadata', () => {
  test('counts and progress', () => {
    expect(formatCount(1, 'vote')).toBe('1 vote');
    expect(formatCount(4, 'vote')).toBe('4 votes');
    expect(formatCount(0, 'person', 'people')).toBe('0 people');
    expect(formatProgress(4, 6, 'voted')).toBe('4 of 6 voted');
  });

  test('interested', () => {
    expect(formatInterested('Maya', 23)).toBe('Maya +23 interested');
    expect(formatInterested('Maya', 23, 'full')).toBe('Maya and 23 others interested');
    expect(formatInterested('Maya', 1, 'full')).toBe('Maya and 1 other interested');
    expect(formatInterested(null, 24)).toBe('24 interested');
  });

  test('meta joiner skips unknown facts and drops the last fact first', () => {
    expect(joinMeta([formatMoney({ min: null }), formatDistance(1.8), 'Markets'])).toBe('1.8 mi · Markets');
    const place = [formatPriceLevel(2), formatRating(4.5, 2100), formatDistance(0.9), 'Brunch'];
    expect(joinMeta(place)).toBe('$$ · 4.5★ (2.1k) · 0.9 mi · Brunch');
    expect(joinMeta(place, { maxLength: 25 })).toBe('$$ · 4.5★ (2.1k) · 0.9 mi');
    expect(joinMeta(['A very long first fact'], { maxLength: 5 })).toBe('A very long first fact');
  });
});
