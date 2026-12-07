// Pending group invites and reminders for the lobby (A4). Reads and writes go through RPCs; the server decides who
// may be reminded and how often (one reminder per invite per 24 hours). Nothing here touches the phone's contacts.
import { supabase } from '../../lib/supabase';

export type PendingInvite = { inviteId: string; recipientId: string; name: string; avatarPath: string | null; invitedAt: string; lastRemindedAt: string | null; canRemind: boolean };
export type Reminded = { sent: number; skipped: number };

type InviteRow = { invite_id: string; recipient_id: string; display_name: string | null; avatar_path: string | null; invited_at: string; last_reminded_at: string | null; can_remind: boolean };

export const invitesKey = (groupId: string) => ['group-invites', groupId] as const;

export async function fetchPendingInvites(groupId: string): Promise<PendingInvite[]> {
  const { data, error } = await supabase.rpc('list_group_invites', { group_id: groupId });
  if (error) throw error;
  return ((data ?? []) as InviteRow[]).map(row => ({
    inviteId: row.invite_id, recipientId: row.recipient_id, name: row.display_name?.trim() || 'Someone',
    avatarPath: row.avatar_path, invitedAt: row.invited_at, lastRemindedAt: row.last_reminded_at, canRemind: row.can_remind,
  }));
}

/** Pass the people to remind, or `'all'` for every pending invite. Retrying with the same `clientKey` reminds nobody twice. */
export async function remindRecipients(groupId: string, who: string[] | 'all', clientKey: string): Promise<Reminded> {
  const { data, error } = await supabase.rpc('remind_recipients', {
    context_id: groupId, kind: 'group_invite', recipient_ids: who === 'all' ? null : who, all_pending: who === 'all', client_key: clientKey,
  });
  if (error) throw error;
  const result = data as { sent_count: number; skipped_count: number };
  return { sent: result.sent_count, skipped: result.skipped_count };
}

/** "Invited just now", "Invited 14 hours ago", "Invited 2 days ago". */
export function invitedAgo(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (minutes < 60) return 'Invited just now';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Invited ${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.floor(hours / 24);
  return `Invited ${days} ${days === 1 ? 'day' : 'days'} ago`;
}

/** "Reminded just now", "Reminded 3 hours ago", "Reminded 1 day ago". */
export function remindedAgo(iso: string, now = Date.now()): string {
  return invitedAgo(iso, now).replace('Invited', 'Reminded');
}

/**
 * The toast after Remind (Figma 4192:3149 "Reminder sent to Sam", 4225:10074 "Reminder sent to 2 people").
 * The server skips people for several reasons (reminded in the last 24 hours, already joined or answered, no longer
 * yours to remind) and does not say which, so the words name the possibilities and never claim one.
 */
export function reminderNotice(result: Reminded, names: string[]): string {
  if (result.sent === 0) {
    return names.length === 1
      ? `No reminder was sent to ${names[0]}. They may have been reminded in the last 24 hours, or already joined or answered.`
      : 'No reminders were sent. They may have been reminded in the last 24 hours, or already joined or answered.';
  }
  const sent = names.length === 1 ? `Reminder sent to ${names[0]}` : `Reminder sent to ${result.sent} ${result.sent === 1 ? 'person' : 'people'}`;
  return result.skipped > 0 ? `${sent}. ${result.skipped} not sent: reminded in the last 24 hours, or already answered.` : sent;
}
