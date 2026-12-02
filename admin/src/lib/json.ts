// Loose readers for jsonb rows whose exact keys may drift from what we expect.
import type { Row } from '../api';

export const isRow = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v);
export const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter(isRow) : []);
export const rec = (v: unknown): Row => (isRow(v) ? v : {});

export function text(v: unknown): string {
  if (v == null || v === '') return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return JSON.stringify(v);
}
/** First present key wins, so a renamed column can be listed as an alternative. */
export const pick = (r: Row, ...keys: string[]): unknown => { for (const k of keys) if (r[k] != null) return r[k]; return undefined; };
export const s = (r: Row, ...keys: string[]) => text(pick(r, ...keys));
export const n = (r: Row, ...keys: string[]) => { const v = pick(r, ...keys); return typeof v === 'number' ? v : Number(v ?? 0) || 0; };
export const b = (r: Row, ...keys: string[]) => pick(r, ...keys) === true;

const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
export function when(v: unknown): string {
  if (typeof v !== 'string' || !v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : fmt.format(d);
}

/** Keys already shown by a screen, so the "More fields" fallback only lists the rest. */
export const extras = (r: Row, shown: string[]): [string, unknown][] => Object.entries(r).filter(([k, v]) => !shown.includes(k) && v != null && v !== '');
