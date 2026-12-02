import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { GRID, cst } from '../../fixtures/golden';
import { buildCells } from '../../overlap';
import { AvailabilityGrid } from '../AvailabilityGrid';
import { cellName, heatStep, hitTest, layoutGrid, nextStatus, windowFrom, windowLabel } from '../grid';

const CHICAGO = 'America/Chicago';
const withIds = (cells: { start_at: string; end_at: string }[]) => cells.map(c => ({ id: c.start_at, ...c }));

describe('layout', () => {
  it('puts the golden weekend in two day columns of 12 hours, 10 AM first', () => {
    const layout = layoutGrid(withIds(buildCells(GRID)), CHICAGO);
    expect(layout.days.map(d => d.label)).toEqual(['Sat 12', 'Sun 13']);
    expect(layout.rows).toHaveLength(12);
    expect(layout.rows[0].label).toBe('10 AM');
    expect(layout.rows[11].label).toBe('9 PM');
  });

  it('gives the fall-back day 25 cells, with the repeated 1 AM as its own row', async () => {
    const cells = withIds(buildCells({ start_date: '2026-11-01', end_date: '2026-11-01', time_zone: CHICAGO, day_start_hour: 0, day_end_hour: 24 }));
    expect(cells).toHaveLength(25);
    const layout = layoutGrid(cells, CHICAGO);
    expect(layout.rows.map(r => r.label).slice(0, 3)).toEqual(['12 AM', '1 AM', '1 AM again']);
    await render(<AvailabilityGrid mode="edit" cells={cells} timeZone={CHICAGO} statusOf={() => null} onPaint={() => {}} />);
    expect(screen.getAllByRole('button')).toHaveLength(25);
  });

  it('gives the spring-forward day 23 cells and leaves the skipped 2 AM empty', async () => {
    const cells = withIds(buildCells({ start_date: '2026-03-08', end_date: '2026-03-08', time_zone: CHICAGO, day_start_hour: 0, day_end_hour: 24 }));
    expect(cells).toHaveLength(23);
    const layout = layoutGrid(cells, CHICAGO);
    expect(layout.rows.map(r => r.label)).not.toContain('2 AM');
    await render(<AvailabilityGrid mode="edit" cells={cells} timeZone={CHICAGO} statusOf={() => null} onPaint={() => {}} />);
    expect(screen.getAllByRole('button')).toHaveLength(23);
  });
});

describe('words and ranges', () => {
  const cells = withIds(buildCells(GRID));

  it('names cells and windows in the round zone', () => {
    expect(cellName({ start_at: cst('2026-12-12', 14) }, CHICAGO)).toBe('Sat 2 PM');
    expect(windowLabel(cst('2026-12-12', 14), cst('2026-12-12', 18), CHICAGO)).toBe('Sat 2–6 PM');
  });

  it('cycles a personal cell between free and busy', () => {
    expect(nextStatus(null)).toBe('free');
    expect(nextStatus('free')).toBe('busy');
    expect(nextStatus('busy')).toBe('free');
  });

  it('a tapped cell selects the round duration, cut at the end of the day', () => {
    const sat2 = cells.find(c => c.start_at === cst('2026-12-12', 14))!;
    expect(windowFrom(cells, sat2, 240, CHICAGO)).toEqual({ start_at: cst('2026-12-12', 14), end_at: cst('2026-12-12', 18) });
    const sat8 = cells.find(c => c.start_at === cst('2026-12-12', 20))!;
    expect(windowFrom(cells, sat8, 240, CHICAGO)).toEqual({ start_at: cst('2026-12-12', 20), end_at: cst('2026-12-12', 22) });
  });

  it('shades by share of the group, with nobody and everybody at the ends', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(n => heatStep(n, 6))).toEqual([0, 0, 1, 1, 2, 3, 4]);
  });

  it('turns a finger position into a row and day column', () => {
    const layout = { width: 300, labelWidth: 48, gap: 4, columns: 3, rows: [{ y: 20, height: 44 }, { y: 68, height: 44 }] };
    expect(hitTest(layout, 60, 30)).toEqual({ row: 0, column: 0 });
    expect(hitTest(layout, 290, 80)).toEqual({ row: 1, column: 2 });
    expect(hitTest(layout, 10, 30)).toBeNull();
    expect(hitTest(layout, 60, 5)).toBeNull();
  });
});
