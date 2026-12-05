// PLAN-6 (TEC-168): reads and the RSVP write for 3.7 Plan details. The round names its plan; the plan itself comes
// from the shared fetchPlan (RLS: invitees only), kept live by usePlan. The listing adds the photo, About and the
// ticket link. Answers go through respond_v2, which adds Maybe on plans a round made.
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { toCommandError } from '../availability/api';
import type { CountsV2, Id, Reply, RespondV2Args, RespondV2Result } from '../contract';

export type PlanListing = {
  id: Id; description: string; image_url: string | null; address: string | null; area: string | null;
  booking_url: string | null; provider_name: string | null;
};
export type PlanRound = { title: string; time_zone: string; plan_id: Id | null };

export const roundPlanKeys = {
  round: (viewerId: Id, roundId: Id) => ['rounds', viewerId, roundId, 'plan-round'] as const,
  listing: (experienceId: Id | null) => ['rounds', 'plan-listing', experienceId] as const,
  roundFor: (planId: Id) => ['rounds', 'round-for-plan', planId] as const,
};

export async function fetchPlanRound(roundId: Id): Promise<PlanRound> {
  const { data, error } = await supabase.from('planning_rounds').select('title,time_zone,plan_id').eq('id', roundId).single();
  if (error) throw toCommandError(error);
  return data as PlanRound;
}

/** The round whose vote made this plan, or null for a plan made the old way (planning_rounds.plan_id is unique). */
export async function fetchRoundIdForPlan(planId: Id): Promise<Id | null> {
  const { data, error } = await supabase.from('planning_rounds').select('id').eq('plan_id', planId).maybeSingle();
  if (error) throw toCommandError(error);
  return (data as { id: Id } | null)?.id ?? null;
}

/** null once the listing is removed; the plan keeps what was sent. */
export async function fetchPlanListing(experienceId: Id): Promise<PlanListing | null> {
  const { data, error } = await supabase.from('experiences')
    .select('id,description,image_url,address,area,booking_url,provider_name').eq('id', experienceId).maybeSingle();
  if (error) throw toCommandError(error);
  return data as PlanListing | null;
}

export async function respondV2(args: RespondV2Args): Promise<RespondV2Result> {
  const { data, error } = await supabase.rpc('respond_v2', args);
  if (error) throw toCommandError(error);
  return data as RespondV2Result;
}

export function usePlanRound(viewerId: Id, roundId: Id) {
  return useQuery({ queryKey: roundPlanKeys.round(viewerId, roundId), queryFn: () => fetchPlanRound(roundId),
    enabled: !!viewerId && !!roundId });
}

export function usePlanListing(experienceId: Id | null) {
  return useQuery({ queryKey: roundPlanKeys.listing(experienceId), queryFn: () => fetchPlanListing(experienceId!),
    enabled: !!experienceId });
}

/** Every invitee lands in exactly one bucket. Needs-reconfirm is still waiting on an answer, so it counts as No reply. */
export function countReplies(statuses: string[]): CountsV2 {
  const counts: CountsV2 = { going: 0, maybe: 0, cant_go: 0, awaiting: 0, needs_reconfirm: 0 };
  for (const s of statuses) if (s in counts) counts[s as Reply] += 1;
  return counts;
}

/** Only https links open; anything else falls back to the provider's name. */
export function safeTicketUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try { return new URL(url).protocol === 'https:' ? url : null; } catch { return null; }
}

export function respondErrorMessage(code: string): string {
  switch (code) {
    case 'stale_revision': return 'This plan just changed. Check the new details and answer again.';
    case 'answers_locked': return 'This plan has started, so answers are closed.';
    case 'plan_cancelled': return 'This plan was cancelled.';
    case 'not_invited': return 'This plan isn’t available to you.';
    case 'organizer_cannot_decline': return 'You’re organizing, so you stay Going.';
    default: return 'Couldn’t save your answer. Your previous answer still stands. Try again.';
  }
}
