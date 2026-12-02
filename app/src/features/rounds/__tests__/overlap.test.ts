import { describe, expect, it } from '@jest/globals';
import { ROUND_CONTRACT_VERSION } from '../contract';
import { CELL_COUNT, ELIGIBLE_MEMBERS, GRID, OVERLAP_SCENARIOS, cst } from '../fixtures/golden';
import { buildCells, computeOverlap, localToInstants, toInstant } from '../overlap';

const CHICAGO = 'America/Chicago';

describe('golden overlap scenarios', () => {
  const cells = buildCells(GRID);

  it('builds 10 AM to 10 PM cells for both days', () => {
    expect(ROUND_CONTRACT_VERSION).toBe(2);
    expect(cells).toHaveLength(CELL_COUNT);
    expect(cells[0]).toEqual({ start_at: cst('2026-12-12', 10), end_at: cst('2026-12-12', 11) });
    expect(cells[11]).toEqual({ start_at: cst('2026-12-12', 21), end_at: cst('2026-12-12', 22) });
    expect(cells[12].start_at).toBe(cst('2026-12-13', 10));
  });

  it.each(OVERLAP_SCENARIOS.map(s => [s.name, s] as const))('%s', (_name, s) => {
    const view = computeOverlap({
      cells, eligible: ELIGIBLE_MEMBERS, answers: s.answers, responded: s.responded,
      duration_min: s.duration_min, selected: s.selected, overlap_version: 7,
    });
    expect(view.best).toEqual(s.expect.best);
    expect(view.selected).toEqual(s.expect.selected);
    expect(view.eligible).toBe(s.expect.eligible);
    expect(view.responded).toBe(s.expect.responded);
    expect(view.overlap_version).toBe(7);
    for (const c of s.expect.cells) expect(view.cells.find(x => x.start_at === c.start_at)).toEqual(c);
    for (const c of view.cells) expect(c.free + c.busy + c.unknown).toBe(s.expect.eligible);
  });

  it('keeps unknown as unknown: nobody counts as free without an answer', () => {
    const view = computeOverlap({ cells, eligible: ELIGIBLE_MEMBERS, answers: {}, responded: ELIGIBLE_MEMBERS });
    expect(view.best).toBeNull();
    expect(view.cells.every(c => c.unknown === 2 && c.free === 0)).toBe(true);
    expect(view.responded).toBe(2);
  });

  it('ignores answers and responses from people who are no longer eligible', () => {
    const gone = '00000000-0000-4000-8000-000000000004';
    const answers = { [gone]: { [cst('2026-12-12', 10)]: 'free' as const } };
    const view = computeOverlap({ cells, eligible: ELIGIBLE_MEMBERS, answers, responded: [gone] });
    expect(view.cells[0]).toMatchObject({ free: 0, unknown: 2 });
    expect(view.responded).toBe(0);
  });

  it('never builds a window across the overnight gap', () => {
    const late = { start_at: cst('2026-12-12', 20), end_at: cst('2026-12-13', 0) };
    const view = computeOverlap({
      cells, eligible: ELIGIBLE_MEMBERS, answers: {}, responded: [], selected: late,
    });
    expect(view.selected).toBeNull();
  });
});

describe('daylight saving time in America/Chicago', () => {
  it('rejects the skipped spring-forward hour and splits the repeated fall-back hour', () => {
    expect(localToInstants('2026-03-08T02:30', CHICAGO)).toEqual([]);
    expect(localToInstants('2026-03-08T03:00', CHICAGO).map(toInstant)).toEqual(['2026-03-08T08:00:00Z']);
    expect(localToInstants('2026-11-01T01:30', CHICAGO).map(toInstant)).toEqual(['2026-11-01T06:30:00Z', '2026-11-01T07:30:00Z']);
    expect(localToInstants('2026-12-12T14:00', CHICAGO).map(toInstant)).toEqual(['2026-12-12T20:00:00Z']);
    expect(localToInstants('not a time', CHICAGO)).toEqual([]);
  });

  it('has 23 cells on the spring-forward day, with no 2 AM cell', () => {
    const cells = buildCells({ start_date: '2026-03-08', end_date: '2026-03-08', time_zone: CHICAGO, day_start_hour: 0, day_end_hour: 24 });
    expect(cells).toHaveLength(23);
    expect(cells[1]).toEqual({ start_at: '2026-03-08T07:00:00Z', end_at: '2026-03-08T08:00:00Z' }); // 1 AM CST
    expect(cells[2].start_at).toBe('2026-03-08T08:00:00Z'); // 3 AM CDT
  });

  it('has 25 cells on the fall-back day, with 1 AM twice', () => {
    const cells = buildCells({ start_date: '2026-11-01', end_date: '2026-11-01', time_zone: CHICAGO, day_start_hour: 0, day_end_hour: 24 });
    expect(cells).toHaveLength(25);
    expect(cells.slice(1, 3).map(c => c.start_at)).toEqual(['2026-11-01T06:00:00Z', '2026-11-01T07:00:00Z']);
  });

  it('counts a window across spring-forward as four real hours', () => {
    const cells = buildCells({ start_date: '2026-03-08', end_date: '2026-03-08', time_zone: CHICAGO, day_start_hour: 0, day_end_hour: 24 });
    const free = Object.fromEntries(cells.slice(0, 4).map(c => [c.start_at, 'free' as const]));
    const view = computeOverlap({ cells, eligible: ['a'], answers: { a: free }, responded: ['a'], duration_min: 240 });
    // Local 12 AM to 5 AM is four real hours: 12, 1, 3 and 4 AM.
    expect(view.best).toEqual({ start_at: '2026-03-08T06:00:00Z', end_at: '2026-03-08T10:00:00Z', free: 1, eligible: 1 });
  });

  it('keeps the two 1 AM fall-back cells apart', () => {
    const cells = buildCells({ start_date: '2026-11-01', end_date: '2026-11-01', time_zone: CHICAGO, day_start_hour: 0, day_end_hour: 24 });
    const answers = { a: { '2026-11-01T07:00:00Z': 'free' as const } }; // the second 1 AM (CST)
    const view = computeOverlap({ cells, eligible: ['a'], answers, responded: ['a'], duration_min: 60 });
    expect(view.best?.start_at).toBe('2026-11-01T07:00:00Z');
    expect(view.cells[1]).toMatchObject({ free: 0, unknown: 1 });
    expect(view.cells[2]).toMatchObject({ free: 1, unknown: 0 });
  });
});
