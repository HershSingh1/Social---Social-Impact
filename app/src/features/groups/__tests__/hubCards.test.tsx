// 4223:5367 Rate your last plan and 4192:3524 Memories on the group hub.
import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { MemoriesList } from '../MemoriesList';
import { RateLastPlan } from '../RateLastPlan';

let mockHistory: { data: unknown; error: unknown };
jest.mock('../../../lib/supabase', () => ({ supabase: { rpc: async () => mockHistory } }));

const row = (id: string, name: string, start: string, extra: object = {}) =>
  ({ plan_id: id, activity_name: name, start_at: start, cancelled: false, organizer_status: 'happened', you_went: true, counts_as_outing: true, ...extra });
const wrap = (node: React.ReactNode) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>;

beforeEach(() => { mockHistory = { data: [], error: null }; });

test('Rate your last plan shows the newest plan you went to and opens its album', async () => {
  mockHistory = { data: [row('p0', 'Skipped plan', '2026-11-10T20:00:00Z', { you_went: false }), row('p1', 'Bowling at Pinstack', '2026-11-01T20:00:00Z')], error: null };
  const onOpenAlbum = jest.fn();
  await render(wrap(<RateLastPlan groupId="g1" onOpenAlbum={onOpenAlbum} />));
  const card = await screen.findByRole('button', { name: 'Rate Bowling at Pinstack, Nov 1. Opens the album' });
  expect(screen.getByText('Rate your last plan')).toBeTruthy();
  await act(async () => fireEvent.press(card));
  expect(onOpenAlbum).toHaveBeenCalledWith('p1');
});

test('Rate your last plan is absent when you went to nothing', async () => {
  mockHistory = { data: [row('p0', 'Skipped plan', '2026-11-10T20:00:00Z', { you_went: false })], error: null };
  await render(wrap(<RateLastPlan groupId="g1" onOpenAlbum={() => {}} />));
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
