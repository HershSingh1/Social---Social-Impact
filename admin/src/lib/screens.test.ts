import { describe, expect, it } from 'vitest';
import { hubSections, initials, isEmptyScreen, isUuid, memberLabel, planTag, planWhen, readParams, reviewSummary, rsvpSections, rsvpSummary, screenHref, shortWhen, ticketPrice, viewerChoice, withParams } from './screens';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

describe('URL params', () => {
  it('keeps only valid uuids', () => {
    const p = readParams(new URLSearchParams(`as=${A}&plan=nope&group=${B}`));
    expect(p).toEqual({ as: A, plan: '', group: B, listing: '' });
    expect(isUuid('x')).toBe(false);
  });
  it('replaces and removes keys without touching others', () => {
    const next = withParams(new URLSearchParams(`as=${A}&x=1`), { plan: B, as: '' });
    expect(next.get('plan')).toBe(B); expect(next.has('as')).toBe(false); expect(next.get('x')).toBe('1');
  });
  it('builds a screen link that carries the query', () => {
    expect(screenHref('plan', new URLSearchParams(`as=${A}`))).toBe(`/screens/plan?as=${A}`);
    expect(screenHref('home', new URLSearchParams())).toBe('/screens/home');
  });
});

describe('initials and empties', () => {
  it('takes first and last initial', () => {
    expect(initials('Maya Kim')).toBe('MK');
    expect(initials('  hersh  ')).toBe('H');
    expect(initials('Ana de la Cruz')).toBe('AC');
    expect(initials('')).toBe('?');
  });
  it('treats null, empty array and empty object as empty', () => {
    expect([null, undefined, [], {}].every(isEmptyScreen)).toBe(true);
    expect([[1], { a: 1 }, 0, 'x'].some(isEmptyScreen)).toBe(false);
  });
});

describe('planWhen', () => {
  it('collapses a shared AM/PM like the Figma frame', () => {
    expect(planWhen('2026-11-15T21:00:00Z', '2026-11-15T23:00:00Z')).toBe('Sun, Nov 15 · 3:00–5:00 PM');
  });
  it('spells out both ends across AM and PM', () => {
    expect(planWhen('2026-11-15T17:00:00Z', '2026-11-15T20:00:00Z')).toBe('Sun, Nov 15 · 11:00 AM–2:00 PM');
  });
  it('shows both days past midnight, and falls back for bad zones and ends', () => {
    expect(planWhen('2026-11-16T03:00:00Z', '2026-11-16T07:00:00Z')).toBe('Sun, Nov 15 · 9:00 PM – Mon, Nov 16 · 1:00 AM');
    expect(planWhen('2026-11-15T21:00:00Z', '', 'Not/AZone')).toBe('Sun, Nov 15 · 3:00 PM');
    expect(planWhen('', '')).toBe('Time not set');
  });
  it('uses the plan zone', () => {
    expect(planWhen('2026-11-15T21:00:00Z', '2026-11-15T23:00:00Z', 'America/New_York')).toBe('Sun, Nov 15 · 4:00–6:00 PM');
  });
});

describe('shortWhen', () => {
  it('drops minutes on the hour', () => {
    expect(shortWhen('2026-11-15T02:00:00Z')).toBe('Sat, Nov 14 · 8 PM');
    expect(shortWhen('2026-11-15T02:30:00Z')).toBe('Sat, Nov 14 · 8:30 PM');
  });
});

describe('planTag and ticketPrice', () => {
  it('maps state to a tag', () => {
    expect(planTag('sent')).toEqual({ label: 'Confirmed', tone: 'primary' });
    expect(planTag('cancelled').tone).toBe('danger');
    expect(planTag('draft').label).toBe('Draft');
  });
  it('words the price snapshot', () => {
    expect(ticketPrice({ kind: 'exact', min: 18, max: null })).toBe('$18 each');
    expect(ticketPrice({ kind: 'estimated', min: 5, max: 9 })).toBe('About $5–9 each');
    expect(ticketPrice({ kind: 'free' })).toBe('Free');
    expect(ticketPrice({ kind: 'unknown', min: null })).toBeNull();
    expect(ticketPrice(null)).toBeNull();
  });
});

const rsvps = [
  { user_id: A, display_name: 'Maya Kim', status: 'going', removed_at: null },
  { user_id: B, display_name: 'Hersh Singh', status: 'going', removed_at: null },
  { user_id: 'c', display_name: 'Sam Patel', status: 'maybe', removed_at: null },
  { user_id: 'd', display_name: 'Priya Nair', status: 'awaiting', removed_at: null },
  { user_id: 'e', display_name: 'Gone Person', status: 'going', removed_at: '2026-11-01T00:00:00Z' },
];

describe('RSVP roster', () => {
  it('groups by answer, skips people who left, marks the viewer', () => {
    const sections = rsvpSections(rsvps, B);
    expect(sections.map(x => `${x.label} ${x.people.length}`)).toEqual(['Going 2', 'Maybe 1', 'No reply 1']);
    expect(sections[0]!.people.find(p => p.you)?.name).toBe('Hersh Singh');
    expect(sections[0]!.people[0]!.initials).toBe('MK');
  });
  it('summarises like the plan card', () => {
    expect(rsvpSummary(rsvps)).toBe('2 going · 1 maybe · 1 no reply');
    expect(rsvpSummary([])).toBe('No one has replied yet');
  });
  it('lights the viewer’s segment', () => {
    expect(viewerChoice(rsvps, A)).toBe('Yes');
    expect(viewerChoice(rsvps, 'c')).toBe('Maybe');
    expect(viewerChoice(rsvps, 'd')).toBeNull();
    expect(viewerChoice(rsvps, '')).toBeNull();
    expect(viewerChoice(rsvps, 'e')).toBeNull();
  });
});

describe('reviewSummary', () => {
  it('averages to one decimal', () => {
    expect(reviewSummary([5, 3])).toBe('4.0★ (2)');
    expect(reviewSummary([])).toBeNull();
  });
});

describe('group hub', () => {
  it('counts members who have not left', () => {
    expect(memberLabel([{ removed_at: null }, { removed_at: 'x' }])).toBe('1 member');
    expect(memberLabel([{}, {}])).toBe('2 members');
  });
  it('sorts plans and counts drafts instead of drawing them', () => {
    const now = new Date('2026-11-10T00:00:00Z').getTime();
    const hub = hubSections([
      { id: '1', experience_name: 'Comedy', state: 'sent', start_at: '2026-11-15T02:00:00Z', end_at: '2026-11-15T04:00:00Z', organizer_name: 'Maya' },
      { id: '2', experience_name: 'Bowling', state: 'sent', start_at: '2026-11-01T02:00:00Z', end_at: '2026-11-01T04:00:00Z' },
      { id: '3', experience_name: 'Hike', state: 'cancelled', start_at: '2026-11-20T02:00:00Z', end_at: '2026-11-20T04:00:00Z' },
      { id: '4', experience_name: 'Idea', state: 'draft' },
    ], now);
    expect(hub.upcoming.map(p => p.id)).toEqual(['1']);
    expect(hub.upcoming[0]!.caption).toBe('Sat, Nov 14 · 8 PM · by Maya');
    expect(hub.past.map(p => p.id)).toEqual(['2']);
    expect(hub.cancelled.map(p => p.id)).toEqual(['3']);
    expect(hub.drafts).toBe(1);
  });
});
