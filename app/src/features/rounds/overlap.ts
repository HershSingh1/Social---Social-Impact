// PLAN-1a (TEC-161): reference for get_round_overlap. The SQL function must give the same answer for the same input;
// the golden fixtures pin both. A member counts as free for a window only when free in every one of its cells.
import { ROUND_LIMITS, type AvailabilityStatus, type Id, type Instant, type Interval, type LocalDate, type OverlapCell,
  type OverlapView, type OverlapWindow } from './contract';

const HOUR = 3_600_000;

/** `YYYY-MM-DDTHH:MM:SSZ`, the one instant format the server writes. */
export function toInstant(ms: number): Instant {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function wallClock(ms: number, zone: string) {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    formatters.set(zone, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { local: `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`, hour: Number(p.hour) };
}

/**
 * Every instant that a wall-clock time `YYYY-MM-DDTHH:MM` names in `zone`, earliest first. Empty for a time skipped by
 * spring-forward (rejected, rule 4); two instants for a time repeated by fall-back, so the caller must pick one.
 */
export function localToInstants(local: string, zone: string): number[] {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) return [];
  const naive = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  // The zone's offsets a day either side cover both sides of any transition in between.
  const offsets = new Set([naive - 86_400_000, naive + 86_400_000].map(t => Date.parse(`${wallClock(t, zone).local}:00Z`) - t));
  return [...offsets].map(o => naive - o).filter(t => wallClock(t, zone).local === local).sort((a, b) => a - b);
}

function nextDate(date: LocalDate): LocalDate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export type CellGrid = {
  start_date: LocalDate;
  end_date: LocalDate;
  time_zone: string;
  day_start_hour?: number;
  day_end_hour?: number;
};

/**
 * Hourly half-open cells from local midnight of start_date to local midnight after end_date, kept when their local hour
 * is in [day_start_hour, day_end_hour). Stepping by real hours means a spring-forward hour never appears and a
 * fall-back hour appears twice, once per instant. Assumes whole-hour offsets, as in America/Chicago.
 */
export function buildCells(grid: CellGrid): Interval[] {
  const from = grid.day_start_hour ?? ROUND_LIMITS.defaultDayStartHour;
  const to = grid.day_end_hour ?? ROUND_LIMITS.defaultDayEndHour;
  const [start] = localToInstants(`${grid.start_date}T00:00`, grid.time_zone);
  const [end] = localToInstants(`${nextDate(grid.end_date)}T00:00`, grid.time_zone);
  if (start === undefined || end === undefined) throw new Error('invalid_date_range');
  const cells: Interval[] = [];
  for (let t = start; t < end; t += HOUR) {
    const { hour } = wallClock(t, grid.time_zone);
    if (hour >= from && hour < to) cells.push({ start_at: toInstant(t), end_at: toInstant(t + HOUR) });
  }
  return cells;
}

/** user id → cell start → answer. A missing entry is unknown, never free. */
export type Answers = Record<Id, Record<Instant, AvailabilityStatus>>;

export type OverlapInput = {
  cells: readonly Interval[];
  /** Round members who are still active in the group. The denominator for every count. */
  eligible: readonly Id[];
  answers: Answers;
  /** Members who explicitly submitted availability; an all-busy submission counts. */
  responded: readonly Id[];
  duration_min?: number;
  selected?: Interval | null;
  overlap_version?: number;
};

/** Members free in every cell of [start, end), or null when that range is not a run of consecutive cells. */
function freeThroughout(input: OverlapInput, startMs: number, endMs: number): number | null {
  const inside = input.cells.filter(c => Date.parse(c.start_at) >= startMs && Date.parse(c.end_at) <= endMs);
  if (endMs <= startMs || inside.length !== (endMs - startMs) / HOUR) return null;
  return input.eligible.filter(u => inside.every(c => input.answers[u]?.[c.start_at] === 'free')).length;
}

function windowOf(input: OverlapInput, interval: Interval | null | undefined): OverlapWindow | null {
  if (!interval) return null;
  const free = freeThroughout(input, Date.parse(interval.start_at), Date.parse(interval.end_at));
  return free === null ? null : { ...interval, free, eligible: input.eligible.length };
}

export function computeOverlap(input: OverlapInput): OverlapView {
  const eligible = input.eligible.length;
  const span = (input.duration_min ?? ROUND_LIMITS.defaultDurationMin) * 60_000;
  const cells: OverlapCell[] = input.cells.map(c => {
    let free = 0;
    let busy = 0;
    for (const u of input.eligible) {
      const a = input.answers[u]?.[c.start_at];
      if (a === 'free') free += 1;
      else if (a === 'busy') busy += 1;
    }
    return { start_at: c.start_at, end_at: c.end_at, free, busy, unknown: eligible - free - busy };
  });

  // Candidates start at each cell and span duration_min of consecutive cells. Equal-duration windows that share a
  // start are the same window, so earliest start is the whole tie-break.
  let best: OverlapWindow | null = null;
  for (const c of input.cells) {
    const start = Date.parse(c.start_at);
    const free = freeThroughout(input, start, start + span);
    if (free !== null && free > 0 && (!best || free > best.free)) {
      best = { start_at: c.start_at, end_at: toInstant(start + span), free, eligible };
    }
  }

  const responded = new Set(input.responded.filter(u => input.eligible.includes(u))).size;
  return { cells, best, selected: windowOf(input, input.selected), eligible, responded, overlap_version: input.overlap_version ?? 0 };
}
