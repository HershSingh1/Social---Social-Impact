import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { PublicReviews, reviewerName } from '../PublicReviews';
import { reviewsKey } from '../reviews';

type Result = { data: unknown; error: { message: string } | null };
const mockRpc = jest.fn<(fn: string, args: Record<string, unknown>) => Promise<Result>>();
jest.mock('../../../lib/supabase', () => ({ supabase: { rpc: (fn: string, args: Record<string, unknown>) => mockRpc(fn, args) } }));

const item = (over: Record<string, unknown> = {}) => ({ id: 'r1', stars: 5, tags: [], comment: null, published_at: '2026-12-02T10:00:00Z',
  is_mine: false, author_name: null, author_initials: 'MK', ...over });
const reply = (items: unknown[], over: Record<string, unknown> = {}) => ({ error: null, data: { average: 4.5, count: items.length, items, next_cursor: null, ...over } });
const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const show = async (queryClient = client()) => render(<QueryClientProvider client={queryClient}><PublicReviews experienceId="e1" /></QueryClientProvider>);

beforeEach(() => { mockRpc.mockReset(); });

test('ready: the header shows the rating and count, and each row shows the name, quote and stars', async () => {
  mockRpc.mockResolvedValue(reply([
    item({ id: 'r1', stars: 5, comment: 'Go early, the food trucks sell out.', author_name: 'Maya Kim' }),
    item({ id: 'r2', stars: 3, comment: null, tags: ['Too far', 'Bad timing'], author_initials: 'PN' }),
  ], { average: 4, count: 2 }));
  await show();
  expect(await screen.findByText('4.0★ (2)')).toBeTruthy();
  expect(screen.getByText('Reviews · last 4 weeks')).toBeTruthy();
  expect(screen.getByText('Maya Kim')).toBeTruthy();
  expect(screen.getByText('“Go early, the food trucks sell out.”')).toBeTruthy();
  expect(screen.getByLabelText('Maya Kim, 5 out of 5 stars, “Go early, the food trucks sell out.”')).toBeTruthy();
  expect(screen.getByLabelText('PN, 3 out of 5 stars. Too far, Bad timing')).toBeTruthy();
  expect(screen.getByText('Too far · Bad timing')).toBeTruthy();
  expect(screen.getByLabelText('Rated 4.0 out of 5 from 2 reviews')).toBeTruthy();
});

test('a large count is compact: 2.1k reviews at 4.5', async () => {
  mockRpc.mockResolvedValue(reply([item()], { average: 4.5, count: 2100 }));
  await show();
  expect(await screen.findByText('4.5★ (2.1k)')).toBeTruthy();
});

test('empty: an honest empty section with no rating, never 0★', async () => {
  mockRpc.mockResolvedValue(reply([], { average: null, count: 0 }));
  await show();
  expect(await screen.findByText('No reviews yet')).toBeTruthy();
  expect(screen.queryByText(/★/)).toBeNull();
  expect(screen.queryByText(/0\.0/)).toBeNull();
  expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull();
});

test('loading shows a labelled busy state', async () => {
  mockRpc.mockReturnValue(new Promise(() => undefined));
  await show();
  expect(screen.getByLabelText('Loading reviews…')).toBeTruthy();
});

test('error with nothing loaded offers Try again, which reloads', async () => {
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'down' } });
  await show();
  expect(await screen.findByText('Couldn’t load reviews.')).toBeTruthy();
  mockRpc.mockResolvedValueOnce(reply([item({ comment: 'Nice' })], { average: 5, count: 1 }));
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Try again' })));
  expect(await screen.findByText('“Nice”')).toBeTruthy();
});

test('a failed refresh keeps the reviews on screen and offers Try again', async () => {
  const queryClient = client();
  mockRpc.mockResolvedValueOnce(reply([item({ comment: 'Nice' })], { average: 5, count: 1 }));
  await show(queryClient);
  await screen.findByText('“Nice”');
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'down' } });
  await act(async () => { await queryClient.refetchQueries({ queryKey: reviewsKey('e1') }); });
  expect(await screen.findByText('Couldn’t refresh reviews')).toBeTruthy();
  expect(screen.getByText('“Nice”')).toBeTruthy();
  mockRpc.mockResolvedValueOnce(reply([item({ comment: 'Nice' }), item({ id: 'r2', comment: 'Newer' })], { average: 5, count: 2 }));
  await act(async () => fireEvent.press(screen.getByRole('button', { name: /Try again/ })));
  expect(await screen.findByText('“Newer”')).toBeTruthy();
  expect(screen.queryByText('Couldn’t refresh reviews')).toBeNull();
});

test('Show more loads the next page with the cursor and keeps the first page', async () => {
  const cursor = { published_at: '2026-12-01T10:00:00Z', id: 'r1' };
  mockRpc.mockResolvedValueOnce(reply([item({ id: 'r1', comment: 'First' })], { average: 4, count: 2, next_cursor: cursor }));
  await show();
  await screen.findByText('“First”');
  mockRpc.mockResolvedValueOnce(reply([item({ id: 'r2', comment: 'Second' })], { average: 4, count: 2 }));
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Show more reviews' })));
  expect(await screen.findByText('“Second”')).toBeTruthy();
  expect(screen.getByText('“First”')).toBeTruthy();
  expect(mockRpc).toHaveBeenLastCalledWith('list_public_reviews', { experience_id: 'e1', cursor, limit: 20 });
  expect(screen.queryByRole('button', { name: 'Show more reviews' })).toBeNull();
});

test('only the reader\'s own review offers a retract; confirming it calls the RPC and reloads without it', async () => {
  mockRpc.mockResolvedValueOnce(reply([
    item({ id: 'mine', is_mine: true, author_initials: 'JD', comment: 'Mine' }),
    item({ id: 'theirs', comment: 'Theirs' }),
  ], { average: 4, count: 2 }));
  await show();
  await screen.findByText('“Mine”');
  expect(screen.getByText('You')).toBeTruthy();
  expect(screen.getAllByRole('button', { name: 'Remove my review' })).toHaveLength(1);
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Remove my review' })));
  expect(screen.getByText('Remove your review?')).toBeTruthy();
  expect(mockRpc).toHaveBeenCalledTimes(1);
  mockRpc.mockResolvedValueOnce({ data: null, error: null });
  mockRpc.mockResolvedValueOnce(reply([item({ id: 'theirs', comment: 'Theirs' })], { average: 5, count: 1 }));
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Remove review' })));
  expect(mockRpc).toHaveBeenCalledWith('retract_review', { review_id: 'mine' });
  await waitFor(() => expect(screen.queryByText('“Mine”')).toBeNull());
  expect(screen.getByText('5.0★ (1)')).toBeTruthy();
});

test('a failed retract says so, keeps the sheet and the review', async () => {
  mockRpc.mockResolvedValueOnce(reply([item({ id: 'mine', is_mine: true, comment: 'Mine' })], { average: 5, count: 1 }));
  await show();
  await screen.findByText('“Mine”');
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Remove my review' })));
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'network down' } });
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Remove review' })));
  expect(await screen.findByText('Couldn’t remove it. Try again.')).toBeTruthy();
  expect(screen.getByText('“Mine”')).toBeTruthy();
});

test('reviewerName: you, then the full name for a group mate, then initials alone', () => {
  expect(reviewerName({ isMine: true, name: 'Jordan Diaz', initials: 'JD' })).toBe('You');
  expect(reviewerName({ isMine: false, name: 'Maya Kim', initials: 'MK' })).toBe('Maya Kim');
  expect(reviewerName({ isMine: false, name: null, initials: 'MK' })).toBe('MK');
  expect(reviewerName({ isMine: false, name: null, initials: '' })).toBe('Guest');
});
