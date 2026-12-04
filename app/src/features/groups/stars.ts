// A member's private 1 to 5 star rating of a past plan (spec-decision R1, `feedback.stars`). Private to its author: the
// row comes back only to them (RLS), and the group's summary counts only people who chose to share their three-way answer.
// Never logged (rule 8).
import { supabase } from '../../lib/supabase';
import type { Rating } from '../feedback/feedback';

export type MyStars = { stars: number | null; rating: Rating; tags: string[]; reason: string; shared: boolean };

export const myStarsKey = (planId: string, userId: string) => ['my-stars', planId, userId] as const;

export async function fetchMyStars(planId: string): Promise<MyStars | null> {
  const { data, error } = await supabase.from('feedback').select('rating, tags, reason, shared, stars').eq('plan_id', planId).maybeSingle();
  if (error) throw error;
  const row = data as { rating: Rating; tags: string[] | null; reason: string | null; shared: boolean; stars: number | null } | null;
  return row ? { stars: row.stars, rating: row.rating, tags: row.tags ?? [], reason: row.reason ?? '', shared: row.shared } : null;
}

const ERRORS: Record<string, string> = {
  not_attended: 'Only people who said they went can rate an outing.',
  plan_cancelled: 'This plan was cancelled, so it can’t be rated.',
};
export const starsFailed = (error: unknown) => {
  const text = String((error as { message?: unknown } | null)?.message ?? '');
  const known = Object.keys(ERRORS).find(code => text.includes(code));
  return known ? ERRORS[known] : 'Couldn’t save your rating. Try again.';
};

/** Saves the stars and sends back everything else the person already set, since `set_feedback` replaces tags, reason and
 *  the share choice. Their existing three-way answer stays; a first rating gets the one that matches the stars. */
export async function saveStars(planId: string, stars: number, current: MyStars | null): Promise<void> {
  const { error } = await supabase.rpc('set_feedback', {
    plan_id: planId, rating: current?.rating ?? null, tags: current?.tags ?? [], reason: current?.reason || null,
    shared: current?.shared ?? false, stars,
  });
  if (error) throw error;
}
