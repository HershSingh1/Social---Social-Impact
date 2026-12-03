// 4223:5367 Rate your last plan and 4192:3524 Memories on the group hub.
import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { MemoriesList } from '../MemoriesList';
import { RateLastPlan } from '../RateLastPlan';

let mockHistory: { data: unknown; error: unknown };
jest.mock('../../../lib/supabase', () => {
  const builder: Record<string, unknown> = {};
  for (const m of ['select', 'eq']) builder[m] = () => builder;
  builder.maybeSingle = async () => mockMine;
  return { supabase: {
    rpc: async (fn: string, args: Record<string, unknown>) => { calls.push([fn, args]); return fn === 'group_history' ? mockHistory : { data: null, error: null }; },
    from: () => builder,
  } };
});

const row = (id: string, name: string, start: string, extra: object = {}) =>
  ({ plan_id: id, activity_name: name, start_at: start, cancelled: false, organizer_status: 'happened', you_went: true, counts_as_outing: true, ...extra });
const wrap = (node: React.ReactNode) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>;

beforeEach(() => { mockHistory = { data: [], error: null }; calls.length = 0; mockMine = { data: null, error: null }; });

const calls: [string, Record<string, unknown>][] = [];
let mockMine: { data: unknown; error: unknown };

test('Rate your last plan shows the newest plan you went to; tapping a star saves it privately, keeping your other answers', async () => {
  mockHistory = { data: [row('p0', 'Skipped plan', '2026-11-10T20:00:00Z', { you_went: false }), row('p1', 'Bowling at Pinstack', '2026-11-01T20:00:00Z')], error: null };
  mockMine = { data: { rating: 'maybe', tags: ['Too far'], reason: 'ok', shared: true, stars: null }, error: null };
  await render(wrap(<RateLastPlan groupId="g1" userId="u1" />));
  expect(await screen.findByText('Bowling at Pinstack · Nov 1')).toBeTruthy();
  expect(screen.getByText('Rate your last plan')).toBeTruthy();
  mockMine = { data: { rating: 'maybe', tags: ['Too far'], reason: 'ok', shared: true, stars: 4 }, error: null };
  await act(async () => fireEvent.press(screen.getByRole('radio', { name: '4 stars' })));
  expect(calls).toContainEqual(['set_feedback', { plan_id: 'p1', rating: 'maybe', tags: ['Too far'], reason: 'ok', shared: true, stars: 4 }]);
  expect(await screen.findByText('Saved. Only you can see it.')).toBeTruthy();
  expect(screen.getByRole('radio', { name: '4 stars' }).props.accessibilityState.checked).toBe(true);
});

test('a first rating sends no existing answer, so the server picks the one that matches the stars', async () => {
  mockHistory = { data: [row('p1', 'Bowling at Pinstack', '2026-11-01T20:00:00Z')], error: null };
  mockMine = { data: null, error: null };
  await render(wrap(<RateLastPlan groupId="g1" userId="u1" />));
  await act(async () => fireEvent.press(await screen.findByRole('radio', { name: '2 stars' })));
  expect(calls).toContainEqual(['set_feedback', { plan_id: 'p1', rating: null, tags: [], reason: null, shared: false, stars: 2 }]);
});

test('Make public opens the review composer at the same stars; nothing is posted until consent', async () => {
  mockHistory = { data: [row('p1', 'Bowling at Pinstack', '2026-11-01T20:00:00Z')], error: null };
  mockMine = { data: { rating: 'would_do_again', tags: [], reason: '', shared: false, stars: 5 }, error: null };
  await render(wrap(<RateLastPlan groupId="g1" userId="u1" />));
  await act(async () => fireEvent.press(await screen.findByRole('button', { name: 'Make your rating of Bowling at Pinstack public' })));
  expect(screen.getByText('Review Bowling at Pinstack')).toBeTruthy();
  expect(screen.getByRole('checkbox', { name: '5 stars' }).props.accessibilityState.checked).toBe(true);
  expect(calls.some(([fn]) => fn === 'publish_review')).toBe(false);
});

test('Rate your last plan is absent when you went to nothing', async () => {
  mockHistory = { data: [row('p0', 'Skipped plan', '2026-11-10T20:00:00Z', { you_went: false })], error: null };
  await render(wrap(<RateLastPlan groupId="g1" userId="u1" />));
  await act(async () => {});
  expect(screen.queryByText('Rate your last plan')).toBeNull();
});

test('Memories lists past plans with their date, leaves out cancelled ones, and opens the album', async () => {
  mockHistory = { data: [row('p1', 'Bowling at Pinstack', '2026-11-01T20:00:00Z'), row('p2', 'Called off', '2026-10-01T20:00:00Z', { cancelled: true })], error: null };
  const onOpenAlbum = jest.fn();
  await render(wrap(<MemoriesList groupId="g1" onOpenAlbum={onOpenAlbum} />));
  await act(async () => fireEvent.press(await screen.findByRole('button', { name: 'Bowling at Pinstack, Nov 1. Open album' })));
  expect(onOpenAlbum).toHaveBeenCalledWith('p1');
  expect(screen.queryByText('Called off')).toBeNull();
});

test('Memories: empty and error states', async () => {
  await render(wrap(<MemoriesList groupId="g1" onOpenAlbum={() => {}} />));
  expect(await screen.findByText('No past plans yet')).toBeTruthy();
});

test('Memories: a failed load offers Try again', async () => {
  mockHistory = { data: null, error: new Error('offline') };
  await render(wrap(<MemoriesList groupId="g1" onOpenAlbum={() => {}} />));
  expect(await screen.findByText('Couldn’t load past plans.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
});
