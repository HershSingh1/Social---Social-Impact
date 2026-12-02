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
};

export type ActivityPage = { items: ActivityItem[]; next_cursor: ActivityCursor | null; unread_count: number };

export const activityKey = ['activity'] as const;

export async function fetchActivityPage(filter: ActivityFilter, cursor: ActivityCursor | null): Promise<ActivityPage> {
  const { data, error } = await supabase.rpc('list_activity', { filter, cursor, limit: 20 });
  if (error) throw error;
  return data as ActivityPage;
}

export async function markActivityRead(ids: string[]): Promise<void> {
  const { error } = await supabase.rpc('mark_activity_read', { ids, mark_all: false });
  if (error) throw error;
}

export async function markAllActivityRead(): Promise<void> {
  const { error } = await supabase.rpc('mark_activity_read', { ids: null, mark_all: true });
  if (error) throw error;
}
