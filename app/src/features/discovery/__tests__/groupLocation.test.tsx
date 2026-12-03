import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ClearCacheOnSignOut } from '../../auth/ClearCacheOnSignOut';
import { fetchMyLocationShares, groupLocationKey, locationShareMessage, LocationShareError, myLocationSharesKey } from '../../groups/api';
import { myGroupsKey } from '../../groups/overview';
import { GroupLocationSheet, LOCATION_DENIED, LocationOptIn } from '../GroupLocationSheet';
import { GroupPinMarkers, GroupPinsStatus } from '../GroupPins';
import { currentFix, FIX_TIMEOUT_MS, locationSummary } from '../groupLocation';
import { interestedLine } from '../interest';

const mockRpc = jest.fn<(name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>>();
jest.mock('../../../lib/supabase', () => ({ supabase: {
  rpc: (name: string, args: Record<string, unknown>) => mockRpc(name, args),
  from: () => mockFrom(),
} }));
const mockFrom = jest.fn<() => unknown>(() => { throw new Error('offline'); });
jest.mock('react-native-maps', () => ({ __esModule: true, default: 'MapView', Marker: 'Marker' }));
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: 30.267153, longitude: -97.743061 } })),
}));

const ME = 'me';
const GROUPS = [{ id: 'g1', name: 'Friday Crew' }, { id: 'g2', name: 'Climbers' }];
const permission = Location.requestForegroundPermissionsAsync as unknown as jest.Mock<() => Promise<{ status: string }>>;

function client(shares: { groupId: string; expiresAt: string }[] | null = [], groups: unknown = GROUPS) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 1 } } });
  if (groups) queryClient.setQueryData([...myGroupsKey, ME], groups);
  if (shares) queryClient.setQueryData([...myLocationSharesKey, ME], shares);
  return queryClient;
}
async function show(ui: ReactElement, queryClient: QueryClient) {
  await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider></SafeAreaProvider>);
}
const sheet = (queryClient: QueryClient) => show(<GroupLocationSheet visible onClose={() => {}} userId={ME} />, queryClient);
const toggle = (group: string) => screen.getByRole('switch', { name: `Share my approximate location with ${group}` });

beforeEach(() => { mockFrom.mockClear(); mockRpc.mockReset(); permission.mockReset(); mockRpc.mockResolvedValue({ data: null, error: null }); });

test('Ready: every group starts Off, in words, and the permission is not requested on open', async () => {
  await sheet(client());
  expect(screen.getAllByText('Not sharing')).toHaveLength(2);
  expect(toggle('Friday Crew').props.accessibilityState).toMatchObject({ checked: false });
  expect(permission).not.toHaveBeenCalled();
  expect(mockRpc).not.toHaveBeenCalled();
});

test('Loading shows while the groups load, with no toggles', async () => {
  // Every table read stays pending, so nothing has loaded yet.
  const pending: unknown = new Proxy(function () {}, { get: (_t, key) => (key === 'then' ? () => {} : () => pending), apply: () => pending });
  mockFrom.mockReturnValue(pending);
  await sheet(client(null, null));
  expect(screen.getByLabelText('Loading your groups…')).toBeTruthy();
  expect(screen.queryByRole('switch')).toBeNull();
});

test('Empty: no groups explains how to get one', async () => {
  await sheet(client([], []));
  expect(screen.getByText('No groups yet')).toBeTruthy();
});

test('Turning a group On asks the phone for location, then sends one fix for that group only', async () => {
  permission.mockResolvedValue({ status: 'granted' });
  await sheet(client());
  await act(async () => { fireEvent.press(toggle('Friday Crew')); });
  expect(permission).toHaveBeenCalledTimes(1);
  expect(mockRpc).toHaveBeenCalledWith('set_group_location', { group_id: 'g1', sharing: true, lat: 30.267153, lng: -97.743061 });
  expect(mockRpc).toHaveBeenCalledTimes(1);
});

test('Denied permission leaves sharing Off, says why under the row and sends nothing', async () => {
  permission.mockResolvedValue({ status: 'denied' });
  await sheet(client());
  await act(async () => { fireEvent.press(toggle('Friday Crew')); });
  expect(screen.getByText(LOCATION_DENIED)).toBeTruthy();
  expect(mockRpc).not.toHaveBeenCalled();
  expect(screen.getAllByText('Not sharing')).toHaveLength(2);
});

test('Sharing groups read "Sharing until"; turning one Off sends no position', async () => {
  await sheet(client([{ groupId: 'g1', expiresAt: '2026-12-03T22:00:00Z' }]));
  expect(screen.getByText('Sharing until 4:00 PM')).toBeTruthy();
  expect(toggle('Friday Crew').props.accessibilityState).toMatchObject({ checked: true });
  await act(async () => { fireEvent.press(toggle('Friday Crew')); });
  expect(permission).not.toHaveBeenCalled();
  expect(mockRpc).toHaveBeenCalledWith('set_group_location', { group_id: 'g1', sharing: false, lat: null, lng: null });
});

test('A failed change shows a message under the row and leaves the state as it was', async () => {
  permission.mockResolvedValue({ status: 'granted' });
  mockRpc.mockResolvedValue({ data: null, error: { message: 'too_many_updates' } });
  await sheet(client());
  await act(async () => { fireEvent.press(toggle('Friday Crew')); });
  expect(screen.getByText(locationShareMessage(new LocationShareError('too_many_updates')))).toBeTruthy();
  expect(screen.getAllByText('Not sharing')).toHaveLength(2);
});

test('A slow change cannot be double-tapped', async () => {
  permission.mockResolvedValue({ status: 'granted' });
  let finish: () => void = () => {};
  mockRpc.mockImplementation(() => new Promise(resolve => { finish = () => resolve({ data: null, error: null }); }));
  await sheet(client());
  await act(async () => { fireEvent.press(toggle('Friday Crew')); });
  await act(async () => { fireEvent.press(toggle('Climbers')); });
  expect(mockRpc).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Updating…')).toBeTruthy();
  await act(async () => { finish(); });
});

const READY = { state: 'ready', pins: [{ initial: 'M', latitude: 30.27, longitude: -97.74, mine: false }, { initial: 'A', latitude: 30.25, longitude: -97.71, mine: true }],
  minSharers: 3, midpoint: { latitude: 30.26, longitude: -97.72 } };
const onShare = jest.fn();
const status = async (view: object | null, queryClient = client()) => {
  mockRpc.mockReturnValue(new Promise(() => {}));
  if (view) queryClient.setQueryData(groupLocationKey(ME, 'g1'), view);
  await show(<GroupPinsStatus userId={ME} groupId="g1" groupName="Friday Crew" onShare={onShare} />, queryClient);
};

test('Map status Loading: no pins yet, said in words', async () => {
  await status(null);
  expect(screen.getByText('Loading shared locations…')).toBeTruthy();
});

test('Map status Empty: not sharing says how to see friends, with no head count', async () => {
  await status({ state: 'not_sharing', pins: [], minSharers: 3, midpoint: null });
  expect(screen.getByText('You’re not sharing with Friday Crew. Turn sharing on for this group to see friends’ approximate spots.')).toBeTruthy();
  onShare.mockReset();
  await act(async () => { fireEvent.press(screen.getByRole('button', { name: 'Share my location' })); });
  expect(onShare).toHaveBeenCalledTimes(1);
});

test('Map status: too few sharers is explained in words without a count', async () => {
  await status({ state: 'not_enough_sharers', pins: [], minSharers: 3, midpoint: null });
  expect(screen.getByText('Not enough people are sharing with Friday Crew yet. Friends’ spots show once 3 people, including you, share.')).toBeTruthy();
});

test('Map status Ready: says the midpoint is shown', async () => {
  await status(READY);
  expect(screen.getByText('Showing approximate spots of friends in Friday Crew who share. Midpoint shown.')).toBeTruthy();
});

test('Map status: a failed first load offers Try again', async () => {
  mockRpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
  await show(<GroupPinsStatus userId={ME} groupId="g1" groupName="Friday Crew" />, client());
  expect(await screen.findByText('Couldn’t load shared locations.')).toBeTruthy();
  mockRpc.mockResolvedValue({ data: { state: 'not_sharing', pins: [], min_sharers: 3, midpoint: null }, error: null });
  await act(async () => { fireEvent.press(screen.getByRole('button', { name: 'Try again' })); });
  expect(await screen.findByText(/You’re not sharing with Friday Crew/)).toBeTruthy();
});

test('A failed refresh keeps the pins that were on screen and offers Try again', async () => {
  const queryClient = client();
  mockRpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
  queryClient.setQueryData(groupLocationKey(ME, 'g1'), READY);
  await show(<><GroupPinMarkers userId={ME} groupId="g1" /><GroupPinsStatus userId={ME} groupId="g1" groupName="Friday Crew" /></>, queryClient);
  expect(await screen.findByText('Couldn’t refresh. Showing what was here before.')).toBeTruthy();
  expect(screen.getAllByLabelText(/approximate location/)).toHaveLength(2);
});

test('Switching groups shows the new group, never the previous group’s pins', async () => {
  const queryClient = client();
  queryClient.setQueryData(groupLocationKey(ME, 'g1'), READY);
  mockRpc.mockReturnValue(new Promise(() => {}));
  await show(<GroupPinsStatus userId={ME} groupId="g2" groupName="Climbers" />, queryClient);
  expect(screen.getByText('Loading shared locations…')).toBeTruthy();
  expect(screen.queryByText(/Midpoint shown/)).toBeNull();
});

test('The cache is scoped by user: another account never sees these pins', async () => {
  const queryClient = client();
  queryClient.setQueryData(groupLocationKey('someone-else', 'g1'), READY);
  mockRpc.mockReturnValue(new Promise(() => {}));
  await show(<GroupPinMarkers userId={ME} groupId="g1" />, queryClient);
  expect(screen.queryAllByLabelText(/approximate location/)).toHaveLength(0);
  expect(groupLocationKey('a', 'g')).not.toEqual(groupLocationKey('b', 'g'));
});

test('not_a_member drops the cached pins, shows Empty in words and stops polling', async () => {
  const queryClient = client();
  queryClient.setQueryData(groupLocationKey(ME, 'g1'), READY);
  mockRpc.mockResolvedValue({ data: null, error: { message: 'not_a_member' } });
  await show(<><GroupPinMarkers userId={ME} groupId="g1" /><GroupPinsStatus userId={ME} groupId="g1" groupName="Friday Crew" /></>, queryClient);
  expect(await screen.findByText('No shared locations')).toBeTruthy();
  expect(screen.getByText('You are no longer in Friday Crew, so there is nothing to show.')).toBeTruthy();
  expect(queryClient.getQueryData(groupLocationKey(ME, 'g1'))).toBeUndefined();
  expect(screen.queryAllByLabelText(/approximate location/)).toHaveLength(0);
  expect(screen.queryByLabelText('Group midpoint')).toBeNull();
  const calls = mockRpc.mock.calls.length;
  await act(async () => { await new Promise(resolve => { setTimeout(resolve, 50); }); });
  expect(mockRpc.mock.calls.length).toBe(calls);
});

test('Ready: friends and the midpoint are drawn as labelled markers, mine marked as mine', async () => {
  const queryClient = client();
  queryClient.setQueryData(groupLocationKey(ME, 'g1'), READY);
  mockRpc.mockReturnValue(new Promise(() => {}));
  await show(<GroupPinMarkers userId={ME} groupId="g1" />, queryClient);
  expect(screen.getByLabelText('Friend approximate location, M')).toBeTruthy();
  expect(screen.getByLabelText('Your approximate location, A')).toBeTruthy();
  expect(screen.getByLabelText('Group midpoint')).toBeTruthy();
});

test('Below the minimum no markers are drawn, and no group draws nothing', async () => {
  const queryClient = client();
  queryClient.setQueryData(groupLocationKey(ME, 'g1'), { state: 'not_enough_sharers', pins: [], minSharers: 3, midpoint: null });
  mockRpc.mockReturnValue(new Promise(() => {}));
  await show(<><GroupPinMarkers userId={ME} groupId="g1" /><GroupPinMarkers userId={ME} /></>, queryClient);
  expect(screen.queryAllByLabelText(/approximate location|midpoint/i)).toHaveLength(0);
});

test('A group the viewer never opted into is read once and not polled again', async () => {
  jest.useFakeTimers();
  try {
    mockRpc.mockResolvedValue({ data: { state: 'not_sharing', pins: [], min_sharers: 3, midpoint: null }, error: null });
    await show(<GroupPinsStatus userId={ME} groupId="g1" groupName="Friday Crew" />, client());
    await act(async () => { await jest.advanceTimersByTimeAsync(1); });
    expect(mockRpc).toHaveBeenCalledTimes(1);
    await act(async () => { await jest.advanceTimersByTimeAsync(180_000); });
    expect(mockRpc).toHaveBeenCalledTimes(1);
  } finally { jest.useRealTimers(); }
});

test('A group the viewer shares with is refreshed every minute', async () => {
  jest.useFakeTimers();
  try {
    mockRpc.mockResolvedValue({ data: { state: 'ready', pins: [], min_sharers: 3, midpoint: { lat: 30.26, lng: -97.72 } }, error: null });
    await show(<GroupPinsStatus userId={ME} groupId="g1" groupName="Friday Crew" />, client());
    await act(async () => { await jest.advanceTimersByTimeAsync(1); });
    expect(mockRpc).toHaveBeenCalledTimes(1);
    await act(async () => { await jest.advanceTimersByTimeAsync(60_000); });
    expect(mockRpc.mock.calls.length).toBeGreaterThanOrEqual(2);
  } finally { jest.useRealTimers(); }
});

test('fetchMyLocationShares maps rows to groups and expiry, and asks for no coordinates', async () => {
  const select = jest.fn<(columns: string) => Promise<{ data: unknown; error: null }>>(async () => ({ data: [{ group_id: 'g1', expires_at: '2026-12-03T22:00:00Z' }], error: null }));
  mockFrom.mockReturnValueOnce({ select });
  expect(await fetchMyLocationShares()).toEqual([{ groupId: 'g1', expiresAt: '2026-12-03T22:00:00Z' }]);
  expect(select).toHaveBeenCalledWith('group_id, expires_at');
  mockFrom.mockReturnValueOnce({ select: async () => ({ data: null, error: null }) });
  expect(await fetchMyLocationShares()).toEqual([]);
  mockFrom.mockReturnValueOnce({ select: async () => ({ data: null, error: new Error('offline') }) });
  await expect(fetchMyLocationShares()).rejects.toThrow('offline');
});

test('A position request that never answers gives up, so the row cannot sit on Updating… forever', async () => {
  jest.useFakeTimers();
  try {
    permission.mockResolvedValue({ status: 'granted' });
    (Location.getCurrentPositionAsync as unknown as jest.Mock<() => Promise<unknown>>).mockImplementationOnce(() => new Promise(() => {}));
    const pending = currentFix();
    await jest.advanceTimersByTimeAsync(FIX_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ status: 'unavailable' });
  } finally { jest.useRealTimers(); }
});

test('Signing out clears every cached answer', async () => {
  const queryClient = client();
  queryClient.setQueryData(groupLocationKey(ME, 'g1'), READY);
  const { rerender } = await render(<QueryClientProvider client={queryClient}><ClearCacheOnSignOut status="ready" /></QueryClientProvider>);
  expect(queryClient.getQueryData(groupLocationKey(ME, 'g1'))).toBeTruthy();
  await rerender(<QueryClientProvider client={queryClient}><ClearCacheOnSignOut status="signed-out" /></QueryClientProvider>);
  expect(queryClient.getQueryData(groupLocationKey(ME, 'g1'))).toBeUndefined();
});

test('summary and interested lines never name anyone but a friend', () => {
  expect(locationSummary('Crew', { state: 'not_enough_sharers', minSharers: 3 })).not.toMatch(/\d+ (person|people) (is|are) sharing/);
  const roster = { total: 4, mine: true, friends: [{ userId: 'u', name: 'Maya Kim', initials: 'MK' }], othersCount: 2, othersInitials: [] };
  expect(interestedLine(roster)).toBe('Maya and 2 others interested');
  expect(interestedLine({ ...roster, friends: [], total: 3 })).toBe('2 interested');
  expect(interestedLine({ ...roster, friends: [], total: 1 })).toBe('You’re interested');
  expect(interestedLine({ ...roster, friends: [], total: 0, mine: false })).toBe('Nobody is interested yet');
});

// 4171:472. The prompt remembers each group it asked about for the session, so each test uses its own group id.
const NOT_SHARING = { state: 'not_sharing', pins: [], minSharers: 3, midpoint: null };
const optIn = async (groupId: string, view: object) => {
  const queryClient = client();
  queryClient.setQueryData(groupLocationKey(ME, groupId), view);
  await show(<LocationOptIn userId={ME} groupId={groupId} groupName="Friday Crew" />, queryClient);
};

test('Opt-in: a group the viewer isn’t sharing with is asked about once, and Not now sends nothing', async () => {
  await optIn('opt-1', NOT_SHARING);
  expect(screen.getByText('Share your location with Friday Crew?')).toBeTruthy();
  expect(permission).not.toHaveBeenCalled();
  await act(async () => { fireEvent.press(screen.getByRole('button', { name: 'Not now' })); });
  expect(screen.queryByText('Share your location with Friday Crew?')).toBeNull();
  expect(mockRpc).not.toHaveBeenCalledWith('set_group_location', expect.anything());
  await cleanup();
  await optIn('opt-1', NOT_SHARING);
  expect(screen.queryByText('Share your location with Friday Crew?')).toBeNull();
});

test('Opt-in: Share approximate location asks the phone, sends one fix for that group and closes', async () => {
  permission.mockResolvedValue({ status: 'granted' });
  mockRpc.mockImplementation(async name => ({ error: null,
    data: name === 'group_location_pins' ? { state: 'not_enough_sharers', pins: [], min_sharers: 3, midpoint: null } : null }));
  await optIn('opt-2', NOT_SHARING);
  await act(async () => { fireEvent.press(screen.getByRole('button', { name: 'Share approximate location' })); });
  expect(mockRpc).toHaveBeenCalledWith('set_group_location', { group_id: 'opt-2', sharing: true, lat: 30.267153, lng: -97.743061 });
  await waitFor(() => expect(screen.queryByText('Share your location with Friday Crew?')).toBeNull());
});

test('Opt-in: denied permission says why and keeps the prompt open with nothing sent', async () => {
  permission.mockResolvedValue({ status: 'denied' });
  await optIn('opt-3', NOT_SHARING);
  await act(async () => { fireEvent.press(screen.getByRole('button', { name: 'Share approximate location' })); });
  expect(screen.getByText(LOCATION_DENIED)).toBeTruthy();
  expect(mockRpc).not.toHaveBeenCalledWith('set_group_location', expect.anything());
});

test('Opt-in: nobody is asked while already sharing', async () => {
  await optIn('opt-4', READY);
  expect(screen.queryByText(/Share your location with/)).toBeNull();
});

test('Map status: while sharing, the note offers the sharing settings', async () => {
  await status(READY);
  onShare.mockReset();
  await act(async () => { fireEvent.press(screen.getByRole('button', { name: 'Sharing settings' })); });
  expect(onShare).toHaveBeenCalledTimes(1);
});
