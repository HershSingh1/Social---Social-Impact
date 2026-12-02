// Reads and the one write behind My Profile (Figma 4223:6224). Everything here is the signed-in person's own data:
// the server returns nobody else's summary, and RLS returns only their own interests.
import { supabase } from '../../lib/supabase';
import type { Answers } from '../quiz/quiz';
import { interestAnswers } from './interests';

export type ProfileSummary = { plansDone: number; placesVisited: number; groups: number; level: number };
export const profileSummaryKey = (userId: string) => ['profile-summary', userId] as const;

type SummaryRow = { plans_done: number | string; places_visited: number | string; groups: number | string; level: number | string };

/** profile_summary() takes no id: it answers for the caller only. */
export async function fetchProfileSummary(): Promise<ProfileSummary> {
  const { data, error } = await supabase.rpc('profile_summary');
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as SummaryRow | null | undefined;
  if (!row) throw new Error('no_summary');
  return { plansDone: Number(row.plans_done), placesVisited: Number(row.places_visited), groups: Number(row.groups), level: Number(row.level) };
}

export async function saveInterests(old: Answers, selected: string[]): Promise<void> {
  const { error } = await supabase.rpc('set_interests', { answers: interestAnswers(old, selected) });
  if (error) throw error;
}
