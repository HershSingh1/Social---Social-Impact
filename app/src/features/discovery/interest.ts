// "Interested" on an experience (D3, TEC-176; Figma 4197:3581 Event detail → interested). Friends are named only when
// the server says they share an active group with the viewer; everyone else is a count, plus first initials from 5.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatInterested } from '../../lib/format';
import { supabase } from '../../lib/supabase';

export type InterestedFriend = { userId: string; name: string; initials: string };
export type InterestRoster = { total: number; mine: boolean; friends: InterestedFriend[]; othersCount: number; othersInitials: string[] };

export const interestKey = (experienceId: string) => ['interest', experienceId] as const;

export async function fetchInterestRoster(experienceId: string): Promise<InterestRoster> {
  const { data, error } = await supabase.rpc('experience_interest_roster', { experience_id: experienceId });
  if (error) throw error;
  const roster = data as { total: number; mine: boolean; friends: { user_id: string; name: string; initials: string }[]; others_count: number; others_initials: string[] };
  return {
    total: roster.total, mine: roster.mine, othersCount: roster.others_count, othersInitials: roster.others_initials,
    friends: roster.friends.map(f => ({ userId: f.user_id, name: f.name, initials: f.initials })),
  };
}

/** Repeating the same value changes nothing on the server, so a retry is safe. */
export async function setInterest(experienceId: string, interested: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_interest', { experience_id: experienceId, interested });
  if (error) throw error;
}

/** The roster projection for one experience: Loading, Error and Ready come from the query; no friends is an empty list. */
export function useInterestRoster(experienceId: string | undefined) {
  return useQuery({ queryKey: interestKey(experienceId ?? ''), enabled: Boolean(experienceId), queryFn: () => fetchInterestRoster(experienceId!) });
}

export function useSetInterest(experienceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (interested: boolean) => setInterest(experienceId, interested),
    onSettled: () => queryClient.invalidateQueries({ queryKey: interestKey(experienceId) }),
  });
}

/** "Maya and 2 others interested" for a friend; strangers only ever appear as a number. */
export function interestedLine(roster: InterestRoster): string {
  const first = roster.friends[0]?.name.split(' ')[0];
  const others = roster.total - (roster.mine ? 1 : 0) - (first ? 1 : 0);
  if (!first && others <= 0) return roster.mine ? 'You’re interested' : 'Nobody is interested yet';
  return formatInterested(first, others, 'full');
}
