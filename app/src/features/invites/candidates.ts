// People the viewer already shares a group with, and the invite RPC. Used by Invite on Figo in the lobby and by the
// contacts card on New group (4322:7619), where there is no group yet and so nobody to leave out.
import { supabase } from '@/lib/supabase';
import { profileCards, type Person } from '../groups/overview';

export async function inviteCandidates(viewerId: string, groupId?: string): Promise<Person[]> {
  const { data, error } = await supabase.from('group_members').select('group_id, user_id')
    .is('removed_at', null).eq('blocked', false);
  if (error) throw error;
  const current = new Set((data ?? []).filter(row => row.group_id === groupId).map(row => row.user_id));
  const eligible = [...new Set((data ?? []).map(row => row.user_id))].filter(id => id !== viewerId && !current.has(id));
  const cards = await Promise.all(Array.from({ length: Math.ceil(eligible.length / 50) }, (_, index) =>
    profileCards(eligible.slice(index * 50, (index + 1) * 50))));
  return cards.flatMap(batch => [...batch.values()]).sort((a, b) => a.name.localeCompare(b.name));
}

/** A retry with the same `clientKey` never invites twice. */
export async function inviteToGroup(groupId: string, recipientId: string, clientKey: string): Promise<void> {
  const { error } = await supabase.rpc('invite_to_group', { group_id: groupId, recipient_id: recipientId, client_key: clientKey });
  if (error) throw error;
}
