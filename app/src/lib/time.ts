// Times are stored in UTC and always shown in the plan's zone, America/Chicago (rule 4).
export const PLAN_TIME_ZONE = 'America/Chicago';

// Date and time come from separate formatters. Hermes on iOS formats a date with a time as "Fri, Dec 4 at 10:00 AM" and
// reports the time as literal parts, so reading `hour` from one formatter that has both gives undefined.
const day = new Intl.DateTimeFormat('en-US', { timeZone: PLAN_TIME_ZONE, weekday: 'short', month: 'short', day: 'numeric' });
const clock = new Intl.DateTimeFormat('en-US', { timeZone: PLAN_TIME_ZONE, hour: 'numeric', minute: '2-digit' });

/** "Fri, Nov 14 · 8:00 PM" in Austin time. */
export function formatWhen(iso: string): string {
  return `${formatDay(iso)} · ${formatClock(iso)}`;
}

/** "Sat, Nov 14" in Austin time, for lists of past plans. */
export function formatDay(iso: string): string {
  const parts = Object.fromEntries(day.formatToParts(new Date(iso)).map(p => [p.type, p.value]));
  return `${parts.weekday}, ${parts.month} ${parts.day}`;
}

/** "closes in 5 h", "closes in 20 min" or "closing now", for a pick deadline. */
export function closesIn(iso: string, now = Date.now()): string {
  const minutes = Math.round((new Date(iso).getTime() - now) / 60_000);
  if (minutes <= 0) return 'closing now';
  if (minutes < 60) return `closes in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `closes in ${hours} h` : `closes ${formatWhen(iso)}`;
}

const wallClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: PLAN_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** The Austin wall-clock time of an instant, as "YYYY-MM-DDTHH:MM" (the format `send_plan` and `edit_plan` take). */
export function toChicagoLocal(date: Date): string {
  const p = Object.fromEntries(wallClock.formatToParts(date).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** The instant an Austin wall-clock time names, or null when that time doesn't exist (2:30 AM on the
 * spring-forward Sunday). In the repeated fall-back hour the earlier instant wins. */
export function fromChicagoLocal(local: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) return null;
  const naive = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  // Central time is UTC-6 (CST) or UTC-5 (CDT).
  const matches = [5, 6].map(h => new Date(naive + h * 3_600_000)).filter(d => toChicagoLocal(d) === local);
  return matches.length ? matches.reduce((a, b) => (a < b ? a : b)) : null;
}

const zoneName = new Intl.DateTimeFormat('en-US', { timeZone: PLAN_TIME_ZONE, timeZoneName: 'short' });
/** "CST" or "CDT", for the date in question. */
export function zoneAbbr(date: Date): string {
  return zoneName.formatToParts(date).find(p => p.type === 'timeZoneName')?.value ?? 'CT';
}
/** "Austin time (CST)" or "Austin time (CDT)", named on Review and Plan (rule 4). */
export function zoneLabel(date: Date): string {
  return `Austin time (${zoneAbbr(date)})`;
}

/** "10:00 AM", in Austin time. */
export function formatClock(iso: string): string {
  return clock.format(new Date(iso));
}

/** An instant as the formatters accept it: an ISO string from the database, a Date or epoch milliseconds. */
export type Instant = string | Date | number;

/** The wall-clock fields of an instant in an IANA zone. `weekday` is 0 (Sunday) to 6, `hour` is 0 to 23. */
export type ZonedParts = { year: number; month: number; day: number; weekday: number; hour: number; minute: number };

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const partFormatters = new Map<string, Intl.DateTimeFormat>();

export function toDate(instant: Instant): Date {
  return instant instanceof Date ? instant : new Date(instant);
}

/** Reads the wall clock in `timeZone` (default America/Chicago) without depending on the device's zone. */
export function zonedParts(instant: Instant, timeZone: string = PLAN_TIME_ZONE): ZonedParts {
  let formatter = partFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone, year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
    });
    partFormatters.set(timeZone, formatter);
  }
  const p = Object.fromEntries(formatter.formatToParts(toDate(instant)).map(x => [x.type, x.value]));
  return { year: +p.year, month: +p.month, day: +p.day, weekday: WEEKDAYS.indexOf(p.weekday), hour: +p.hour % 24, minute: +p.minute };
}

/** Whole calendar days from `from` to `to` as seen in `timeZone` (1 = `to` is the next day there). */
export function calendarDaysBetween(from: Instant, to: Instant, timeZone: string = PLAN_TIME_ZONE): number {
  const a = zonedParts(from, timeZone);
  const b = zonedParts(to, timeZone);
  return Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86_400_000);
}
