// PLAN-3 (TEC-165): pure layout and wording for the hourly availability grid. Columns are local days, rows are local
// hours, both in the round's time zone. Nothing here touches React, so the DST and wording rules are tested directly.
import { formatTimeRange } from '@/lib/format';
import { zonedParts } from '@/lib/time';
import type { AvailabilityStatus, Instant } from '../contract';

export type GridCell = { id: string; start_at: Instant; end_at: Instant };
export type GridDay = { date: string; label: string };
export type GridRow<T> = { key: string; label: string; cells: (T | null)[] };
export type GridLayout<T> = { days: GridDay[]; rows: GridRow<T>[] };

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function hourLabel(hour: number): string {
  return `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;
}

/**
 * Groups cells by local day and local hour. A fall-back day repeats an hour, which gets its own row (the second one is
 * marked "again"); a spring-forward day has no cell for the skipped hour, which stays null in that column.
 */
export function layoutGrid<T extends { start_at: Instant }>(cells: readonly T[], timeZone: string): GridLayout<T> {
  const days: GridDay[] = [];
  const byDay = new Map<string, Map<string, T>>();
  const rowKeys = new Map<string, { hour: number; repeat: number }>();
  for (const cell of cells) {
    const p = zonedParts(cell.start_at, timeZone);
    const date = `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
    let column = byDay.get(date);
    if (!column) {
      column = new Map();
      byDay.set(date, column);
      days.push({ date, label: `${WEEKDAYS[p.weekday]} ${p.day}` });
    }
    let repeat = 0;
    while (column.has(`${p.hour}#${repeat}`)) repeat += 1;
    const key = `${p.hour}#${repeat}`;
    column.set(key, cell);
    rowKeys.set(key, { hour: p.hour, repeat });
  }
  const ordered = [...rowKeys.entries()].sort(([, a], [, b]) => a.hour - b.hour || a.repeat - b.repeat);
  return {
    days,
    rows: ordered.map(([key, { hour, repeat }]) => ({
      key,
      label: repeat ? `${hourLabel(hour)} again` : hourLabel(hour),
      cells: days.map(d => byDay.get(d.date)?.get(key) ?? null),
    })),
  };
}

/** "Sat 2 PM": what a screen reader says before a cell's state. */
export function cellName(cell: { start_at: Instant }, timeZone: string): string {
  const p = zonedParts(cell.start_at, timeZone);
  return `${WEEKDAYS[p.weekday]} ${hourLabel(p.hour)}`;
}

export function statusWord(status: AvailabilityStatus | null | undefined): string {
  return status === 'free' ? 'free' : status === 'busy' ? 'busy' : 'not set';
}

/** Tapping a cell in personal mode: not set or busy becomes free, free becomes busy. */
export function nextStatus(status: AvailabilityStatus | null | undefined): AvailabilityStatus {
  return status === 'free' ? 'busy' : 'free';
}

/** "4 of 6 free". */
export function freeOf(free: number, eligible: number): string {
  return `${free} of ${eligible} free`;
}

/** Heat step 0 (none, outlined) to 4 (everyone), the same buckets as the 3.4 frame. */
export function heatStep(free: number, eligible: number): 0 | 1 | 2 | 3 | 4 {
  if (eligible <= 0 || free <= 0) return 0;
  if (free >= eligible) return 4;
  const share = free / eligible;
  if (share > 0.75) return 3;
  if (share > 0.5) return 2;
  if (share > 0.2) return 1;
  return 0;
}

/** "Sat 2–6 PM" for a summary row, in the round's zone. */
export function windowLabel(start: Instant, end: Instant, timeZone: string): string {
  const day = WEEKDAYS[zonedParts(start, timeZone).weekday];
  return `${day} ${formatTimeRange(start, end, { timeZone })}`;
}

/**
 * Cells covered by [start, end), in time order. Used to outline the selected range and to build a drag range in one
 * column.
 */
export function cellsIn<T extends { start_at: Instant; end_at: Instant }>(cells: readonly T[], start: Instant, end: Instant): T[] {
  const a = Date.parse(start);
  const b = Date.parse(end);
  return cells.filter(c => Date.parse(c.start_at) >= a && Date.parse(c.end_at) <= b);
}

/** The window of `durationMin` starting at a tapped cell, or the run up to the end of that day's cells. */
export function windowFrom<T extends { start_at: Instant; end_at: Instant }>(cells: readonly T[], from: T, durationMin: number,
  timeZone: string): { start_at: Instant; end_at: Instant } {
  const day = zonedParts(from.start_at, timeZone);
  const sameDay = cells.filter(c => {
    const p = zonedParts(c.start_at, timeZone);
    return p.year === day.year && p.month === day.month && p.day === day.day && Date.parse(c.start_at) >= Date.parse(from.start_at);
  });
  let end = from.start_at;
  for (const c of sameDay) {
    if (c.start_at !== end || Date.parse(c.end_at) - Date.parse(from.start_at) > durationMin * 60_000) break;
    end = c.end_at;
  }
  return { start_at: from.start_at, end_at: end };
}

/** Grid geometry measured with onLayout, for turning a finger position into a cell during a drag. */
export type HitLayout = { width: number; labelWidth: number; gap: number; rows: { y: number; height: number }[]; columns: number };

export function hitTest(layout: HitLayout, x: number, y: number): { row: number; column: number } | null {
  const row = layout.rows.findIndex(r => y >= r.y && y < r.y + r.height);
  if (row < 0 || layout.columns <= 0) return null;
  const left = layout.labelWidth + layout.gap;
  const columnWidth = (layout.width - left - layout.gap * (layout.columns - 1)) / layout.columns;
  if (x < left || columnWidth <= 0) return null;
  const column = Math.floor((x - left) / (columnWidth + layout.gap));
  return column < layout.columns ? { row, column } : null;
}
