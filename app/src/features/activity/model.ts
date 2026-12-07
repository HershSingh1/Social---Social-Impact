// What a feed row says and where it goes. The server sends ids, a kind and a few looked-up names; the words are
// built here. A row the viewer can no longer open says so and carries no target.
import { routeFor } from '../notifications/route';
import type { ActivityItem } from './api';
import type { IconName } from '@/ui/Icon';


export type RowAction = { label: string; href: string };

export type Row = {
  id: string;
  title: string;
  detail: string;
  icon: IconName;
  // A person's initials stand in for the icon on an invitation.
  person: string | null;
  unread: boolean;
  available: boolean;
  href: string | null;
  action: RowAction | null;
  age: string;
  pendingInviteId?: string;
};

const MINUTE = 60_000;

// "just now", "5m ago", "3h ago", "2d ago", then the date.
export function ago(iso: string, now: number): string {
  const minutes = Math.floor((now - new Date(iso).getTime()) / MINUTE);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h ago`;
  if (minutes < 60 * 24 * 7) return `${Math.floor(minutes / (60 * 24))}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// "Fri, Dec 4 · 10 AM" in the viewer's own time zone (D23). The date is always there, so a plan last Friday can't be
// read as next Friday next to the row's age (F19).
export function localWhen(iso: string): string {
  const at = new Date(iso);
  const day = at.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const time = at.toLocaleTimeString('en-US', at.getMinutes() ? { hour: 'numeric', minute: '2-digit' } : { hour: 'numeric' });
  return `${day} · ${time}`;
}

function closesIn(iso: string, now: number): string {
  const minutes = Math.round((new Date(iso).getTime() - now) / MINUTE);
  if (minutes <= 0) return 'Voting is closing now';
  if (minutes < 60) return `Voting closes in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `Voting closes in ${hours} h` : `Voting closes ${localWhen(iso)}`;
}

const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ');

export function toRow(item: ActivityItem, now: number): Row {
  const base = { id: item.id, unread: item.read_at === null, age: ago(item.created_at, now), person: null, action: null };
  if (!item.available) {
    return { ...base, title: 'No longer available', detail: 'You can’t open this any more.', icon: 'lock',
      available: false, href: null };
  }
  // No name when the person's account is gone; the row then says what happened without them (F19).
  const who = item.actor_name?.trim() || null;
  const subject = item.subject?.trim() || 'your plan';
  const group = item.group_name?.trim() || null;
  const when = item.at_time ? localWhen(item.at_time) : null;
  const href = routeFor({ plan_id: item.plan_id, pick_id: item.pick_id, round_id: item.round_id, group_id: item.group_id });
  const open = item.target_state === 'open';
  const cancelled = item.target_state === 'cancelled';
  const row = { ...base, available: true, href: href === '/' ? null : href };

  switch (item.kind) {
    case 'group_invite':
    case 'group_invite_reminder':
      return { ...row, title: who ? `${who} invited you to ${group ?? 'a group'}` : `You’re invited to ${group ?? 'a group'}`, icon: 'mail', person: who,
        detail: item.pending_invite_id ? 'Invitation pending' : 'Group invitation', pendingInviteId: item.pending_invite_id };
    case 'plan_sent': {
      const waiting = item.my_status === 'awaiting' && item.target_state === 'sent';
      return { ...row, title: who ? `${who} invited you: ${subject}` : `You’re invited to ${subject}`,
        detail: join(group, when, cancelled ? 'cancelled' : !waiting && replyLabel(item.my_status)),
        icon: 'mail', person: who, action: waiting && row.href ? { label: 'Reply', href: row.href } : null };
    }
    case 'pick_opened':
    case 'pick_closing': {
      const notVoted = item.my_status === 'not_voted' && open;
      const title = item.kind === 'pick_closing'
        ? (open && item.at_time ? closesIn(item.at_time, now) : 'Voting has closed')
        : who ? `${who} opened a vote` : 'A vote opened';
      return { ...row, title, detail: join(subject, group, item.my_status === 'voted' ? 'you voted' : notVoted && 'you haven’t voted'),
        icon: item.kind === 'pick_closing' ? 'clock' : 'list-checks',
        action: notVoted && row.href ? { label: 'Vote', href: row.href } : null };
    }
    case 'pick_result':
      return { ...row, title: 'The vote result is in', detail: join(subject, group), icon: 'award' };
    case 'material_change': {
      const confirm = item.my_status === 'needs_reconfirm' && item.target_state === 'sent';
      return { ...row, title: `Plan changed: ${subject}`, detail: join(group, when, cancelled ? 'cancelled' : confirm && 'confirm you can still make it'),
        icon: 'pencil', action: confirm && row.href ? { label: 'Reply', href: row.href } : null };
    }
    case 'cancellation':
      return { ...row, title: `Plan cancelled: ${subject}`, detail: join(group, when), icon: 'circle-x' };
    case 'organizer_nudge': {
      const waiting = item.my_status === 'awaiting' && item.target_state === 'sent';
      return { ...row, title: who ? `${who} is waiting for your reply` : 'The organizer is waiting for your reply',
        detail: join(subject, group, when, cancelled && 'cancelled'),
        icon: 'clock', action: waiting && row.href ? { label: 'Reply', href: row.href } : null };
    }
    case 'plan_again':
      return { ...row, title: 'Time to plan this again', detail: join(subject, group), icon: 'repeat' };
    default:
      return { ...row, title: group ? `New in ${group}` : 'New activity', detail: join(subject), icon: 'bell' };
  }
}

function replyLabel(status: string | null | undefined): string | null {
  switch (status) {
    case 'going': return 'you’re going';
    case 'maybe': return 'you said maybe';
    case 'cant_go': return 'you can’t go';
    default: return null;
  }
}

// Unread rows first under "New", the rest under "Earlier", each in server order (newest first).
export function sections(rows: Row[]): { title: 'New' | 'Earlier'; rows: Row[] }[] {
  const fresh = rows.filter(r => r.unread);
  const earlier = rows.filter(r => !r.unread);
  return [
    ...(fresh.length ? [{ title: 'New' as const, rows: fresh }] : []),
    ...(earlier.length ? [{ title: 'Earlier' as const, rows: earlier }] : []),
  ];
}

export const EMPTY_COPY = {
  all: { title: 'No activity yet', description: 'Invites, votes and reminders from your groups show up here.' },
  invites: { title: 'No invites', description: 'Group and plan invitations show up here.' },
  reminders: { title: 'No reminders', description: 'Voting deadlines and replies people are waiting on show up here.' },
} as const;
