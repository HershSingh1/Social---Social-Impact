// "Today" for collections is the Austin calendar date, matching the in_season_collections RLS policy.
export const CHICAGO = 'America/Chicago';

export function chicagoToday(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: CHICAGO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export type Season = 'live' | 'upcoming' | 'ended';

export function seasonOf(c: { starts_on: string; ends_on: string }, now: Date = new Date()): Season {
  const today = chicagoToday(now);
  if (today < c.starts_on) return 'upcoming';
  if (today > c.ends_on) return 'ended';
  return 'live';
}

export const isLiveToday = (c: { starts_on: string; ends_on: string }, now: Date = new Date()) => seasonOf(c, now) === 'live';
