// PLAN-6 (TEC-168): which plan a round made, and which round made a plan. The plan page itself is PlanScreen (F06).
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { toCommandError } from '../availability/api';
import type { Id } from '../contract';

export type PlanRound = { title: string; time_zone: string; plan_id: Id | null };

export const roundPlanKeys = {
  round: (viewerId: Id, roundId: Id) => ['rounds', viewerId, roundId, 'plan-round'] as const,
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

export function usePlanRound(viewerId: Id, roundId: Id) {
  return useQuery({ queryKey: roundPlanKeys.round(viewerId, roundId), queryFn: () => fetchPlanRound(roundId),
    enabled: !!viewerId && !!roundId });
}

/** Only https links open; anything else falls back to the provider's name. */
export function safeTicketUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try { return new URL(url).protocol === 'https:' ? url : null; } catch { return null; }
}
