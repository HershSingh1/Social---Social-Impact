import { describe, expect, it } from 'vitest';
import { chicagoToday, isLiveToday, seasonOf } from './collections';

const c = { starts_on: '2026-12-01', ends_on: '2026-12-31' };

describe('collections season', () => {
  it('uses the Chicago date, not UTC', () => {
    // 03:00 UTC on Jan 1 is still Dec 31 at 21:00 in Chicago (CST).
    expect(chicagoToday(new Date('2027-01-01T03:00:00Z'))).toBe('2026-12-31');
    expect(isLiveToday(c, new Date('2027-01-01T03:00:00Z'))).toBe(true);
    expect(isLiveToday(c, new Date('2027-01-01T06:30:00Z'))).toBe(false);
  });
  it('includes both boundary days', () => {
    expect(seasonOf(c, new Date('2026-12-01T18:00:00Z'))).toBe('live');
    expect(seasonOf(c, new Date('2026-12-31T18:00:00Z'))).toBe('live');
  });
  it('reports upcoming and ended', () => {
    expect(seasonOf(c, new Date('2026-11-30T18:00:00Z'))).toBe('upcoming');
    expect(seasonOf(c, new Date('2027-01-02T18:00:00Z'))).toBe('ended');
  });
});
