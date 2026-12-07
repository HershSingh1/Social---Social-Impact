import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { HostRow } from '../HostRow';
import OrganizerScreen from '../OrganizerScreen';
import { splitEvents, type OrganizerEvent } from '../organizer';

type Result = { data: unknown; error: { message: string } | null };
const mockRpc = jest.fn<(fn: string, args?: Record<string, unknown>) => Promise<Result>>();
jest.mock('../../../lib/supabase', () => ({ supabase: { rpc: (fn: string, args?: Record<string, unknown>) => mockRpc(fn, args) } }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: (href: unknown) => mockPush(href) }, useLocalSearchParams: () => ({ id: 'host-1' }) }));

const wrap = (node: ReactNode) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}>{node}</QueryClientProvider>;
const day = 86_400_000;
const event = (id: string, name: string, offsetDays: number, extra: Partial<OrganizerEvent> = {}): OrganizerEvent => ({
  id, name, category: 'Active', image_url: null, price_kind: 'free', price_min: 0, price_max: 0,
  starts_at: new Date(Date.now() + offsetDays * day).toISOString(), ...extra });

beforeEach(() => { jest.clearAllMocks(); });

test('events split into upcoming, soonest first, and past, most recent first', () => {
  const now = new Date();
  const { upcoming, past } = splitEvents([event('a', 'Old', -30), event('b', 'Recent', -2), event('c', 'Soon', 1), event('d', 'Later', 9),
    event('e', 'Undated', 0, { starts_at: null })], now);
  expect(upcoming.map(e => e.name)).toEqual(['Soon', 'Later', 'Undated']);
  expect(past.map(e => e.name)).toEqual(['Recent', 'Old']);
});

test('the organizer page shows the host, upcoming and past events, and opens an event', async () => {
  mockRpc.mockResolvedValue({ data: { id: 'host-1', display_name: 'Ann Author', events: [event('p1', 'Fall Kickoff Fair', -40), event('u1', 'Climbing Club Intro Night', 3, { price_kind: 'exact', price_min: 12, price_max: 12 })] }, error: null });
  await render(wrap(<OrganizerScreen />));
  expect(await screen.findByText('Ann Author')).toBeTruthy();
  expect(mockRpc).toHaveBeenCalledWith('get_organizer', { host: 'host-1' });
  expect(screen.getByText('Personal events')).toBeTruthy();
  expect(screen.queryByText(/Verified organization/)).toBeNull();
  expect(screen.getByText('Upcoming · 1')).toBeTruthy();
  expect(screen.getByText('Past · 1')).toBeTruthy();
  expect(screen.getByText(/\$12/)).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: /^Climbing Club Intro Night/ })));
  expect(mockPush).toHaveBeenCalledWith('/experience/u1');
});

test('a host with only past events says nothing is coming up', async () => {
  mockRpc.mockResolvedValue({ data: { id: 'host-1', display_name: 'Ann Author', events: [event('p1', 'Fall Kickoff Fair', -40)] }, error: null });
  await render(wrap(<OrganizerScreen />));
  expect(await screen.findByText('No upcoming events')).toBeTruthy();
  expect(screen.getByText('Past · 1')).toBeTruthy();
});

test('someone with no published events gets an honest empty page', async () => {
  mockRpc.mockResolvedValue({ data: null, error: { message: 'organizer_not_found' } });
  await render(wrap(<OrganizerScreen />));
  expect(await screen.findByText('No events here')).toBeTruthy();
});

test('a failed load offers Try again and then shows the page', async () => {
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'network' } });
  await render(wrap(<OrganizerScreen />));
  expect(await screen.findByText('Couldn’t load this organizer')).toBeTruthy();
  mockRpc.mockResolvedValueOnce({ data: { id: 'host-1', display_name: 'Ann Author', events: [event('u1', 'Night Market', 2)] }, error: null });
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Try again' })));
  expect(await screen.findByText('Ann Author')).toBeTruthy();
});

test('event detail names the host and links to their page', async () => {
  mockRpc.mockResolvedValue({ data: { id: 'host-1', display_name: 'Ann Author', events: [event('u1', 'Night Market', 2)] }, error: null });
  await render(wrap(<HostRow hostId="host-1" />));
  expect(await screen.findByText('Hosted by Ann Author')).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'See events by Ann Author' })));
  expect(mockPush).toHaveBeenCalledWith('/organizer/host-1');
});
