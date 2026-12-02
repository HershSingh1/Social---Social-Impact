import type { Row } from '../api';
import type { TabId } from '../components/phone';
import { pick, s } from './json';

// Registry and pure helpers for the Screens studio. Wording follows the mobile app (app/src/lib/time.ts and the
// Figma frames cited per screen) so the drawn phone reads like the real one.

export type ScreenId = 'home' | 'discover' | 'activity' | 'profile' | 'bucket' | 'album' | 'plan' | 'group';
/** What a screen is drawn from: a user ("view as"), or a listing / plan / group picked on the screen itself. */
export type Subject = 'user' | 'listing' | 'plan' | 'group';

export type ScreenDef = {
  id: ScreenId; label: string; needs: Subject; tab: TabId | null; figma: string;
  /** True while the screen waits on the admin_screen_* backend. */
  pending: boolean;
};

export const SCREENS: ScreenDef[] = [
  { id: 'home', label: 'Home', needs: 'user', tab: 'home', figma: '2.1 Home (4208:4869)', pending: false },
  { id: 'discover', label: 'Discover', needs: 'listing', tab: 'discover', figma: '4.1 Discover (4208:5127), 4.4 Event detail (4169:333)', pending: false },
  { id: 'activity', label: 'Activity', needs: 'user', tab: 'activity', figma: '6.1 Activity (4223:6160)', pending: false },
  { id: 'profile', label: 'Profile', needs: 'user', tab: 'profile', figma: '6.3 My Profile (4223:6224)', pending: false },
  { id: 'bucket', label: 'Bucket list', needs: 'user', tab: 'profile', figma: '6.4 Bucket List (4223:6286)', pending: false },
  { id: 'album', label: 'Album', needs: 'plan', tab: 'home', figma: '6.2 Album (4208:5370)', pending: false },
  { id: 'plan', label: 'Plan detail', needs: 'plan', tab: null, figma: 'Plan, who’s going (4193:3675)', pending: false },
  { id: 'group', label: 'Group hub', needs: 'group', tab: 'home', figma: '2.4 Group Hub (4223:5309)', pending: false },
];

export const screenById = (id: string | undefined): ScreenDef | undefined => SCREENS.find(x => x.id === id);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string | null | undefined): v is string => !!v && UUID.test(v);

/** The ids the studio keeps in the URL: ?as= (view as), plus the plan / group / listing a screen is showing. */
export type StudioParams = { as: string; plan: string; group: string; listing: string };

export function readParams(sp: URLSearchParams): StudioParams {
  const get = (k: string) => { const v = sp.get(k); return isUuid(v) ? v : ''; };
  return { as: get('as'), plan: get('plan'), group: get('group'), listing: get('listing') };
}

/** `current` with the given keys replaced; an empty value removes the key. Other query keys are kept. */
export function withParams(current: URLSearchParams, change: Partial<StudioParams>): URLSearchParams {
  const next = new URLSearchParams(current);
  for (const [k, v] of Object.entries(change)) { if (v) next.set(k, v); else next.delete(k); }
  return next;
}

export function screenHref(id: ScreenId, sp: URLSearchParams): string {
  const q = sp.toString();
  return `/screens/${id}${q ? `?${q}` : ''}`;
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = words[0]![0]!;
  const last = words.length > 1 ? words[words.length - 1]![0]! : '';
  return (first + last).toUpperCase();
}

/** Backend responses are loose jsonb: nothing, [], {} and a lone null all mean "nothing to draw". */
export function isEmptyScreen(v: unknown): boolean {
  if (v == null) return true;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === 'object') return Object.keys(v).length === 0;
  return false;
}

// ---- Plan detail (Figma "Plan -> who's going", 4193:3675) -------------------------------------------

const clock = (d: Date, tz: string, withMeridiem: boolean) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).formatToParts(d).map(p => [p.type, p.value]));
  return `${parts.hour}:${parts.minute}${withMeridiem ? ` ${parts.dayPeriod}` : ''}`;
};

function safeZone(tz: string): string {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } catch { return 'America/Chicago'; }
}

/** "Sat, Nov 15 · 3:00–5:00 PM", or both ends spelled out when the AM/PM differs or it runs past midnight. */
export function planWhen(startIso: string, endIso: string, timeZone = 'America/Chicago'): string {
  const start = new Date(startIso);
  if (!startIso || Number.isNaN(start.getTime())) return 'Time not set';
  const tz = safeZone(timeZone);
  const day = (d: Date) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' }).formatToParts(d).map(x => [x.type, x.value]));
    return `${p.weekday}, ${p.month} ${p.day}`;
  };
  const meridiem = (d: Date) => new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hour12: true }).formatToParts(d).find(p => p.type === 'dayPeriod')?.value ?? '';
  const end = new Date(endIso);
  if (!endIso || Number.isNaN(end.getTime())) return `${day(start)} · ${clock(start, tz, true)}`;
  if (day(start) !== day(end)) return `${day(start)} · ${clock(start, tz, true)} – ${day(end)} · ${clock(end, tz, true)}`;
  if (meridiem(start) === meridiem(end)) return `${day(start)} · ${clock(start, tz, false)}–${clock(end, tz, true)}`;
  return `${day(start)} · ${clock(start, tz, true)}–${clock(end, tz, true)}`;
}

/** "Fri, Nov 14 · 8 PM": the short form the group hub cards use (minutes only when not on the hour). */
export function shortWhen(iso: string, timeZone = 'America/Chicago'): string {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return 'Time not set';
  const tz = safeZone(timeZone);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).formatToParts(d).map(x => [x.type, x.value]));
  const time = p.minute === '00' ? `${p.hour} ${p.dayPeriod}` : `${p.hour}:${p.minute} ${p.dayPeriod}`;
  return `${p.weekday}, ${p.month} ${p.day} · ${time}`;
}

export type PlanTag = { label: string; tone: 'primary' | 'danger' | 'outline' };
/** The tag above a plan's title. A sent plan is confirmed; a cancelled one says so. */
export function planTag(state: string): PlanTag {
  if (state === 'cancelled') return { label: 'Cancelled', tone: 'danger' };
  if (state === 'sent') return { label: 'Confirmed', tone: 'primary' };
  return { label: 'Draft', tone: 'outline' };
}

/** "$18 each" from a revision's price_snapshot ({kind, min, max}); null when there is no usable price to show. */
export function ticketPrice(snapshot: unknown): string | null {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const snap = snapshot as Row;
  if (s(snap, 'kind') === 'free') return 'Free';
  const min = pick(snap, 'min');
  if (typeof min !== 'number') return null;
  const fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const max = pick(snap, 'max');
  const range = typeof max === 'number' && max !== min ? `${fmt.format(min)}–${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(max)}` : fmt.format(min);
  return `${s(snap, 'kind') === 'estimated' ? 'About ' : ''}${range} each`;
}

export type Person = { id: string; name: string; initials: string; you: boolean };
export type RsvpSection = { key: string; label: string; people: Person[] };

const RSVP_ORDER: [status: string, label: string][] = [
  ['going', 'Going'], ['maybe', 'Maybe'], ['awaiting', 'No reply'], ['cant_go', "Can't go"], ['needs_reconfirm', 'Needs to reconfirm'],
];

/** The "Who's going" sheet: one section per answer, in the app's order, skipping empty ones and people who left the group. */
export function rsvpSections(rsvps: Row[], viewerId: string): RsvpSection[] {
  const live = rsvps.filter(r => !s(r, 'removed_at'));
  return RSVP_ORDER.flatMap(([status, label]) => {
    const people = live.filter(r => s(r, 'status') === status).map(r => {
      const id = s(r, 'user_id'); const name = s(r, 'display_name') || 'Unknown';
      return { id, name, initials: initials(name), you: !!viewerId && id === viewerId };
    });
    return people.length ? [{ key: status, label, people }] : [];
  });
}

/** "4 going · 1 maybe · 1 no reply", leaving out zero counts. */
export function rsvpSummary(rsvps: Row[]): string {
  const sections = rsvpSections(rsvps, '');
  if (sections.length === 0) return 'No one has replied yet';
  const word: Record<string, string> = { going: 'going', maybe: 'maybe', awaiting: 'no reply', cant_go: "can't go", needs_reconfirm: 'to reconfirm' };
  return sections.map(x => `${x.people.length} ${word[x.key]}`).join(' · ');
}

/** Which "Are you going?" segment is lit for the viewer; null when they are not on the plan or have not answered. */
export function viewerChoice(rsvps: Row[], viewerId: string): 'Yes' | 'Maybe' | 'No' | null {
  if (!viewerId) return null;
  const mine = rsvps.find(r => s(r, 'user_id') === viewerId && !s(r, 'removed_at'));
  const status = mine ? s(mine, 'status') : '';
  return status === 'going' ? 'Yes' : status === 'maybe' ? 'Maybe' : status === 'cant_go' ? 'No' : null;
}

/** Stars row summary, "4.0★ (2)", from the visible reviews of one listing. */
export function reviewSummary(stars: number[]): string | null {
  if (stars.length === 0) return null;
  const avg = stars.reduce((a, b) => a + b, 0) / stars.length;
  return `${avg.toFixed(1)}★ (${stars.length})`;
}

// ---- Group hub (Figma 2.4 Group Hub, 4223:5309) -----------------------------------------------------

export function memberLabel(members: Row[]): string {
  const count = members.filter(m => !s(m, 'removed_at')).length;
  return `${count} ${count === 1 ? 'member' : 'members'}`;
}

export type HubPlan = { id: string; title: string; caption: string; state: string };
export type HubSections = { upcoming: HubPlan[]; cancelled: HubPlan[]; past: HubPlan[]; drafts: number };

/** Sorts a group's recent plans into the hub's lists. Drafts are organizer-only, so they are counted, not drawn. */
export function hubSections(plans: Row[], now = Date.now()): HubSections {
  const out: HubSections = { upcoming: [], cancelled: [], past: [], drafts: 0 };
  for (const p of plans) {
    const state = s(p, 'state');
    if (state === 'draft') { out.drafts += 1; continue; }
    const start = s(p, 'start_at'); const end = s(p, 'end_at') || start;
    const organizer = s(p, 'organizer_name');
    const plan: HubPlan = { id: s(p, 'id'), title: s(p, 'experience_name') || 'Untitled plan', caption: [shortWhen(start), organizer && `by ${organizer}`].filter(Boolean).join(' · '), state };
    if (state === 'cancelled') out.cancelled.push(plan);
    else if (end && new Date(end).getTime() < now) out.past.push(plan);
    else out.upcoming.push(plan);
  }
  return out;
}
