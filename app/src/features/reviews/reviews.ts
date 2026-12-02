// M2 public experience reviews (TEC-178, decision D24). Figma 4171:1747 Event detail · Public reviews.
// A review is public only because its author published it with consent; private feedback never becomes one. Reads come
// from list_public_reviews, which returns no user ids, and every write is an RPC. Review text is personal: nothing here
// is logged (rule 8).
import { supabase } from '../../lib/supabase';

export type PublicReview = {
  id: string; stars: number; tags: string[]; comment: string | null; publishedAt: string;
  /** The reader's own review, which they can retract. */
  isMine: boolean;
  /** Full name, only when the reader shares a group with the author. Otherwise null. */
  name: string | null;
  /** One or two capital letters; empty when the author has no name. */
  initials: string;
};
export type ReviewCursor = { published_at: string; id: string };
export type ReviewsPage = { average: number | null; count: number; items: PublicReview[]; nextCursor: ReviewCursor | null };

export const PAGE_SIZE = 20;
/** The server accepts at most this many characters. */
export const REVIEW_COMMENT_MAX = 500;
/** The same four tags as private feedback; the server rejects any other. */
export const REVIEW_TAGS = ['Too pricey', 'Too far', 'Great for groups', 'Bad timing'] as const;

/** Prefix of every reviews query, for invalidating after a publish or retract. */
export const reviewsRootKey = ['public-reviews'] as const;
export const reviewsKey = (experienceId: string) => [...reviewsRootKey, experienceId] as const;

type WireItem = { id: string; stars: number; tags: string[] | null; comment: string | null; published_at: string; is_mine: boolean;
  author_name: string | null; author_initials: string | null };
type Wire = { average: number | string | null; count: number; items: WireItem[] | null; next_cursor: ReviewCursor | null };

/** One page, newest first. `average` and `count` describe every visible review, not just this page, and `average` is
 * null when there are none. */
export async function fetchReviewsPage(experienceId: string, cursor: ReviewCursor | null, limit = PAGE_SIZE): Promise<ReviewsPage> {
  const { data, error } = await supabase.rpc('list_public_reviews',
    { experience_id: experienceId, ...(cursor ? { cursor } : {}), limit });
  if (error) throw error;
  const wire = data as Wire;
  const average = wire.average == null ? null : Number(wire.average);
  return {
    average: average !== null && Number.isFinite(average) ? average : null,
    count: wire.count,
    items: (wire.items ?? []).map(i => ({ id: i.id, stars: i.stars, tags: i.tags ?? [], comment: i.comment, publishedAt: i.published_at,
      isMine: i.is_mine, name: i.author_name, initials: i.author_initials ?? '' })),
    nextCursor: wire.next_cursor ?? null,
  };
}

export type PublishedReview = { reviewId: string; state: 'published' | 'hidden' | 'retracted' | 'expired'; expiresAt: string };

/** Publishes the caller's review of an outing they attended. Called by the album composer (M1) after an explicit
 * "Post a public review"; `consent` must be true. The same `clientKey` with the same content returns the original
 * review, so a retry after a lost reply is safe. Generate the key once per composer session. */
export async function publishReview(input: { planId: string; stars: number; tags: string[]; comment: string | null; consent: boolean; clientKey: string }): Promise<PublishedReview> {
  const { data, error } = await supabase.rpc('publish_review', {
    plan_id: input.planId, stars: input.stars, tags: input.tags, comment: input.comment?.trim() || null,
    consent: input.consent, client_key: input.clientKey,
  });
  if (error) throw error;
  const row = data as { review_id: string; state: PublishedReview['state']; expires_at: string };
  return { reviewId: row.review_id, state: row.state, expiresAt: row.expires_at };
}

/** Author only. Retracting again is a no-op. A retracted outing cannot be reviewed again. */
export async function retractReview(reviewId: string): Promise<void> {
  const { error } = await supabase.rpc('retract_review', { review_id: reviewId });
  if (error) throw error;
}

const REVIEW_ERRORS: Record<string, string> = {
  consent_required: 'Confirm that you want this review to be public.',
  not_attended: 'Only people who said they went can review an outing.',
  already_reviewed: 'You already reviewed this outing.',
  client_key_conflict: 'This review changed after it was sent. Start again.',
  comment_too_long: `Use ${REVIEW_COMMENT_MAX} characters or fewer.`,
  invalid_stars: 'Pick 1 to 5 stars.',
  invalid_tags: 'Pick tags from the list.',
  no_access: 'This review is already gone.',
};
export const reviewFailed = (error: unknown, fallback = 'Couldn’t send your review. What you wrote is still here.') => {
  const text = String((error as { message?: unknown } | null)?.message ?? '');
  const known = Object.keys(REVIEW_ERRORS).find(code => text.includes(code));
  return known ? REVIEW_ERRORS[known] : fallback;
};

/** "5 out of 5 stars", for the label that stands in for the star glyphs. */
export const starsLabel = (stars: number) => `${stars} out of 5 stars`;
