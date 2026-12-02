// PLAN-4 (TEC-168): reads and writes for 3.5 Group suggestions. The list comes from list_round_suggestions for the
// round's committed window; the organizer changes the shortlist through set_round_shortlist and opens the vote through
// open_round_vote. Keys start with the viewer and the round, and carry the window and filters (handoff: data ownership).
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { toCommandError } from '../availability/api';
import type { Id, ListRoundSuggestionsResult, OpenRoundVoteResult, PlanningRoundRow, SetRoundShortlistResult,
  SuggestionFilters } from '../contract';

export type SuggestionRound = Pick<PlanningRoundRow, 'id' | 'title' | 'group_id' | 'organizer_id' | 'time_zone' | 'stage'
  | 'version' | 'selected_window_id' | 'selected_start_at' | 'selected_end_at'> & {
  group_name: string | null;
  /** What is on the vote now, in shortlist order. */
  shortlist: Id[];
};

export const suggestionKeys = {
  round: (viewerId: Id, roundId: Id) => ['rounds', viewerId, roundId, 'suggestions-round'] as const,
  list: (viewerId: Id, roundId: Id, windowId: Id | null, filters: SuggestionFilters) =>
    ['rounds', viewerId, roundId, 'suggestions', windowId, filters] as const,
};

/** The chip row: All, then the kinds (decision PL1), then the price buckets the server takes. Kind and price combine. */
export type KindFilter = NonNullable<SuggestionFilters['kind']>;
export type PriceFilter = NonNullable<SuggestionFilters['price']>;
export type ChipFilters = { kind: KindFilter; price: PriceFilter };
export const ALL_FILTERS: ChipFilters = { kind: 'all', price: 'any' };
export const KIND_CHIPS: { value: Exclude<KindFilter, 'all'>; label: string }[] = [
  { value: 'event', label: 'Events' }, { value: 'place', label: 'Places' }, { value: 'experience', label: 'Experiences' },
];
export const PRICE_CHIPS: { value: Exclude<PriceFilter, 'any'>; label: string }[] = [
  { value: 'free', label: 'Free' }, { value: 'under25', label: 'Under $25' }, { value: 'under50', label: 'Under $50' },
];
export const filtersFor = ({ kind, price }: ChipFilters): SuggestionFilters => ({
  ...(kind === 'all' ? {} : { kind }), ...(price === 'any' ? {} : { price }),
});

const PAGE = 20;

export async function fetchSuggestionRound(roundId: Id): Promise<SuggestionRound> {
  const { data, error } = await supabase.from('planning_rounds')
    .select('id,title,group_id,organizer_id,time_zone,stage,version,selected_window_id,selected_start_at,selected_end_at')
    .eq('id', roundId).single();
  if (error) throw toCommandError(error);
  const round = data as Omit<SuggestionRound, 'group_name' | 'shortlist'>;
  const [group, shortlist] = await Promise.all([
    supabase.from('groups').select('name').eq('id', round.group_id).maybeSingle(),
    supabase.from('round_shortlist').select('experience_id').eq('round_id', roundId).order('position'),
  ]);
  if (shortlist.error) throw toCommandError(shortlist.error);
  // The group name only decorates the subtitle; a failed read leaves it out instead of failing the screen.
  return { ...round, group_name: (group.data as { name: string } | null)?.name ?? null,
    shortlist: (shortlist.data as { experience_id: Id }[]).map(s => s.experience_id) };
}

export async function listSuggestions(roundId: Id, windowId: Id, filters: SuggestionFilters, cursor: string | null) {
  const { data, error } = await supabase.rpc('list_round_suggestions',
    { round_id: roundId, window_id: windowId, filters, cursor, limit: PAGE });
  if (error) throw toCommandError(error);
  return data as ListRoundSuggestionsResult;
}

export async function setShortlist(roundId: Id, experienceId: Id, selected: boolean, expectedVersion: number) {
  const { data, error } = await supabase.rpc('set_round_shortlist',
    { round_id: roundId, experience_id: experienceId, selected, expected_version: expectedVersion });
  if (error) throw toCommandError(error);
  return data as SetRoundShortlistResult;
}

/** The same client_key after a lost reply returns the original result, so a retry never opens a second vote. */
export async function openVote(roundId: Id, expectedVersion: number, clientKey: Id) {
  const { data, error } = await supabase.rpc('open_round_vote',
    { round_id: roundId, expected_version: expectedVersion, client_key: clientKey });
  if (error) throw toCommandError(error);
  return data as OpenRoundVoteResult;
}

export function useSuggestionRound(viewerId: Id, roundId: Id) {
  return useQuery({ queryKey: suggestionKeys.round(viewerId, roundId), queryFn: () => fetchSuggestionRound(roundId),
    enabled: !!viewerId && !!roundId });
}

export function useSuggestions(viewerId: Id, roundId: Id, windowId: Id | null, filters: SuggestionFilters) {
  return useInfiniteQuery({
    queryKey: suggestionKeys.list(viewerId, roundId, windowId, filters),
    queryFn: ({ pageParam }) => listSuggestions(roundId, windowId!, filters, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: last => last.next_cursor,
    enabled: !!viewerId && !!windowId,
  });
}

/** Plain words for a refused shortlist change or vote opening. */
export function suggestionErrorMessage(code: string): string {
  switch (code) {
    case 'stale_round': return 'The list changed while you were choosing. Check it and try again.';
    case 'shortlist_full': return 'A vote can have up to 5 options. Remove one to add another.';
    case 'not_compatible': return 'This one no longer fits the time. Pick another.';
    case 'shortlist_closed': return 'The vote has already started.';
    case 'invalid_shortlist_size': return 'Add 2 to 5 options to start the vote.';
    case 'shortlist_incompatible': return 'One option no longer fits the time. Remove it and try again.';
    case 'vote_deadline_passed': return 'The voting deadline has passed.';
    case 'open_pick_exists': return 'This group already has a vote open.';
    case 'not_organizer': return 'Only the organizer can change the vote.';
    default: return 'Couldn’t save. Try again.';
  }
}
