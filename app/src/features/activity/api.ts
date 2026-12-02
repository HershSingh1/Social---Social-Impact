// Reads and clears the caller's Activity feed. Both calls are RPCs (list_activity, mark_activity_read); the
// server rechecks access to each target, so an item can come back with available: false and nothing else.
import { supabase } from '../../lib/supabase';

export type ActivityFilter = 'all' | 'invites' | 'reminders';

export type ActivityCursor = { created_at: string; id: string };

export type ActivityItem = {
  id: string;
  kind: string;
  category: 'invites' | 'reminders' | 'updates';
  created_at: string;
  read_at: string | null;
  available: boolean;
  // Only present when available is true.
  group_id?: string | null;
  round_id?: string | null;
  pick_id?: string | null;
  plan_id?: string | null;
  group_name?: string | null;
  actor_name?: string | null;
  subject?: string | null;
  at_time?: string | null;
  target_state?: string | null;
  my_status?: string | null;
  pending_invite_id?: string;
};

export type ActivityPage = { items: ActivityItem[]; next_cursor: ActivityCursor | null; unread_count: number };

export const activityKey = ['activity'] as const;

export async function fetchActivityPage(filter: ActivityFilter, cursor: ActivityCursor | null): Promise<ActivityPage> {
  const { data, error } = await supabase.rpc('list_activity', { filter, cursor, limit: 20 });
  if (error) throw error;
  const page = data as ActivityPage;
  const groupIds = [...new Set(page.items.flatMap(item =>
    item.available && item.group_id && isGroupInvitation(item.kind) ? [item.group_id] : []))];
  if (groupIds.length === 0) return page;

  const { data: auth } = await supabase.auth.getSession();
  const viewerId = auth.session?.user.id;
  if (!viewerId) return page;
  const pending = await supabase.from('group_invites').select('id, group_id, created_at').eq('recipient_id', viewerId)
    .eq('status', 'pending').in('group_id', groupIds);
  if (pending.error) throw pending.error;
  const byGroup = new Map((pending.data ?? []).map(invite => [invite.group_id, invite]));
  return { ...page, items: page.items.map(item => {
    const invite = isGroupInvitation(item.kind) && item.group_id ? byGroup.get(item.group_id) : undefined;
    return invite && Date.parse(item.created_at) >= Date.parse(invite.created_at)
      ? { ...item, pending_invite_id: invite.id } : item;
  }) };
}

export async function markActivityRead(ids: string[]): Promise<void> {
  const { error } = await supabase.rpc('mark_activity_read', { ids, mark_all: false });
  if (error) throw error;
}

export async function markAllActivityRead(): Promise<void> {
  const { error } = await supabase.rpc('mark_activity_read', { ids: null, mark_all: true });
  if (error) throw error;
}

export const isGroupInvitation = (kind: string) => kind === 'group_invite' || kind === 'group_invite_reminder';

export async function answerGroupInvite(id: string, accept: boolean): Promise<string> {
  const { data, error } = await supabase.rpc('act_on_invite', { invite_id: id, accept });
  if (error) throw error;
  return data as string;
}
