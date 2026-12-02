// PLAN-5 (TEC-168): reads and writes for 3.6 Vote. The options and the caller's own ballot are PostgREST reads (RLS
// returns only the caller's ballot); the group's totals come from get_round_vote: who approved each activity
// (decision PL2), and counts only for times. Writes: submit_round_ballot (mutation_id), propose_round_time,
// remind_recipients and restart_round (client_key), close_round_vote and cancel_round.
import { useQuery } from '@tanstack/react-query';
import { avatarUrl } from '@/lib/avatar';
import { supabase } from '@/lib/supabase';
import { toCommandError } from '../availability/api';
import type { CancelRoundResult, CloseRoundVoteResult, GetRoundVoteResult, Id, Instant, PlanningRoundRow, ProposeRoundTimeResult,
  RemindRecipientsResult, RestartRoundResult, RoundSuggestion, SubmitRoundBallotResult } from '../contract';

export type VoteActivity = Pick<RoundSuggestion, 'experience_id' | 'name' | 'category' | 'area' | 'image_url' | 'price_kind'
  | 'price_min' | 'price_max' | 'lat' | 'lng'>;
export type OwnBallot = { activity_ids: Id[]; time_id: Id; ballot_version: number };
export type VoteRound = Pick<PlanningRoundRow, 'id' | 'title' | 'organizer_id' | 'time_zone' | 'duration_min' | 'vote_by'
  | 'plan_id'> & { activities: VoteActivity[]; ballot: OwnBallot | null };

export const voteKeys = {
  round: (viewerId: Id, roundId: Id) => ['rounds', viewerId, roundId, 'vote-round'] as const,
  tally: (viewerId: Id, roundId: Id) => ['rounds', viewerId, roundId, 'vote-tally'] as const,
  people: (viewerId: Id, roundId: Id, ids: Id[]) => ['rounds', viewerId, roundId, 'vote-people', ids] as const,
};

/** A voter as the avatar stack draws them. */
export type Voter = { id: Id; name: string; uri?: string };

export async function fetchVoteRound(roundId: Id, viewerId: Id): Promise<VoteRound> {
  const [round, shortlist, ballot, picks] = await Promise.all([
    supabase.from('planning_rounds').select('id,title,organizer_id,time_zone,duration_min,vote_by,plan_id').eq('id', roundId).single(),
    supabase.from('round_shortlist').select('experience_id').eq('round_id', roundId).order('position'),
    supabase.from('round_ballots').select('time_id,ballot_version').eq('round_id', roundId).eq('user_id', viewerId).maybeSingle(),
    supabase.from('round_ballot_activities').select('experience_id').eq('round_id', roundId).eq('user_id', viewerId),
  ]);
  for (const r of [round, shortlist, ballot, picks]) if (r.error) throw toCommandError(r.error);
  const ids = (shortlist.data as { experience_id: Id }[]).map(s => s.experience_id);
  const listings = await supabase.from('experiences')
    .select('id,name,category,area,image_url,price_kind,price_min,price_max,lat,lng').in('id', ids);
  if (listings.error) throw toCommandError(listings.error);
  const byId = new Map((listings.data as (Omit<VoteActivity, 'experience_id'> & { id: Id })[]).map(e => [e.id, e]));
  const own = ballot.data as { time_id: Id; ballot_version: number } | null;
  return {
    ...(round.data as Omit<VoteRound, 'activities' | 'ballot'>),
    // A listing removed since the vote opened keeps its place under a placeholder name.
    activities: ids.map(id => {
      const { id: _id, ...e } = byId.get(id) ?? { id, name: 'Listing removed', category: 'Activity', area: null, image_url: null,
        price_kind: 'unknown' as const, price_min: null, price_max: null, lat: null, lng: null };
      return { experience_id: id, ...e };
    }),
    ballot: own ? { ...own, activity_ids: (picks.data as { experience_id: Id }[]).map(p => p.experience_id) } : null,
  };
}

export async function fetchTally(roundId: Id): Promise<GetRoundVoteResult> {
  const { data, error } = await supabase.rpc('get_round_vote', { round_id: roundId });
  if (error) throw toCommandError(error);
  return data as GetRoundVoteResult;
}

export type BallotInput = { activity_ids: Id[]; time_id: Id; expected_ballot_version: number; mutation_id: Id };

export async function submitBallot(roundId: Id, input: BallotInput): Promise<SubmitRoundBallotResult> {
  const { data, error } = await supabase.rpc('submit_round_ballot', { round_id: roundId, ...input });
  if (error) throw toCommandError(error);
  return data as SubmitRoundBallotResult;
}

export async function proposeTime(roundId: Id, start_at: Instant, end_at: Instant, client_key: Id): Promise<ProposeRoundTimeResult> {
  const { data, error } = await supabase.rpc('propose_round_time', { round_id: roundId, start_at, end_at, client_key });
  if (error) throw toCommandError(error);
  return data as ProposeRoundTimeResult;
}

/** A repeat or racing close returns the same frozen result. */
export async function closeVote(roundId: Id): Promise<CloseRoundVoteResult> {
  const { data, error } = await supabase.rpc('close_round_vote', { round_id: roundId });
  if (error) throw toCommandError(error);
  return data as CloseRoundVoteResult;
}

/** Reminds every eligible member who hasn't voted. The same client_key after a lost reply returns the first count. */
export async function remindPending(roundId: Id, clientKey: Id): Promise<RemindRecipientsResult> {
  const { data, error } = await supabase.rpc('remind_recipients',
    { context_id: roundId, kind: 'round_vote', recipient_ids: null, all_pending: true, client_key: clientKey });
  if (error) throw toCommandError(error);
  return data as RemindRecipientsResult;
}

/** Starts over after a vote with no ballots. The same client_key returns the same new round. */
export async function restartRound(roundId: Id, clientKey: Id): Promise<RestartRoundResult> {
  const { data, error } = await supabase.rpc('restart_round', { round_id: roundId, client_key: clientKey });
  if (error) throw toCommandError(error);
  return data as RestartRoundResult;
}

export async function cancelRound(roundId: Id): Promise<CancelRoundResult> {
  const { data, error } = await supabase.rpc('cancel_round', { round_id: roundId });
  if (error) throw toCommandError(error);
  return data as CancelRoundResult;
}

type ProfileCard = { user_id: Id; display_name: string | null; avatar_path: string | null };

export async function fetchVoters(ids: Id[]): Promise<Map<Id, Voter>> {
  const { data, error } = await supabase.rpc('get_profile_cards', { user_ids: ids });
  if (error) throw toCommandError(error);
  return new Map((data as ProfileCard[]).map(c => [c.user_id,
    { id: c.user_id, name: c.display_name?.trim() || 'Member', uri: avatarUrl(c.avatar_path) }]));
}

/** Names and photos for everyone who approved something. The stacks fall back to initials until this loads. */
export function useVoters(viewerId: Id, roundId: Id, tally: GetRoundVoteResult | undefined) {
  const ids = [...new Set(tally?.activities.flatMap(a => a.voter_ids ?? []) ?? [])].sort();
  return useQuery({ queryKey: voteKeys.people(viewerId, roundId, ids), queryFn: () => fetchVoters(ids),
    enabled: !!viewerId && ids.length > 0, staleTime: 5 * 60_000 });
}

export function useVoteRound(viewerId: Id, roundId: Id) {
  return useQuery({ queryKey: voteKeys.round(viewerId, roundId), queryFn: () => fetchVoteRound(roundId, viewerId),
    enabled: !!viewerId && !!roundId });
}

/** Counts move as people vote; a 15 s poll keeps them close without a Realtime channel on private rows. */
export function useTally(viewerId: Id, roundId: Id) {
  return useQuery({ queryKey: voteKeys.tally(viewerId, roundId), queryFn: () => fetchTally(roundId),
    enabled: !!viewerId && !!roundId, refetchInterval: 15_000 });
}

export function voteErrorMessage(code: string): string {
  switch (code) {
    case 'stale_ballot': return 'Your vote changed on another device. Check your picks and send again.';
    case 'voting_closed': return 'Voting has closed.';
    case 'incompatible_choice': return 'That time doesn’t fit any activity you picked. Pick another time or activity.';
    case 'activity_not_in_vote': case 'time_not_in_vote': return 'The options changed. Check them and send again.';
    case 'not_compatible': return 'That time doesn’t fit any of the activities.';
    case 'too_many_times': return 'This vote already has 10 times.';
    case 'invalid_window': return 'Pick a time inside the plan’s dates and hours.';
    case 'not_organizer': return 'Only the organizer can do that.';
    case 'window_passed': return 'The plan’s time starts within the hour, so there’s no time for another vote. Start a new plan instead.';
    case 'round_active': return 'This group already has a plan in progress.';
    case 'not_restartable': case 'not_cancellable': case 'already_restarted': return 'This plan changed. Check it and try again.';
    default: return 'Couldn’t send. Try again.';
  }
}
