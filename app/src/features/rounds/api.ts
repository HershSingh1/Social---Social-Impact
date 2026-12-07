// PLAN-1 (TEC-163): adapter for the v2 round RPCs and reads (contract.ts). Every write is an RPC; reads go
// through RLS. A refusal becomes a RoundError with its contract code, so screens can word it.
import { supabase } from '../../lib/supabase';
import { ACTIVE_STAGES, type Id, type PlanningRoundRow, type RoundErrorCode, type StartRoundArgs, type StartRoundResult } from './contract';

/** Viewer-scoped, so a private read never leaks across accounts (handoff: data ownership). */
export const roundKey = (viewerId: string | undefined, roundId: string) => ['round', viewerId, roundId] as const;

const KNOWN: RoundErrorCode[] = [
  'v2_rounds_disabled', 'client_key_required', 'client_key_reused', 'not_a_member', 'group_archived', 'active_round_exists',
  'invalid_mode', 'mode_not_supported', 'invalid_title', 'invalid_description', 'invalid_activities', 'experience_not_found',
  'invalid_date_range', 'invalid_time_zone', 'invalid_duration', 'invalid_day_hours', 'invalid_deadline', 'invalid_repeat_rule',
  'round_not_found', 'not_collecting', 'collection_closed', 'stale_answer', 'invalid_answers', 'activity_not_in_round',
  'quiz_incomplete',
];

/** A named refusal from the server. Anything without a known code is treated as a lost reply (retryable). */
export class RoundError extends Error {
  constructor(public readonly code: RoundErrorCode, public readonly currentVersion?: number) { super(code); }
}

export function toRoundError(error: { message?: string; details?: string | null }): RoundError | null {
  const code = KNOWN.find(c => (error.message ?? '').includes(c));
  if (!code) return null;
  const version = Number(error.details);
  return new RoundError(code, Number.isFinite(version) && error.details ? version : undefined);
}

export async function rpc<T>(name: string, args: object): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw toRoundError(error) ?? error;
  return data as T;
}

export const startRound = (args: StartRoundArgs) => rpc<StartRoundResult>('start_round', args);

export async function fetchRound(roundId: Id): Promise<PlanningRoundRow> {
  const { data, error } = await supabase.from('planning_rounds').select('*').eq('id', roundId).maybeSingle();
  if (error) throw error;
  if (!data) throw new RoundError('round_not_found');
  return data as PlanningRoundRow;
}

/** The group's one active round, if any: where "This group already has a plan going" sends people. */
export async function fetchActiveRoundId(groupId: Id): Promise<Id | null> {
  const { data, error } = await supabase.from('planning_rounds').select('id').eq('group_id', groupId)
    .in('stage', [...ACTIVE_STAGES]).limit(1);
  if (error) throw error;
  return ((data ?? []) as { id: Id }[])[0]?.id ?? null;
}

/** Plain words for a refusal on any round screen. */
export function roundErrorMessage(error: unknown): string {
  if (!(error instanceof RoundError)) return 'Couldn’t reach the server. Your plan is still here. Try again.';
  switch (error.code) {
    case 'v2_rounds_disabled': return 'New planning isn’t switched on yet. Your plan is saved on this phone; try again later.';
    case 'active_round_exists': return 'This group already has a plan going. Finish or cancel it first.';
    case 'not_a_member': return 'You’re no longer in this group.';
    case 'group_archived': return 'This group is archived.';
    case 'invalid_title': return 'Give the plan a name, up to 80 characters.';
    case 'invalid_description': return 'Keep the note shorter.';
    case 'invalid_activities': case 'experience_not_found': return 'Pick between 1 and 10 activities that are still listed.';
    case 'invalid_date_range': return 'Pick dates from today, up to 14 days.';
    case 'invalid_deadline': return 'Pick a deadline in the future, within 30 days.';
    case 'collection_closed': case 'not_collecting': return 'Answers for this plan are closed.';
    default: return 'Couldn’t finish. Try again.';
  }
}
