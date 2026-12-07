import { beforeEach, expect, jest, test } from '@jest/globals';
import { fetchReviewsPage, publishReview, retractReview, reviewFailed } from '../reviews';

type Result = { data: unknown; error: { message: string } | null };
const mockRpc = jest.fn<(fn: string, args: Record<string, unknown>) => Promise<Result>>();
jest.mock('../../../lib/supabase', () => ({ supabase: { rpc: (fn: string, args: Record<string, unknown>) => mockRpc(fn, args) } }));

beforeEach(() => { mockRpc.mockReset(); });

test('fetchReviewsPage maps the wire shape and sends no cursor on the first page', async () => {
  mockRpc.mockResolvedValue({ error: null, data: { average: '4.5', count: 12, next_cursor: { published_at: '2026-12-01T10:00:00Z', id: 'r2' }, items: [
    { id: 'r1', stars: 5, tags: null, comment: 'Go early', published_at: '2026-12-02T10:00:00Z', is_mine: true, author_name: null, author_initials: null },
    { id: 'r2', stars: 3, tags: ['Too far'], comment: null, published_at: '2026-12-01T10:00:00Z', is_mine: false, author_name: 'Maya Kim', author_initials: 'MK' },
  ] } });
  const page = await fetchReviewsPage('e1', null);
  expect(mockRpc).toHaveBeenCalledWith('list_public_reviews', { experience_id: 'e1', limit: 20 });
  expect(page.average).toBe(4.5);
  expect(page.count).toBe(12);
  expect(page.nextCursor).toEqual({ published_at: '2026-12-01T10:00:00Z', id: 'r2' });
  expect(page.items[0]).toEqual({ id: 'r1', stars: 5, tags: [], comment: 'Go early', publishedAt: '2026-12-02T10:00:00Z', isMine: true, name: null, initials: '' });
  expect(page.items[1]).toMatchObject({ name: 'Maya Kim', initials: 'MK', tags: ['Too far'] });
});

test('fetchReviewsPage passes the cursor back and treats no reviews as a null average', async () => {
  mockRpc.mockResolvedValue({ error: null, data: { average: null, count: 0, items: [], next_cursor: null } });
  const cursor = { published_at: '2026-12-01T10:00:00Z', id: 'r2' };
  const page = await fetchReviewsPage('e1', cursor, 5);
  expect(mockRpc).toHaveBeenCalledWith('list_public_reviews', { experience_id: 'e1', cursor, limit: 5 });
  expect(page).toEqual({ average: null, count: 0, items: [], nextCursor: null });
});

test('fetchReviewsPage throws the server error so the section can show Try again', async () => {
  mockRpc.mockResolvedValue({ data: null, error: { message: 'down' } });
  await expect(fetchReviewsPage('e1', null)).rejects.toEqual({ message: 'down' });
});

test('publishReview sends consent and the client key, trims the comment and maps the answer', async () => {
  mockRpc.mockResolvedValue({ error: null, data: { review_id: 'r9', state: 'published', expires_at: '2026-12-30T10:00:00Z' } });
  const result = await publishReview({ planId: 'p1', stars: 4, tags: ['Too far'], comment: '  Fun  ', consent: true, clientKey: 'k1' });
  expect(mockRpc).toHaveBeenCalledWith('publish_review', { plan_id: 'p1', stars: 4, tags: ['Too far'], comment: 'Fun', consent: true, client_key: 'k1' });
  expect(result).toEqual({ reviewId: 'r9', state: 'published', expiresAt: '2026-12-30T10:00:00Z' });
});

test('publishReview sends a blank comment as none', async () => {
  mockRpc.mockResolvedValue({ error: null, data: { review_id: 'r9', state: 'published', expires_at: 'x' } });
  await publishReview({ planId: 'p1', stars: 4, tags: [], comment: '   ', consent: true, clientKey: 'k1' });
  expect(mockRpc).toHaveBeenCalledWith('publish_review', expect.objectContaining({ comment: null }));
});

test('retractReview calls the RPC with the review id and throws on error', async () => {
  mockRpc.mockResolvedValueOnce({ data: null, error: null });
  await retractReview('r1');
  expect(mockRpc).toHaveBeenCalledWith('retract_review', { review_id: 'r1' });
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'no_access' } });
  await expect(retractReview('r1')).rejects.toEqual({ message: 'no_access' });
});

test('reviewFailed names the known server codes and keeps a calm fallback', () => {
  expect(reviewFailed({ message: 'not_attended' })).toBe('Only people who said they went can review an outing.');
  expect(reviewFailed({ message: 'already_reviewed' })).toBe('You already reviewed this outing.');
  expect(reviewFailed({ message: 'consent_required' })).toBe('Confirm that you want this review to be public.');
  expect(reviewFailed({ message: 'boom' })).toBe('Couldn’t send your review. What you wrote is still here.');
  expect(reviewFailed(null, 'Couldn’t remove it. Try again.')).toBe('Couldn’t remove it. Try again.');
});
