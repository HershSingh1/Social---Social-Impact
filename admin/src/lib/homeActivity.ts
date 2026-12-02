import { ApiError, type Row } from '../api';
import { isUuid } from './screens';
import { s } from './json';
import type {
  ActivityItem, HomeGroup, HomeGroupState, HomeNeedsInput,
} from './homeActivityTypes';

// Pure helpers for the Home and Activity screens. Wording follows the mobile app so the drawn phone reads like the
// real one: app/src/features/home/home.ts (Home) and app/src/features/activity/model.ts (Activity).
// Times in the app are shown in Austin time (rule 4), so Home does the same.

export const AUSTIN = 'America/Chicago';

const zone = (tz: string | null | undefined): string => {
  if (!tz) return AUSTIN;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } catch { return AUSTIN; }
};

const parts = (iso: string, opts: Intl.DateTimeFormatOptions, tz = AUSTIN): Record<string, string> =>
  Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone(tz), ...opts }).formatToParts(new Date(iso)).map(p => [p.type, p.value]));

const valid = (iso: string | null | undefined): iso is string => !!iso && !Number.isNaN(new Date(iso).getTime());

/** "Fri, Nov 14 · 8:00 PM", the app's formatWhen. */
export function formatWhen(iso: string | null | undefined, tz?: string | null): string {
  if (!valid(iso)) return 'Time not set';
  const p = parts(iso, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }, tz ?? AUSTIN);
  return `${p.weekday}, ${p.month} ${p.day} · ${p.hour}:${p.minute} ${p.dayPeriod}`;
}

/** "closes in 5 h", "closes in 20 min", "closing now", or the date for a deadline two days or more away. */
export function closesIn(iso: string, now: number): string {
  const minutes = Math.round((new Date(iso).getTime() - now) / 60_000);
  if (Number.isNaN(minutes)) return 'closing time not set';
  if (minutes <= 0) return 'closing now';
  if (minutes < 60) return `closes in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `closes in ${hours} h` : `closes ${formatWhen(iso)}`;
}

// ---- Home ------------------------------------------------------------------------------------------

/** "Thursday, Nov 13", in Austin time. */
export function todayLine(iso: string): string {
  if (!valid(iso)) return '';
  const p = parts(iso, { weekday: 'long', month: 'short', day: 'numeric' });
  return `${p.weekday}, ${p.month} ${p.day}`;
}

/** "Hi, Hersh". Without a name it stays friendly rather than blank. */
export const greeting = (name: string | null | undefined): string => (name?.trim() ? `Hi, ${name.trim()}` : 'Hi there');

/** "Fri, Nov 14 · 8 PM": Figma's Up next line, minutes shown only when not on the hour. */
export function shortWhen(iso: string | null | undefined, tz?: string | null): string {
  if (!valid(iso)) return 'Time not set';
  const p = parts(iso, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }, tz ?? AUSTIN);
  return `${p.weekday}, ${p.month} ${p.day} · ${p.minute === '00' ? `${p.hour} ${p.dayPeriod}` : `${p.hour}:${p.minute} ${p.dayPeriod}`}`;
}

export const goingLabel = (count: number): string => `${count} going`;

export function needsTitle(item: HomeNeedsInput): string {
  return item.kind === 'vote' ? `Vote on ${item.title}` : `RSVP to ${item.title}`;
}

/** "Roommates · closes in 5 h" for a vote, "Friday Crew · Fri, Nov 14 · 8:00 PM" for a plan waiting on an answer. */
export function needsDetail(item: HomeNeedsInput, now: number): string {
  const group = item.group_name || 'No group';
  return item.kind === 'vote' ? `${group} · ${closesIn(item.deadline, now)}` : `${group} · ${formatWhen(item.start_at)}`;
}

/** The line under a group name: "Vote open · closes in 5 h", "Plan confirmed · Fri 8 PM" or "Nothing planned yet". */
export function groupStateLine(group: Pick<HomeGroup, 'state' | 'open_pick' | 'next_plan'>, now: number): string {
  if (group.state === 'vote_open' && group.open_pick) return `Vote open · ${closesIn(group.open_pick.deadline, now)}`;
  if (group.state === 'plan_confirmed' && group.next_plan && valid(group.next_plan.start_at)) {
    const p = parts(group.next_plan.start_at, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
    return `Plan confirmed · ${p.weekday} ${p.minute === '00' ? p.hour : `${p.hour}:${p.minute}`} ${p.dayPeriod}`;
  }
  return 'Nothing planned yet';
}

/** The admin panel's chip for a group row: a word first, a tone second. */
export function groupChip(state: HomeGroupState): { label: string; tone: 'good' | 'warn' | 'neutral' } {
  if (state === 'vote_open') return { label: 'Vote open', tone: 'warn' };
  if (state === 'plan_confirmed') return { label: 'Plan confirmed', tone: 'good' };
  return { label: 'Nothing planned', tone: 'neutral' };
}

/** The Home screen has nothing to draw only when the user has no groups, no plan coming up and nothing waiting. */
export function homeIsEmpty(d: { up_next: unknown; groups: unknown[]; needs_input: unknown[] }): boolean {
  return !d.up_next && d.groups.length === 0 && d.needs_input.length === 0;
}

export function viewerStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case 'going': return 'Going';
    case 'maybe': return 'Maybe';
    case 'cant_go': return "Can't go";
    case 'awaiting': return 'No reply yet';
    case 'needs_reconfirm': return 'Needs to reconfirm';
    default: return 'Not on the plan';
  }
}

// ---- Activity --------------------------------------------------------------------------------------

export type ActivityIcon = 'list-checks' | 'calendar' | 'clock' | 'mail' | 'award' | 'edit' | 'x-circle' | 'repeat' | 'bell' | 'lock';

export type ActivityRow = {
  id: string; kind: string; title: string; detail: string; icon: ActivityIcon;
  /** A person's initials stand in for the icon on an invitation. */
  person: string | null; unread: boolean; available: boolean;
  action: { label: string; tone: 'primary' | 'secondary' } | null; age: string;
};

/** "just now", "5m ago", "3h ago", "2d ago", then the date. `now` is when the feed was loaded. */
export function ago(iso: string, now: number): string {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return '';
  const minutes = Math.floor((now - time) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h ago`;
  if (minutes < 60 * 24 * 7) return `${Math.floor(minutes / (60 * 24))}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: AUSTIN });
}

/** "Sat 3:00 PM". The app uses the viewer's own zone; the admin has none, so it uses the plan's (Austin if unset). */
export function localWhen(iso: string, tz?: string | null): string {
  const p = parts(iso, { weekday: 'short', hour: 'numeric', minute: '2-digit' }, tz ?? AUSTIN);
  return `${p.weekday} ${p.hour}:${p.minute} ${p.dayPeriod}`;
}

function votingCloses(iso: string, now: number, tz?: string | null): string {
  const minutes = Math.round((new Date(iso).getTime() - now) / 60_000);
  if (minutes <= 0) return 'Voting is closing now';
  if (minutes < 60) return `Voting closes in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `Voting closes in ${hours} h` : `Voting closes ${localWhen(iso, tz)}`;
}

const join = (...bits: (string | null | undefined | false)[]) => bits.filter(Boolean).join(' · ');

function replyLabel(status: string | null | undefined): string | null {
  switch (status) {
    case 'going': return 'you’re going';
    case 'maybe': return 'you said maybe';
    case 'cant_go': return 'you can’t go';
    default: return null;
  }
}

/** What one feed row says. An item the user can no longer open reads "No longer available", as on their phone. */
export function activityRow(item: ActivityItem, now: number): ActivityRow {
  const base = { id: item.id, kind: item.kind, unread: item.read_at === null, age: ago(item.created_at, now), person: null, action: null };
  if (!item.available) {
    return { ...base, title: 'No longer available', detail: 'You can’t open this any more.', icon: 'lock', available: false };
  }
  const who = item.actor_name?.trim() || 'Someone';
  const subject = item.subject?.trim() || 'your plan';
  const group = item.group_name?.trim() || null;
  const tz = item.time_zone ?? null;
  const when = item.at_time ? localWhen(item.at_time, tz) : null;
  const open = item.target_state === 'open';
  const row = { ...base, available: true };

  switch (item.kind) {
    case 'plan_sent': {
      const waiting = item.my_status === 'awaiting' && item.target_state === 'sent';
      return { ...row, title: `${who} invited you: ${subject}`, detail: join(group, when, !waiting && replyLabel(item.my_status)),
        icon: 'mail', person: who, action: waiting ? { label: 'Reply', tone: 'primary' } : null };
    }
    case 'pick_opened':
    case 'pick_closing': {
      const notVoted = item.my_status === 'not_voted' && open;
      const title = item.kind === 'pick_closing'
        ? (open && item.at_time ? votingCloses(item.at_time, now, tz) : 'Voting has closed')
        : `${who} opened a vote`;
      return { ...row, title, detail: join(subject, group, item.my_status === 'voted' ? 'you voted' : notVoted && 'you haven’t voted'),
        icon: item.kind === 'pick_closing' ? 'clock' : 'list-checks', action: notVoted ? { label: 'Vote', tone: 'secondary' } : null };
    }
    case 'pick_result':
      return { ...row, title: 'The vote result is in', detail: join(subject, group), icon: 'award' };
    case 'material_change': {
      const confirm = item.my_status === 'needs_reconfirm' && item.target_state === 'sent';
      return { ...row, title: `Plan changed: ${subject}`, detail: join(group, when, confirm && 'confirm you can still make it'),
        icon: 'edit', action: confirm ? { label: 'Reply', tone: 'primary' } : null };
    }
    case 'cancellation':
      return { ...row, title: `Plan cancelled: ${subject}`, detail: join(group, when), icon: 'x-circle' };
    case 'organizer_nudge': {
      const waiting = item.my_status === 'awaiting' && item.target_state === 'sent';
      return { ...row, title: `${who} is waiting for your reply`, detail: join(subject, group, when),
        icon: 'clock', action: waiting ? { label: 'Reply', tone: 'primary' } : null };
    }
    case 'plan_again':
      return { ...row, title: 'Time to plan this again', detail: join(subject, group), icon: 'repeat' };
    case 'group_invite':
      // Figma 6.1 / Activity → Invites draw "Maya invited you to Roommates" with a Join button; the app has not built it yet.
      return { ...row, title: group ? `${who} invited you to ${group}` : `${who} invited you to a group`, detail: '',
        icon: 'mail', person: who, action: { label: 'Join', tone: 'primary' } };
    default:
      return { ...row, title: group ? `New in ${group}` : 'New activity', detail: join(subject), icon: 'bell' };
  }
}

/** Unread rows first under "New", the rest under "Earlier", each in server order (newest first). */
export function activitySections(rows: ActivityRow[]): { title: 'New' | 'Earlier'; rows: ActivityRow[] }[] {
  const fresh = rows.filter(r => r.unread);
  const earlier = rows.filter(r => !r.unread);
  return [
    ...(fresh.length ? [{ title: 'New' as const, rows: fresh }] : []),
    ...(earlier.length ? [{ title: 'Earlier' as const, rows: earlier }] : []),
  ];
}

export const EMPTY_COPY = {
  all: { title: 'No activity yet', description: 'Invites, votes and reminders from your groups show up here.' },
  invites: { title: 'No invites', description: 'When someone invites you to a plan, it shows up here.' },
  reminders: { title: 'No reminders', description: 'Voting deadlines and replies people are waiting on show up here.' },
} as const;

export const KIND_LABEL: Record<string, string> = {
  plan_sent: 'Plan invite', material_change: 'Plan changed', cancellation: 'Plan cancelled', organizer_nudge: 'Waiting on a reply',
  plan_again: 'Plan this again', pick_opened: 'Vote opened', pick_closing: 'Voting closing', pick_result: 'Vote result', group_invite: 'Group invitation',
};

/** "Plan invite", or the raw kind for one this admin doesn't know. */
export const kindLabel = (kind: string): string => KIND_LABEL[kind] ?? kind;

// ---- Add activity item -----------------------------------------------------------------------------

export type TargetKind = 'plan' | 'pick' | 'group';

export type AddKind = { kind: string; label: string; target: TargetKind; segment: 'Invites' | 'Reminders' | 'All only' };

/** The kinds admin_add_activity_item takes and the target each needs (private.admin_activity_target). */
export const ADD_KINDS: AddKind[] = [
  { kind: 'plan_sent', label: 'Plan invite', target: 'plan', segment: 'Invites' },
  { kind: 'group_invite', label: 'Group invitation', target: 'group', segment: 'Invites' },
  { kind: 'organizer_nudge', label: 'Waiting on a reply', target: 'plan', segment: 'Reminders' },
  { kind: 'plan_again', label: 'Plan this again', target: 'plan', segment: 'Reminders' },
  { kind: 'pick_closing', label: 'Voting closing', target: 'pick', segment: 'Reminders' },
  { kind: 'material_change', label: 'Plan changed', target: 'plan', segment: 'All only' },
  { kind: 'cancellation', label: 'Plan cancelled', target: 'plan', segment: 'All only' },
  { kind: 'pick_opened', label: 'Vote opened', target: 'pick', segment: 'All only' },
  { kind: 'pick_result', label: 'Vote result', target: 'pick', segment: 'All only' },
];

export const TARGET_WORD: Record<TargetKind, string> = { plan: 'a plan', pick: 'a vote', group: 'a group' };

export const addKind = (kind: string): AddKind | undefined => ADD_KINDS.find(k => k.kind === kind);

export type AddForm = { kind: string; planId: string; pickId: string; groupId: string; actorId: string };
export const EMPTY_ADD: AddForm = { kind: '', planId: '', pickId: '', groupId: '', actorId: '' };
export type AddField = 'kind' | 'target' | 'actor' | 'user';
export type AddErrors = Partial<Record<AddField, string>>;

/** "Choose what kind of item to add." and friends, before anything is sent. Empty means the form can be saved. */
export function validateAddItem(form: AddForm, recipientId: string): AddErrors {
  const errors: AddErrors = {};
  if (!isUuid(recipientId)) errors.user = 'Choose a user under “View as” first.';
  const kind = addKind(form.kind);
  if (!kind) { errors.kind = 'Choose a kind of item.'; return errors; }
  const target = kind.target === 'plan' ? form.planId : kind.target === 'pick' ? form.pickId : form.groupId;
  if (!isUuid(target)) errors.target = `${kind.label} needs ${TARGET_WORD[kind.target]}. Choose one.`;
  if (form.actorId && !isUuid(form.actorId)) errors.actor = 'Choose the person again.';
  return errors;
}

export type AddArgs = { client_key: string; recipient_id: string; kind: string; plan_id: string | null; group_id: string | null; pick_id: string | null; actor_id: string | null };

/** What the RPC gets: only the target the kind needs, so a plan picked before a kind change is not sent. */
export function addItemArgs(clientKey: string, recipientId: string, form: AddForm): AddArgs {
  const kind = addKind(form.kind);
  return {
    client_key: clientKey, recipient_id: recipientId, kind: form.kind,
    plan_id: kind?.target === 'plan' ? form.planId : null,
    pick_id: kind?.target === 'pick' ? form.pickId : null,
    group_id: kind?.target === 'group' ? form.groupId : null,
    actor_id: form.actorId || null,
  };
}

/** A stable text for one request, so a retry of the same request can reuse its key and a changed one cannot. */
export const addSignature = (a: AddArgs): string => JSON.stringify([a.recipient_id, a.kind, a.plan_id, a.pick_id, a.group_id, a.actor_id]);

export type KeyState = { key: string; signature: string };

/**
 * The idempotency key for a submit. A retry of the same request keeps the key, so the server answers with the item
 * it already made instead of a duplicate. A request whose contents changed gets a fresh key, because the server
 * refuses a reused key with different contents (client_key_conflict). After a success the caller clears the state.
 */
export function clientKeyFor(prev: KeyState | null, signature: string, make: () => string): KeyState {
  return prev && prev.signature === signature ? prev : { key: make(), signature };
}

/** Does the user hold a place on this plan? The server's rule: they organize it, or hold a live RSVP on a plan that is not a draft. */
export function planVisibleTo(plan: Row, userId: string): boolean {
  if (!userId) return false;
  if (s(plan, 'organizer_id') === userId) return true;
  if (s(plan, 'state') === 'draft') return false;
  const rsvps = Array.isArray(plan.rsvps) ? plan.rsvps : [];
  return rsvps.some(r => !!r && typeof r === 'object' && (r as Row).user_id === userId && !(r as Row).removed_at);
}

/** Does the user belong to this group right now? Roster rows come from admin_get_group. */
export function activeMember(group: Row, userId: string): boolean {
  const members = Array.isArray(group.members) ? group.members : [];
  return members.some(m => {
    const r = m as Row;
    return !!r && typeof r === 'object' && r.user_id === userId && !r.removed_at && r.blocked !== true;
  });
}

export type WriteError = { field: AddField | 'form'; text: string };

const WRITE_ERRORS: [code: string, error: WriteError][] = [
  ['invalid_kind', { field: 'kind', text: 'The app has no row for that kind of item. Choose another kind.' }],
  ['invalid_target', { field: 'target', text: 'That kind needs a different target. Check the plan, vote or group you chose.' }],
  ['target_not_visible', { field: 'target', text: 'This user can’t open that, so the app would show it as unavailable. Choose a plan they are on, or a vote or group they belong to.' }],
  ['client_key_conflict', { field: 'form', text: 'That request was already used with different contents. Save again to send it as a new item.' }],
  ['invalid_client_key', { field: 'form', text: 'The request key was rejected. Save again.' }],
  ['plan_not_found', { field: 'target', text: 'That plan no longer exists. Choose another.' }],
  ['pick_not_found', { field: 'target', text: 'That vote no longer exists. Choose another.' }],
  ['group_not_found', { field: 'target', text: 'That group no longer exists. Choose another.' }],
  ['user_not_found', { field: 'actor', text: 'The user or the “from” person was not found. Choose them again.' }],
  ['activity_item_not_found', { field: 'form', text: 'That item is already gone. The list will refresh.' }],
  ['invalid_read', { field: 'form', text: 'Choose read or unread.' }],
];

/** Puts a refusal from the activity writes in words, and says which field to hang it under. */
export function activityWriteError(e: unknown): WriteError {
  if (e instanceof ApiError) {
    if (e.isNotAdmin) return { field: 'form', text: 'Your account is no longer an admin.' };
    const hit = WRITE_ERRORS.find(([code]) => e.message.includes(code));
    if (hit) return hit[1];
    return { field: 'form', text: e.message };
  }
  return { field: 'form', text: e instanceof Error ? e.message : 'Something went wrong.' };
}

/** "Maya · Roommates", what an item points at, for the admin list. */
export function itemTarget(item: ActivityItem): string {
  if (!item.available) {
    const t = item.admin_target;
    const bits = [t.plan_id && 'plan', t.pick_id && 'vote', t.round_id && 'round', t.group_id && 'group'].filter(Boolean);
    return bits.length ? `Points at a ${bits.join(' and ')} the user can’t open` : 'Points at nothing the user can open';
  }
  return join(item.subject?.trim(), item.group_name?.trim()) || 'No target details';
}
