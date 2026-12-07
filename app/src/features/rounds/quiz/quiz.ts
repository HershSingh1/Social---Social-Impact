// PLAN-2 (TEC-164): the round's own Yes/Maybe/No quiz. Answers go to put_round_quiz for this round only; nothing
// here reads or writes the person's saved interests (set_interests belongs to the onboarding quiz).
import { supabase } from '../../../lib/supabase';
import { formatPriceLevel, formatProgress } from '../../../lib/format';
import { rpc } from '../api';
import type { Id, PutRoundQuizArgs, PutRoundQuizResult, QuizValue } from '../contract';

export type QuizAnswers = Record<Id, QuizValue>;
export type QuizActivity = {
  id: Id; name: string; category: string; imageUrl: string | null;
  durationMin: number | null; priceMin: number | null; priceMax: number | null; free: boolean;
};
export type RoundQuiz = {
  title: string; groupId: Id; groupName: string;
  activities: QuizActivity[];
  answers: QuizAnswers;
  answerVersion: number;
  submitted: boolean;
  completed: number;
  eligible: number;
  /** Who has finished, for the avatar stack under the answers. */
  finishedIds: Id[];
};

export const roundQuizKey = (viewerId: string, roundId: string) => ['round', viewerId, roundId, 'quiz'] as const;

function must<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

export async function fetchRoundQuiz(roundId: Id, viewerId: Id): Promise<RoundQuiz> {
  const [round, acts, mine, members] = await Promise.all([
    supabase.from('planning_rounds').select('title, group_id').eq('id', roundId).maybeSingle(),
    supabase.from('round_activities').select('experience_id, position').eq('round_id', roundId).order('position'),
    supabase.from('round_quiz_answers').select('experience_id, value').eq('round_id', roundId).eq('user_id', viewerId),
    supabase.from('round_members').select('user_id, quiz_version, quiz_submitted_at').eq('round_id', roundId),
  ]);
  const r = must(round) as { title: string; group_id: Id } | null;
  if (!r) throw new Error('round_not_found');
  const ids = (must(acts) as { experience_id: Id }[] ?? []).map(a => a.experience_id);
  const [group, experiences] = await Promise.all([
    supabase.from('groups').select('name').eq('id', r.group_id).maybeSingle(),
    supabase.from('experiences').select('id, name, category, image_url, duration_min, price_kind, price_min, price_max').in('id', ids),
  ]);
  type Row = { id: Id; name: string; category: string; image_url: string | null; duration_min: number | null;
    price_kind: string; price_min: number | null; price_max: number | null };
  const byId = new Map((must(experiences) as Row[] ?? []).map(e => [e.id, e]));
  const roster = must(members) as { user_id: Id; quiz_version: number; quiz_submitted_at: string | null }[] ?? [];
  const me = roster.find(m => m.user_id === viewerId);
  return {
    title: r.title, groupId: r.group_id, groupName: (must(group) as { name: string } | null)?.name ?? 'your group',
    activities: ids.flatMap(id => {
      const e = byId.get(id);
      return e ? [{ id, name: e.name, category: e.category, imageUrl: e.image_url, durationMin: e.duration_min,
        priceMin: e.price_kind === 'unknown' ? null : e.price_min, priceMax: e.price_max, free: e.price_kind === 'free' }] : [];
    }),
    answers: Object.fromEntries((must(mine) as { experience_id: Id; value: QuizValue }[] ?? []).map(a => [a.experience_id, a.value])),
    answerVersion: me?.quiz_version ?? 0,
    submitted: Boolean(me?.quiz_submitted_at),
    completed: roster.filter(m => m.quiz_submitted_at).length,
    eligible: roster.length,
    finishedIds: roster.filter(m => m.quiz_submitted_at).map(m => m.user_id),
  };
}

export const putRoundQuiz = (args: PutRoundQuizArgs) => rpc<PutRoundQuizResult>('put_round_quiz', args);

/** The first activity without an answer, so a person who left picks up where they stopped; -1 when all are answered. */
export function nextUnanswered(activities: readonly QuizActivity[], answers: QuizAnswers, from = 0): number {
  for (let i = 0; i < activities.length; i += 1) {
    const at = (from + i) % activities.length;
    if (!answers[activities[at].id]) return at;
  }
  return -1;
}

export const allAnswered = (activities: readonly QuizActivity[], answers: QuizAnswers) =>
  activities.length > 0 && activities.every(a => answers[a.id]);

/** "4 of 6 friends have finished". */
export const completionText = (completed: number, eligible: number) => formatProgress(completed, eligible, eligible === 1 ? 'friend has finished' : 'friends have finished');

/** After a stale_answer: the server's answers, with the answers on this phone that never reached it on top. */
export const rebase = (server: QuizAnswers, unsent: QuizAnswers): QuizAnswers => ({ ...server, ...unsent });

/** "$" to "$$$$" for the price tag on a card. The catalog has no price level, so it comes from the highest price. */
export function priceTag(activity: Pick<QuizActivity, 'priceMin' | 'priceMax' | 'free'>): string | null {
  const top = activity.priceMax ?? activity.priceMin;
  if (activity.free || top == null) return null;
  return formatPriceLevel(top < 15 ? 1 : top < 40 ? 2 : top < 100 ? 3 : 4);
}
