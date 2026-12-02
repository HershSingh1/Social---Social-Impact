// PLAN-1 (TEC-163): what the New plan screen reads. Reads only; RLS decides what comes back.
import { supabase } from '../../../lib/supabase';
import { fetchBucketList } from '../../bucket/bucket';
import type { Id } from '../contract';

export type SavedIdea = { experienceId: Id; name: string };
export type NewPlanContext = {
  groupName: string;
  /** Other active members, who get the quiz or proposal. */
  memberCount: number;
  /** The group's bucket list, most wanted first: suggested activities for Help us decide. */
  groupIdeas: SavedIdea[];
  /** The viewer's private saves. */
  myIdeas: SavedIdea[];
};

export const newPlanKey = (viewerId: string, groupId: string) => ['new-plan', viewerId, groupId] as const;

export async function fetchNewPlanContext(groupId: Id, viewerId: Id): Promise<NewPlanContext> {
  const [group, members, bucket, saves] = await Promise.all([
    supabase.from('groups').select('name').eq('id', groupId).maybeSingle(),
    supabase.from('group_members').select('user_id').eq('group_id', groupId).is('removed_at', null).eq('blocked', false),
    fetchBucketList(groupId, viewerId),
    supabase.from('saves').select('experience_id').eq('user_id', viewerId).is('group_id', null),
  ]);
  if (group.error) throw group.error;
  if (members.error) throw members.error;
  if (saves.error) throw saves.error;
  if (!group.data) throw new Error('group_not_found');
  const groupIds = bucket.map(b => b.experienceId);
  const myIds = ((saves.data ?? []) as { experience_id: Id }[]).map(s => s.experience_id);
  const all = [...new Set([...groupIds, ...myIds])];
  const names = all.length ? await supabase.from('experiences').select('id, name').in('id', all) : { data: [], error: null };
  if (names.error) throw names.error;
  const nameOf = new Map(((names.data ?? []) as { id: Id; name: string }[]).map(e => [e.id, e.name]));
  const ideas = (ids: Id[]) => ids.flatMap(id => nameOf.has(id) ? [{ experienceId: id, name: nameOf.get(id)! }] : []);
  return {
    groupName: (group.data as { name: string }).name,
    memberCount: ((members.data ?? []) as { user_id: Id }[]).filter(m => m.user_id !== viewerId).length,
    groupIdeas: ideas(groupIds), myIdeas: ideas(myIds),
  };
}
