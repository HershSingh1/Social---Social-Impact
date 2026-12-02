import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as Location from 'expo-location';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { groupLocationKey, locationShareMessage, LocationShareError, myLocationSharesKey } from '../../groups/api';
import { myGroupsKey } from '../../groups/overview';
import { GroupLocationSheet, LOCATION_DENIED } from '../GroupLocationSheet';
import { GroupPinsStatus } from '../GroupPins';
import { locationSummary } from '../groupLocation';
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
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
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

const status = async (view: object | null) => {
  const queryClient = client();
  mockRpc.mockReturnValue(new Promise(() => {}));
  if (view) queryClient.setQueryData(groupLocationKey('g1'), view);
  await show(<GroupPinsStatus groupId="g1" groupName="Friday Crew" />, queryClient);
};

test('Map status Loading: no pins yet, said in words', async () => {
  await status(null);
  expect(screen.getByText('Loading shared locations…')).toBeTruthy();
});

test('Map status Empty and Ready: nobody sharing, then a count with the midpoint rule', async () => {
  await status({ pins: [], sharingCount: 0, minSharers: 3, midpoint: null });
  expect(screen.getByText('Nobody is sharing a location with Friday Crew yet.')).toBeTruthy();
});

test('Map status Ready: under the minimum the midpoint is explained, not drawn', async () => {
  await status({ pins: [], sharingCount: 2, minSharers: 3, midpoint: null });
  expect(screen.getByText('2 people are sharing. The midpoint shows once 3 people share.')).toBeTruthy();
});

test('Map status: a failed first load offers Try again', async () => {
  mockRpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
  await show(<GroupPinsStatus groupId="g1" groupName="Friday Crew" />, client());
  expect(await screen.findByText('Couldn’t load shared locations.')).toBeTruthy();
  mockRpc.mockResolvedValue({ data: { pins: [], sharing_count: 0, min_sharers: 3, midpoint: null }, error: null });
  await act(async () => { fireEvent.press(screen.getByRole('button', { name: 'Try again' })); });
  expect(screen.getByText('Nobody is sharing a location with Friday Crew yet.')).toBeTruthy();
});

test('Switching groups shows the new group, never the previous group’s pins', async () => {
  const queryClient = client();
  queryClient.setQueryData(groupLocationKey('g1'), { pins: [{ initial: 'M', latitude: 30.27, longitude: -97.74, mine: false }], sharingCount: 1, minSharers: 3, midpoint: null });
  mockRpc.mockReturnValue(new Promise(() => {}));
  await show(<GroupPinsStatus groupId="g2" groupName="Climbers" />, queryClient);
  expect(screen.getByText('Loading shared locations…')).toBeTruthy();
  expect(screen.queryByText(/is sharing/)).toBeNull();
});

test('summary and interested lines never name anyone but a friend', () => {
  expect(locationSummary('Crew', { sharingCount: 1, minSharers: 3, midpoint: null })).toBe('1 person is sharing. The midpoint shows once 3 people share.');
  expect(locationSummary('Crew', { sharingCount: 3, minSharers: 3, midpoint: {} })).toBe('3 people are sharing. Midpoint shown.');
  const roster = { total: 4, mine: true, friends: [{ userId: 'u', name: 'Maya Kim', initials: 'MK' }], othersCount: 2, othersInitials: [] };
  expect(interestedLine(roster)).toBe('Maya and 2 others interested');
  expect(interestedLine({ ...roster, friends: [], total: 3 })).toBe('2 interested');
  expect(interestedLine({ ...roster, friends: [], total: 1 })).toBe('You’re interested');
  expect(interestedLine({ ...roster, friends: [], total: 0, mine: false })).toBe('Nobody is interested yet');
});
