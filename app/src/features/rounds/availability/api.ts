// PLAN-3 (TEC-165): reads and writes for 3.3 Mark Availability and 3.4 Best times. Reads go through PostgREST (RLS
// decides) and get_round_overlap; writes go through put_round_availability and select_round_window. Every query key
// starts with the viewer and the round, so one account never sees another's cached answers.
import { useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { myGroupsKey } from '../../groups/overview';
import { roundKey } from '../api';
import { supabase } from '@/lib/supabase';
import type { AvailabilitySource, AvailabilityStatus, CommandError, Id, Instant, Interval, OverlapView,
  PlanningRoundRow, PutRoundAvailabilityArgs, PutRoundAvailabilityResult } from '../contract';
import { formatDateRange, joinMeta } from '@/lib/format';
import { localToInstants, toInstant } from '../overlap';
import type { GridCell } from './grid';

export type RoundMeta = Pick<PlanningRoundRow, 'id' | 'title' | 'start_date' | 'end_date' | 'time_zone' | 'duration_min'
  | 'stage' | 'version' | 'organizer_id' | 'selected_start_at' | 'selected_end_at' | 'use_calendars'>;
export type OwnAnswer = { status: AvailabilityStatus; source: AvailabilitySource };
export type OwnAnswers = { answers: Record<Id, OwnAnswer>; answerVersion: number };
export type SelectWindowResult = { window_id: Id; round_version: number };

/** "Saturday hangout · Sat, Nov 14 – Mon, Nov 16", the nav subtitle on 3.3. Noon avoids any DST edge. */
export function roundSubtitle(round: Pick<RoundMeta, 'title' | 'start_date' | 'end_date' | 'time_zone'>): string {
  const [start] = localToInstants(`${round.start_date}T12:00`, round.time_zone);
  const [end] = localToInstants(`${round.end_date}T12:00`, round.time_zone);
  const dates = start !== undefined && end !== undefined ? formatDateRange(start, end, { timeZone: round.time_zone }) : null;
  return joinMeta([round.title, dates]);
}

export const availabilityKeys = {
  all: (viewerId: Id, roundId: Id) => ['rounds', viewerId, roundId] as const,
  meta: (viewerId: Id, roundId: Id) => ['rounds', viewerId, roundId, 'meta'] as const,
  slots: (viewerId: Id, roundId: Id) => ['rounds', viewerId, roundId, 'slots'] as const,
  mine: (viewerId: Id, roundId: Id) => ['rounds', viewerId, roundId, 'mine'] as const,
  overlap: (viewerId: Id, roundId: Id, preview: Interval | null = null) =>
    ['rounds', viewerId, roundId, 'overlap', preview?.start_at ?? null, preview?.end_at ?? null] as const,
};

/** A refused round command. `command.code` is the server's named refusal (contract RoundErrorCode). */
export class RoundCommandError extends Error {
  constructor(readonly command: CommandError) {
    super(command.code);
  }
}

type PostgrestLike = { message?: string; details?: string | null; code?: string };
const RETRYABLE = new Set(['stale_answer', 'stale_round', 'network']);

export function toCommandError(error: PostgrestLike): RoundCommandError {
  const named = error.message && /^[a-z_]+$/.test(error.message) ? error.message : 'unknown';
  const version = Number(error.details);
  return new RoundCommandError({
    code: named,
    retryable: RETRYABLE.has(named) || named === 'unknown',
    ...(error.details != null && error.details !== '' && Number.isInteger(version) ? { current_version: version } : {}),
  });
}

const instant = (value: string): Instant => toInstant(Date.parse(value));

export async function fetchRoundMeta(roundId: Id): Promise<RoundMeta> {
  const { data, error } = await supabase.from('planning_rounds')
    .select('id,title,start_date,end_date,time_zone,duration_min,stage,version,organizer_id,selected_start_at,selected_end_at,use_calendars')
    .eq('id', roundId).single();
  if (error) throw toCommandError(error);
  return data as RoundMeta;
}

export async function fetchSlots(roundId: Id): Promise<GridCell[]> {
  const { data, error } = await supabase.from('round_slots').select('id,start_at,end_at')
    .eq('round_id', roundId).order('start_at');
  if (error) throw toCommandError(error);
  return (data as GridCell[]).map(s => ({ id: s.id, start_at: instant(s.start_at), end_at: instant(s.end_at) }));
}

export async function fetchOwnAnswers(roundId: Id, viewerId: Id): Promise<OwnAnswers> {
  const [rows, member] = await Promise.all([
    supabase.from('round_availability').select('slot_id,status,source').eq('round_id', roundId).eq('user_id', viewerId),
    supabase.from('round_members').select('availability_version').eq('round_id', roundId).eq('user_id', viewerId).maybeSingle(),
  ]);
  if (rows.error) throw toCommandError(rows.error);
  if (member.error) throw toCommandError(member.error);
  const answers: Record<Id, OwnAnswer> = {};
  for (const r of rows.data as { slot_id: Id; status: AvailabilityStatus; source: AvailabilitySource }[]) {
    answers[r.slot_id] = { status: r.status, source: r.source };
  }
  return { answers, answerVersion: (member.data as { availability_version: number } | null)?.availability_version ?? 0 };
}

export async function fetchOverlap(roundId: Id, preview: Interval | null): Promise<OverlapView> {
  const { data, error } = await supabase.rpc('get_round_overlap', preview
    ? { round_id: roundId, preview_start: preview.start_at, preview_end: preview.end_at } : { round_id: roundId });
  if (error) throw toCommandError(error);
  return data as OverlapView;
}

export async function putAvailability(args: PutRoundAvailabilityArgs): Promise<PutRoundAvailabilityResult> {
  const { data, error } = await supabase.rpc('put_round_availability', args);
  if (error) throw toCommandError(error);
  return data as PutRoundAvailabilityResult;
}

/** Adapter for select_round_window (TEC-162, in progress). A changed round is refused with stale_round. */
export async function selectRoundWindow(roundId: Id, window: Interval, expectedVersion: number): Promise<SelectWindowResult> {
  const { data, error } = await supabase.rpc('select_round_window',
    { round_id: roundId, start_at: window.start_at, end_at: window.end_at, expected_version: expectedVersion });
  if (error) throw toCommandError(error);
  return data as SelectWindowResult;
}

export function useRoundMeta(viewerId: Id, roundId: Id) {
  return useQuery({ queryKey: availabilityKeys.meta(viewerId, roundId), queryFn: () => fetchRoundMeta(roundId),
    enabled: !!viewerId && !!roundId });
}

export function useRoundSlots(viewerId: Id, roundId: Id) {
  return useQuery({ queryKey: availabilityKeys.slots(viewerId, roundId), queryFn: () => fetchSlots(roundId),
    enabled: !!viewerId && !!roundId });
}

export function useOwnAnswers(viewerId: Id, roundId: Id) {
  return useQuery({ queryKey: availabilityKeys.mine(viewerId, roundId), queryFn: () => fetchOwnAnswers(roundId, viewerId),
    enabled: !!viewerId && !!roundId });
}

/** The group view. A preview counts a tentative range on the server without committing it; the previous answer stays
 * on screen while the next one loads, so the grid never blanks between taps. */
export function useOverlap(viewerId: Id, roundId: Id, preview: Interval | null = null) {
  return useQuery({ queryKey: availabilityKeys.overlap(viewerId, roundId, preview), queryFn: () => fetchOverlap(roundId, preview),
    enabled: !!viewerId && !!roundId, placeholderData: keepPreviousData });
}

export type SaveInput = { changes: PutRoundAvailabilityArgs['changes']; expectedVersion: number; mutationId: Id };

/** All or nothing on the server. The caller keeps its draft until this resolves, so a failure loses no edits. */
export function useSaveAvailability(viewerId: Id, roundId: Id) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ changes, expectedVersion, mutationId }: SaveInput) => putAvailability({
      round_id: roundId, changes, expected_answer_version: expectedVersion, mutation_id: mutationId }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: myGroupsKey });
      void client.invalidateQueries({ queryKey: ['group-active-round', viewerId] });
      void client.invalidateQueries({ queryKey: roundKey(viewerId, roundId) });
    },
    onSettled: () => client.invalidateQueries({ queryKey: availabilityKeys.all(viewerId, roundId) }),
  });
}

export function useSelectWindow(viewerId: Id, roundId: Id) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ window, expectedVersion }: { window: Interval; expectedVersion: number }) =>
      selectRoundWindow(roundId, window, expectedVersion),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: myGroupsKey });
      void client.invalidateQueries({ queryKey: ['group-active-round', viewerId] });
      void client.invalidateQueries({ queryKey: roundKey(viewerId, roundId) });
    },
    onSettled: () => client.invalidateQueries({ queryKey: availabilityKeys.all(viewerId, roundId) }),
  });
}
