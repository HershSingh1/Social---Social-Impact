// PLAN-5 (TEC-168): reads and writes for 3.6 Vote. The options and the caller's own ballot are PostgREST reads (RLS
// returns only the caller's ballot); the group's counts come from get_round_vote, which never says who chose what.
// Writes: submit_round_ballot (mutation_id), propose_round_time (client_key) and close_round_vote.
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { toCommandError } from '../availability/api';
import type { CloseRoundVoteResult, GetRoundVoteResult, Id, Instant, PlanningRoundRow, ProposeRoundTimeResult, RoundSuggestion,
  SubmitRoundBallotResult } from '../contract';

export type VoteActivity = Pick<RoundSuggestion, 'experience_id' | 'name' | 'category' | 'area' | 'image_url' | 'price_kind'
  | 'price_min' | 'price_max'>;
export type OwnBallot = { activity_ids: Id[]; time_id: Id; ballot_version: number };
export type VoteRound = Pick<PlanningRoundRow, 'id' | 'title' | 'organizer_id' | 'time_zone' | 'duration_min' | 'vote_by'
  | 'plan_id'> & { activities: VoteActivity[]; ballot: OwnBallot | null };

export const voteKeys = {
  round: (viewerId: Id, roundId: Id) => ['rounds', viewerId, roundId, 'vote-round'] as const,
  tally: (viewerId: Id, roundId: Id) => ['rounds', viewerId, roundId, 'vote-tally'] as const,
};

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
    .select('id,name,category,area,image_url,price_kind,price_min,price_max').in('id', ids);
  if (listings.error) throw toCommandError(listings.error);
  const byId = new Map((listings.data as (Omit<VoteActivity, 'experience_id'> & { id: Id })[]).map(e => [e.id, e]));
  const own = ballot.data as { time_id: Id; ballot_version: number } | null;
  return {
    ...(round.data as Omit<VoteRound, 'activities' | 'ballot'>),
    // A listing removed since the vote opened keeps its place under a placeholder name.
    activities: ids.map(id => {
      const { id: _id, ...e } = byId.get(id) ?? { id, name: 'Listing removed', category: 'Activity', area: null, image_url: null,
        price_kind: 'unknown' as const, price_min: null, price_max: null };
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
    case 'not_organizer': return 'Only the organizer can close the vote before the deadline.';
    default: return 'Couldn’t send. Try again.';
  }
}
