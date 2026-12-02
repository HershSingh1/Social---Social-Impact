// String formats from the Figma text guide (Text formats & spacing, 4212:5070). Screens format raw values here at
// render time and never type a date, price or count by hand. Every date function renders the stored UTC instant in
// `timeZone` (default America/Chicago) and takes `now` so tests and the current-year rule are deterministic.
// Unknown values return null, never "0" or "$0", so the caller can drop the fact or show its placeholder.
import { calendarDaysBetween, PLAN_TIME_ZONE, toDate, zonedParts, type Instant, type ZonedParts } from './time';

export type { Instant } from './time';
export type ZoneOptions = { timeZone?: string; now?: Instant };
export type TimeStyle = 'compact' | 'full';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Separator between facts on a meta line. */
export const META_SEPARATOR = ' · ';
const EN_DASH = '–';

function zoneOf(options?: ZoneOptions) {
  return options?.timeZone ?? PLAN_TIME_ZONE;
}

function nowOf(options?: ZoneOptions) {
  return options?.now ?? Date.now();
}

function clock(p: ZonedParts, style: TimeStyle, withPeriod = true) {
  const hour = p.hour % 12 || 12;
  const minutes = style === 'full' || p.minute ? `:${String(p.minute).padStart(2, '0')}` : '';
  return `${hour}${minutes}${withPeriod ? ` ${p.hour < 12 ? 'AM' : 'PM'}` : ''}`;
}

/** "Sat, Nov 15", or "Sat, Jan 3, 2027" when the date is not in the current year (in `timeZone`). */
export function formatDate(instant: Instant, options?: ZoneOptions): string {
  const p = zonedParts(instant, zoneOf(options));
  const thisYear = zonedParts(nowOf(options), zoneOf(options)).year;
  const base = `${WEEKDAYS[p.weekday]}, ${MONTHS[p.month - 1]} ${p.day}`;
  return p.year === thisYear ? base : `${base}, ${p.year}`;
}

/** Compact "6 PM" / "8:30 PM" for lists, cards and meta lines; full "6:00 PM" for detail screens and pickers. */
export function formatTime(instant: Instant, options?: ZoneOptions & { style?: TimeStyle }): string {
  return clock(zonedParts(instant, zoneOf(options)), options?.style ?? 'compact');
}

/** "6:00–11:00 PM" (AM/PM once when both ends share it), "11 AM–2 PM" across noon. Ends on different days use
 * the spaced date-range dash: "Sat, Nov 15, 10 PM – Sun, Nov 16, 1 AM". */
export function formatTimeRange(start: Instant, end: Instant, options?: ZoneOptions & { style?: TimeStyle }): string {
  const zone = zoneOf(options);
  const style = options?.style ?? 'compact';
  const a = zonedParts(start, zone);
  const b = zonedParts(end, zone);
  if (calendarDaysBetween(start, end, zone) !== 0) {
    return `${formatDate(start, options)}, ${clock(a, style)} ${EN_DASH} ${formatDate(end, options)}, ${clock(b, style)}`;
  }
  const samePeriod = (a.hour < 12) === (b.hour < 12);
  return `${clock(a, style, !samePeriod)}${EN_DASH}${clock(b, style)}`;
}

/** "Sat, Nov 15 – Sun, Nov 16"; a single date when both ends fall on the same day. */
export function formatDateRange(start: Instant, end: Instant, options?: ZoneOptions): string {
  const first = formatDate(start, options);
  const last = formatDate(end, options);
  return first === last ? first : `${first} ${EN_DASH} ${last}`;
}

/** The card date line, "Sat, Nov 15 · 6 PM", in normal case. Render it with the overline style, which uppercases it
 * ("SAT, NOV 15 · 6 PM"), so screen readers get normal words. */
export function formatCardDateLine(instant: Instant, options?: ZoneOptions): string {
  return `${formatDate(instant, options)}${META_SEPARATOR}${formatTime(instant, options)}`;
}

/** "Just now", "2m ago", "5h ago", "Yesterday", then the date ("Nov 1", with the year outside the current one). */
export function formatRelative(instant: Instant, options?: ZoneOptions): string {
  const now = nowOf(options);
  const minutes = Math.floor((toDate(now).getTime() - toDate(instant).getTime()) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h ago`;
  if (calendarDaysBetween(instant, now, zoneOf(options)) === 1) return 'Yesterday';
  const p = zonedParts(instant, zoneOf(options));
  const base = `${MONTHS[p.month - 1]} ${p.day}`;
  return p.year === zonedParts(now, zoneOf(options)).year ? base : `${base}, ${p.year}`;
}

/** A deadline: "Closes in 5h 12m" under 24 hours, else the day and full time ("Closes tomorrow at noon",
 * "Closes Sat, Nov 15 at 9:00 PM"). A passed deadline is "Closed". `verb` replaces "Closes"/"Closed" pairs. */
export function formatDeadline(instant: Instant, options?: ZoneOptions & { verb?: { future: string; past: string } }): string {
  const verb = options?.verb ?? { future: 'Closes', past: 'Closed' };
  const now = nowOf(options);
  const minutes = Math.ceil((toDate(instant).getTime() - toDate(now).getTime()) / 60_000);
  if (minutes <= 0) return verb.past;
  if (minutes < 24 * 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${verb.future} in ${h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`}`;
  }
  const p = zonedParts(instant, zoneOf(options));
  const time = p.hour === 12 && p.minute === 0 ? 'noon' : clock(p, 'full');
  const day = calendarDaysBetween(now, instant, zoneOf(options)) === 1 ? 'tomorrow' : formatDate(instant, options);
  return `${verb.future} ${day} at ${time}`;
}

/** "45 min" under an hour, otherwise hours to one decimal: "1 hr", "2.5 hrs". Null for unknown. */
export function formatDuration(minutes: number | null | undefined): string | null {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) return null;
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const hours = Math.round(minutes / 6) / 10;
  return `${trimZero(hours.toFixed(1))} ${hours === 1 ? 'hr' : 'hrs'}`;
}

function trimZero(value: string) {
  return value.replace(/\.0$/, '');
}

function amount(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

/** A price in USD. `max` makes a range; `from` makes a starting price. Null `min` means unknown. */
export type Price = { min: number | null | undefined; max?: number | null; from?: boolean };
/** "each" on group plans, "per person" on detail screens. Free never takes a unit. */
export type PriceUnit = 'each' | 'per person';

/** "Free", "$18", "$12.50", "$5–10", "Free–$10", "$35+", plus an optional unit. Null when the price is unknown. */
export function formatMoney(price: Price, options?: { unit?: PriceUnit }): string | null {
  const { min, max, from } = price;
  if (min == null || !Number.isFinite(min) || min < 0) return null;
  let text: string;
  if (from) text = `$${amount(min)}+`;
  else if (max != null && Number.isFinite(max) && max > min) text = min === 0 ? `Free${EN_DASH}$${amount(max)}` : `$${amount(min)}${EN_DASH}${amount(max)}`;
  else if (min === 0) return 'Free';
  else text = `$${amount(min)}`;
  return options?.unit ? `${text} ${options.unit}` : text;
}

/** Place price level 1–4 as "$" to "$$$$". Null when the venue has no level. */
export function formatPriceLevel(level: number | null | undefined): string | null {
  if (level == null || !Number.isInteger(level) || level < 1 || level > 4) return null;
  return '$'.repeat(level);
}

/** Miles: one decimal under 10 ("0.9 mi", "3.2 mi"), whole from 10 ("12 mi"). Null when unknown. */
export function formatDistance(miles: number | null | undefined): string | null {
  if (miles == null || !Number.isFinite(miles) || miles < 0) return null;
  const tenths = Math.round(miles * 10) / 10;
  return tenths < 10 ? `${tenths.toFixed(1)} mi` : `${Math.round(miles)} mi`;
}

/** 950, 2.1k, 12k, 1.2M. */
export function formatCompactCount(count: number): string {
  if (count < 1000) return String(count);
  if (count < 1_000_000) {
    const k = Math.round(count / 100) / 10;
    return k < 1000 ? `${trimZero(k >= 10 ? k.toFixed(0) : k.toFixed(1))}k` : '1M';
  }
  return `${trimZero((Math.round(count / 100_000) / 10).toFixed(1))}M`;
}

/** "4.5★ (2.1k)". Null when there is no rating or no reviews, so it never shows as 0★. */
export function formatRating(rating: number | null | undefined, reviewCount: number | null | undefined): string | null {
  if (rating == null || !Number.isFinite(rating) || !reviewCount || reviewCount < 1) return null;
  return `${rating.toFixed(1)}★ (${formatCompactCount(reviewCount)})`;
}

/** "1 vote", "4 votes", "6 members". Pass `plural` when adding "s" is wrong. */
export function formatCount(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** "4 of 6 voted", "3 of 9 done". */
export function formatProgress(done: number, total: number, pastTense: string): string {
  return `${done} of ${total} ${pastTense}`;
}

/** Cards: "Maya +23 interested". Detail: "Maya and 23 others interested". */
export function formatInterested(firstName: string | null | undefined, others: number, style: 'compact' | 'full' = 'compact'): string {
  const name = firstName?.trim();
  if (!name) return `${others} interested`;
  if (others <= 0) return `${name} interested`;
  return style === 'compact' ? `${name} +${others} interested` : `${name} and ${formatCount(others, 'other')} interested`;
}

/** Joins the known facts with " · ", skipping null, empty and false. With `maxLength`, drops facts from the end
 * (the last fact first) until the line fits, always keeping the first. */
export function joinMeta(facts: (string | null | undefined | false)[], options?: { maxLength?: number }): string {
  const known = facts.filter((fact): fact is string => typeof fact === 'string' && fact.trim().length > 0);
  const max = options?.maxLength;
  while (max != null && known.length > 1 && known.join(META_SEPARATOR).length > max) known.pop();
  return known.join(META_SEPARATOR);
}
