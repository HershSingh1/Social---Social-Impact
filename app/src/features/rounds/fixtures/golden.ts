// PLAN-1a (TEC-161): golden planning fixtures. Fixed clock, synthetic UUIDs, no production data.
// supabase/tests/rounds.test.sql rebuilds the same actors, round and overlap scenarios by hand with these ids and
// expected values; change both together. The ballot scenarios are data for PLAN-5/PLAN-6 and nothing evaluates them yet.
import type { AvailabilityStatus, CloseResult, Id, Instant, Interval, OverlapCell, OverlapWindow, StartRoundArgs } from '../contract';
import type { Answers, CellGrid } from '../overlap';

const id = (n: number): Id => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Monday 7 December 2026, 9:00 AM in Austin. */
export const NOW: Instant = '2026-12-07T15:00:00Z';

export const ACTORS = {
  ana: id(1), // organizer, group member
  ben: id(2), // group member
  omar: id(3), // outsider, in no group of theirs
  cleo: id(4), // in the round at start, removed from the group afterwards
  dev: id(5), // in the round at start, blocked afterwards
} as const;

export const GROUP_ID = id(11);
export const OTHER_GROUP_ID = id(12); // Omar's group, for cross-group substitution
export const ROUND_ID = id(20);

/** One fixed session that fits Saturday afternoon, one that never can (Friday only), one place open all day. */
export const CATALOG = {
  compatibleShow: {
    id: id(31), name: 'Saturday matinee', category: 'Arts', timing_kind: 'fixed' as const,
    sessions: [{ start_local: '2026-12-12T15:00', end_local: '2026-12-12T17:00' }],
    source: 'PLACEHOLDER: golden fixture',
  },
  fridayOnlyShow: {
    id: id(32), name: 'Friday late show', category: 'Arts', timing_kind: 'fixed' as const,
    sessions: [{ start_local: '2026-12-11T19:00', end_local: '2026-12-11T21:00' }],
    source: 'PLACEHOLDER: golden fixture',
  },
  flexiblePlace: {
    id: id(33), name: 'Riverside park', category: 'Outdoors', timing_kind: 'flexible' as const,
    hours_text: 'Daily 8 AM to 10 PM', duration_min: 120,
    source: 'PLACEHOLDER: golden fixture',
  },
};

/** Ana starts a Help-us-decide round for the weekend of 12 and 13 December, in Austin. */
export const START_ROUND: StartRoundArgs = {
  client_key: id(41),
  group_id: GROUP_ID,
  mode: 'quiz',
  title: 'Weekend plan',
  description: null,
  experience_ids: [CATALOG.compatibleShow.id, CATALOG.fridayOnlyShow.id, CATALOG.flexiblePlace.id],
  start_date: '2026-12-12',
  end_date: '2026-12-13',
  duration_min: 240,
  time_zone: 'America/Chicago',
  collect_by: '2026-12-10T00:00:00Z',
  vote_by: '2026-12-11T18:00:00Z',
  repeat_rule: null,
};

export const GRID: CellGrid = {
  start_date: START_ROUND.start_date, end_date: START_ROUND.end_date, time_zone: START_ROUND.time_zone,
  day_start_hour: 10, day_end_hour: 22,
};
/** 10 AM to 10 PM on two days. */
export const CELL_COUNT = 24;

/** The UTC instant of an hour on a December day in Austin (CST, UTC-6). */
export function cst(day: '2026-12-12' | '2026-12-13', hour: number): Instant {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hour + 6)).toISOString().replace(/\.\d{3}Z$/, 'Z');
}
const span = (day: '2026-12-12' | '2026-12-13', from: number, to: number): Interval =>
  ({ start_at: cst(day, from), end_at: cst(day, to) });
function mark(day: '2026-12-12' | '2026-12-13', from: number, to: number, status: AvailabilityStatus) {
  const out: Record<Instant, AvailabilityStatus> = {};
  for (let h = from; h < to; h += 1) out[cst(day, h)] = status;
  return out;
}
const win = (i: Interval, free: number): OverlapWindow => ({ ...i, free, eligible: 2 });

export type OverlapScenario = {
  name: string;
  duration_min: number;
  answers: Answers;
  responded: Id[];
  selected: Interval | null;
  expect: {
    best: OverlapWindow | null;
    selected: OverlapWindow | null;
    eligible: number;
    responded: number;
    /** Spot checks; every other cell follows from answers. */
    cells: OverlapCell[];
  };
};

const { ana, ben } = ACTORS;
export const ELIGIBLE_MEMBERS: Id[] = [ana, ben];
const cell = (start: Instant, free: number, busy: number, unknown: number): OverlapCell =>
  ({ start_at: start, end_at: new Date(Date.parse(start) + 3_600_000).toISOString().replace(/\.\d{3}Z$/, 'Z'), free, busy, unknown });

const SAT_2_TO_6 = span('2026-12-12', 14, 18);
const SUN_6_TO_10 = span('2026-12-13', 18, 22);

export const OVERLAP_SCENARIOS: OverlapScenario[] = [
  {
    name: 'no_data',
    duration_min: 240, answers: {}, responded: [], selected: null,
    expect: { best: null, selected: null, eligible: 2, responded: 0, cells: [cell(cst('2026-12-12', 10), 0, 0, 2)] },
  },
  {
    name: 'partial_answers',
    duration_min: 240,
    answers: { [ana]: { ...mark('2026-12-12', 10, 14, 'busy'), ...mark('2026-12-12', 14, 18, 'free') } },
    responded: [ana], selected: null,
    expect: {
      best: win(SAT_2_TO_6, 1), selected: null, eligible: 2, responded: 1,
      cells: [cell(cst('2026-12-12', 10), 0, 1, 1), cell(cst('2026-12-12', 14), 1, 0, 1), cell(cst('2026-12-13', 10), 0, 0, 2)],
    },
  },
  {
    // Ana is free only at 2 PM and Ben only at 3 PM: each hour has one person free, but no two-hour window has anyone
    // free for all of it.
    name: 'alternating',
    duration_min: 120,
    answers: {
      [ana]: { ...mark('2026-12-12', 14, 15, 'free'), ...mark('2026-12-12', 15, 16, 'busy') },
      [ben]: { ...mark('2026-12-12', 14, 15, 'busy'), ...mark('2026-12-12', 15, 16, 'free') },
    },
    responded: [ana, ben], selected: span('2026-12-12', 14, 16),
    expect: {
      best: null, selected: win(span('2026-12-12', 14, 16), 0), eligible: 2, responded: 2,
      cells: [cell(cst('2026-12-12', 14), 1, 1, 0), cell(cst('2026-12-12', 15), 1, 1, 0)],
    },
  },
  {
    name: 'best_is_selected',
    duration_min: 240,
    answers: { [ana]: mark('2026-12-12', 14, 18, 'free'), [ben]: mark('2026-12-12', 14, 18, 'free') },
    responded: [ana, ben], selected: SAT_2_TO_6,
    expect: {
      best: win(SAT_2_TO_6, 2), selected: win(SAT_2_TO_6, 2), eligible: 2, responded: 2,
      cells: [cell(cst('2026-12-12', 14), 2, 0, 0), cell(cst('2026-12-12', 18), 0, 0, 2)],
    },
  },
  {
    name: 'alternate_selected',
    duration_min: 240,
    answers: {
      [ana]: { ...mark('2026-12-12', 14, 18, 'free'), ...mark('2026-12-13', 18, 22, 'free') },
      [ben]: { ...mark('2026-12-12', 14, 18, 'free'), ...mark('2026-12-13', 18, 22, 'busy') },
    },
    responded: [ana, ben], selected: SUN_6_TO_10,
    expect: {
      best: win(SAT_2_TO_6, 2), selected: win(SUN_6_TO_10, 1), eligible: 2, responded: 2,
      cells: [cell(cst('2026-12-13', 18), 1, 1, 0)],
    },
  },
  {
    name: 'empty_selection',
    duration_min: 240,
    answers: { [ana]: mark('2026-12-12', 14, 18, 'free'), [ben]: mark('2026-12-12', 14, 18, 'free') },
    responded: [ana, ben], selected: null,
    expect: { best: win(SAT_2_TO_6, 2), selected: null, eligible: 2, responded: 2, cells: [] },
  },
  {
    // Saturday 2-6 PM, Saturday 3-7 PM and Sunday 2-6 PM all have both free; the earliest start wins.
    name: 'tied_windows',
    duration_min: 240,
    answers: {
      [ana]: { ...mark('2026-12-12', 14, 19, 'free'), ...mark('2026-12-13', 14, 18, 'free') },
      [ben]: { ...mark('2026-12-12', 14, 19, 'free'), ...mark('2026-12-13', 14, 18, 'free') },
    },
    responded: [ana, ben], selected: span('2026-12-13', 14, 18),
    expect: {
      best: win(SAT_2_TO_6, 2), selected: win(span('2026-12-13', 14, 18), 2), eligible: 2, responded: 2, cells: [],
    },
  },
];

/** Time candidates for the ballot scenarios. */
export const TIMES = { sat: { id: id(51), ...SAT_2_TO_6 }, sun: { id: id(52), ...span('2026-12-13', 14, 18) } };

export type BallotScenario = {
  name: string;
  ballots: { voter: Id; activity_ids: Id[]; time_id: Id }[];
  expect: Omit<Extract<CloseResult, { outcome: 'confirmed' }>, 'plan_id'> | Extract<CloseResult, { outcome: 'no_votes' }>;
};

export const BALLOT_SCENARIOS: BallotScenario[] = [
  {
    // Both activities get two approvals. Each one's earliest compatible start is Saturday 2 PM, so order added decides.
    name: 'activity_tie',
    ballots: [
      { voter: ana, activity_ids: [CATALOG.compatibleShow.id, CATALOG.flexiblePlace.id], time_id: TIMES.sat.id },
      { voter: ben, activity_ids: [CATALOG.compatibleShow.id, CATALOG.flexiblePlace.id], time_id: TIMES.sun.id },
    ],
    expect: { outcome: 'confirmed', winner: { experience_id: CATALOG.compatibleShow.id, time_id: TIMES.sat.id }, tie_reason: 'order_added' },
  },
  {
    // The Friday-only show has the most approvals but no compatible time, so it can never win a weekend slot.
    name: 'incompatible_session',
    ballots: [
      { voter: ana, activity_ids: [CATALOG.fridayOnlyShow.id, CATALOG.compatibleShow.id], time_id: TIMES.sat.id },
      { voter: ben, activity_ids: [CATALOG.fridayOnlyShow.id], time_id: TIMES.sat.id },
    ],
    expect: { outcome: 'confirmed', winner: { experience_id: CATALOG.compatibleShow.id, time_id: TIMES.sat.id }, tie_reason: 'none' },
  },
  {
    name: 'zero_ballots',
    ballots: [],
    expect: { outcome: 'no_votes', plan_id: null, winner: null, tie_reason: null },
  },
];
