// Figma 4322:7779 (4.1 Discover · parity): the "Picked for you" header, the friend line under a row and the chips.
import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Chip } from '../../../ui';
import { FeedRow, FeedSectionHeader } from '../Feed';
import type { Experience } from '../useExperiences';

type Result = { data: unknown; error: { message: string } | null };
const mockRpc = jest.fn<(fn: string, args?: Record<string, unknown>) => Promise<Result>>();
jest.mock('../../../lib/supabase', () => ({ supabase: { rpc: (fn: string, args?: Record<string, unknown>) => mockRpc(fn, args) } }));

const item = { id: 'e1', name: 'Eastside Night Market', category: 'Markets', description: '', lat: null, lng: null, area: null, image_url: null,
  timing_kind: 'fixed', hours_text: null, booking_required: null, price_kind: 'free', price_min: null, price_max: null } as unknown as Experience;
const origin = { kind: 'city', city: { label: 'Austin, TX', lat: 30.27, lng: -97.74 } } as never;
const wrap = (node: ReactNode) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>;

beforeEach(() => { mockRpc.mockReset(); });

test('the section header shows See all only when it can act', async () => {
  const onSeeAll = jest.fn();
  const { rerender } = await render(<FeedSectionHeader title="Picked for you" onSeeAll={onSeeAll} />);
  expect(screen.getByRole('header', { name: 'Picked for you' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('link', { name: 'See all picked for you' }));
  expect(onSeeAll).toHaveBeenCalledTimes(1);
  await rerender(<FeedSectionHeader title="Picked for you" />);
  expect(screen.queryByRole('link')).toBeNull();
});

test('a row names the friend who is interested', async () => {
  mockRpc.mockResolvedValue({ data: { total: 24, mine: false, friends: [{ user_id: 'u1', name: 'Maya Kim', initials: 'MK' }], others_count: 23, others_initials: ['J'] }, error: null });
  await render(wrap(<FeedRow item={item} origin={origin} saved={false} selected={false} onOpen={() => undefined} />));
  expect(await screen.findByText('Maya +23 interested')).toBeTruthy();
});

test('a row with no friend shows no friend line', async () => {
  mockRpc.mockResolvedValue({ data: { total: 5, mine: false, friends: [], others_count: 5, others_initials: [] }, error: null });
  await render(wrap(<FeedRow item={item} origin={origin} saved={false} selected={false} onOpen={() => undefined} />));
  expect(await screen.findByRole('button', { name: 'Eastside Night Market' })).toBeTruthy();
  expect(screen.queryByText(/interested|saved this/)).toBeNull();
});

test('a selected chip reports checked and shows no check mark', async () => {
  await render(<Chip label="Music" selected onPress={() => undefined} />);
  expect(screen.getByRole('checkbox', { name: 'Music' }).props.accessibilityState.checked).toBe(true);
  expect(screen.getByText('Music')).toBeTruthy();
  expect(screen.queryByText(/✓/)).toBeNull();
});
