import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { EMPTY_EVENT, eventPayload } from '../eventDraft';
import PublishScreen from '../PublishScreen';

type Result = { data: unknown; error: { message: string; details?: string } | null };
const mockRpc = jest.fn<(fn: string, args?: Record<string, unknown>) => Promise<Result>>();
let mockRows: unknown[] = [];
function mockBuilder(table: string) {
  const value: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'order']) value[method] = () => value;
  value.maybeSingle = async () => ({ data: table === 'profiles' ? { display_name: 'Ann Author' } : null, error: null });
  value.then = (resolve: (result: Result) => unknown) => Promise.resolve({ data: mockRows, error: null }).then(resolve);
  return value;
}
jest.mock('../../../lib/supabase', () => ({ supabase: { rpc: (fn: string, args?: Record<string, unknown>) => mockRpc(fn, args), from: (table: string) => mockBuilder(table) } }));
let mockKey = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `key-${++mockKey}` }));
let mockSession: { user: { id: string } } | null = { user: { id: 'me' } };
jest.mock('../../auth', () => ({ useAuth: () => ({ session: mockSession }) }));
const mockBack = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({ router: { back: () => mockBack(), push: jest.fn() }, useLocalSearchParams: () => mockParams }));
jest.mock('expo-location', () => ({ requestForegroundPermissionsAsync: async () => ({ status: 'denied' }), geocodeAsync: async () => [], reverseGeocodeAsync: async () => [],
  getCurrentPositionAsync: async () => ({ coords: { latitude: 30, longitude: -97 } }) }));
// The wheel stands in as a button that picks a start ten days out.
jest.mock('@react-native-community/datetimepicker', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories can't use import
  const { Pressable } = require('react-native');
  const pick = () => new Date(Date.now() + 10 * 86_400_000);
  const Picker = (props: { mode: string; onChange: (event: unknown, date: Date) => void }) =>
    <Pressable accessibilityRole="button" accessibilityLabel={`wheel ${props.mode}`} onPress={() => props.onChange({ type: 'set' }, pick())} />;
  return { __esModule: true, default: Picker, DateTimePickerAndroid: { open: jest.fn() } };
});
const mockChoose = jest.fn<(userId: string) => Promise<string | null>>();
jest.mock('../../discovery/listingPhoto', () => ({ ...(jest.requireActual('../../discovery/listingPhoto') as object), chooseListingPhoto: (u: string) => mockChoose(u) }));

const wrap = (node: ReactNode) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}>{node}</QueryClientProvider>;
const tap = (name: string | RegExp) => act(async () => fireEvent.press(screen.getByRole('button', { name })));
const type = (label: string, text: string) => act(async () => fireEvent.changeText(screen.getByLabelText(label), text));
const description = 'Meet the club, try the beginner wall and get fitted for shoes.';

async function fillEverything() {
  await type('Event name', 'Climbing Club Intro Night');
  await type('Description', description);
  await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Active' })));
  await tap(/^Date, not set/);
  await tap('wheel date'); await tap('Done');
  await tap(/^Location, not set/);
  await type('Search places', 'Austin Bouldering');
  await tap(/^Use “Austin Bouldering”/);
}

beforeEach(() => {
  jest.clearAllMocks(); mockRows = []; mockParams = {}; mockSession = { user: { id: 'me' } };
  mockRpc.mockResolvedValue({ data: 'submission-1', error: null });
});

test('signing out while the screen is open renders nothing instead of crashing', async () => {
  const view = await render(wrap(<PublishScreen />));
  mockSession = null;
  await view.rerender(wrap(<PublishScreen />));
  expect(screen.queryByText('Publish event')).toBeNull();
});

test('the form leaves out organization posting, verification and open event groups', async () => {
  await render(wrap(<PublishScreen />));
  for (const text of ['Posting as', 'Verify organization', 'Create an open event group', 'Campus organization']) expect(screen.queryByText(text)).toBeNull();
  expect(screen.getByText('Publish event')).toBeTruthy();
});

test('Publish on an empty form shows each problem under its field and sends nothing', async () => {
  await render(wrap(<PublishScreen />));
  await type('Event name', 'Climbing Club Intro Night');
  await tap('Publish event');
  expect(screen.getByLabelText('Event name').props.value).toBe('Climbing Club Intro Night');
  expect(screen.getByText('Write at least 20 characters.')).toBeTruthy();
  expect(screen.getByText('Choose a category.')).toBeTruthy();
  expect(screen.getByText('Choose a date and time.')).toBeTruthy();
  expect(screen.getByText('Choose where it is.')).toBeTruthy();
  expect(mockRpc).not.toHaveBeenCalledWith('submit_event', expect.anything());
});

test('Preview shows the draft, and Publish from there sends that same draft as a personal event', async () => {
  await render(wrap(<PublishScreen />));
  await fillEverything();
  await tap('Preview');
  expect(screen.getByText('Climbing Club Intro Night')).toBeTruthy();
  expect(screen.getByText(description)).toBeTruthy();
  expect(screen.getByText('Hosted by Ann Author')).toBeTruthy();
  expect(screen.getByText('Austin Bouldering')).toBeTruthy();
  await tap('Publish event');
  expect(mockRpc).toHaveBeenCalledTimes(1);
  const [fn, args] = mockRpc.mock.calls[0];
  expect(fn).toBe('submit_event');
  expect(args).toEqual({ client_key: expect.stringMatching(/^key-/), payload: expect.any(Object) });
  const sent = (args as { payload: Record<string, unknown> }).payload;
  expect(sent).toMatchObject({ name: 'Climbing Club Intro Night', description, category: 'Active', address: 'Austin Bouldering', price_kind: 'free', timing_kind: 'fixed' });
  for (const key of ['host_id', 'added_by', 'origin', 'organization_id']) expect(sent).not.toHaveProperty(key);
  expect(screen.getByText('Submitted for review')).toBeTruthy();
  expect(screen.getByText('In review')).toBeTruthy();
});

test('tapping Publish twice sends once', async () => {
  let release: (value: Result) => void = () => undefined;
  mockRpc.mockImplementation(() => new Promise<Result>(resolve => { release = resolve; }));
  await render(wrap(<PublishScreen />));
  await fillEverything();
  const publish = screen.getByRole('button', { name: 'Publish event' });
  await act(async () => { fireEvent.press(publish); fireEvent.press(publish); });
  expect(mockRpc.mock.calls.filter(([fn]) => fn === 'submit_event')).toHaveLength(1);
  await act(async () => release({ data: 'submission-1', error: null }));
  expect(screen.getByText('Submitted for review')).toBeTruthy();
});

test('a server field error comes back under its field and keeps what was typed', async () => {
  mockRpc.mockResolvedValue({ data: null, error: { message: 'invalid_listing', details: '{"sessions":"no_such_time","name":"too_long"}' } });
  await render(wrap(<PublishScreen />));
  await fillEverything();
  await tap('Publish event');
  expect(screen.getByText('That time doesn’t exist on the clock that day. Pick another.')).toBeTruthy();
  expect(screen.getByText('This is too long.')).toBeTruthy();
  expect(screen.getByLabelText('Event name').props.value).toBe('Climbing Club Intro Night');
  expect(screen.queryByText('Submitted for review')).toBeNull();
});

test('a retry of the same draft reuses its key and an edited draft gets a new one', async () => {
  const keys: string[] = [];
  mockRpc.mockImplementation(async (_fn, args) => { keys.push(String(args?.client_key)); return { data: null, error: { message: 'network down' } }; });
  await render(wrap(<PublishScreen />));
  await fillEverything();
  await tap('Publish event'); await tap('Publish event');
  await type('Event name', 'Climbing Club Intro Night II');
  await tap('Publish event');
  expect(keys).toEqual([keys[0], keys[0], keys[2]]);
  expect(keys[2]).not.toBe(keys[0]);
  expect(screen.getByLabelText('Event name').props.value).toBe('Climbing Club Intro Night II');
});

test('closing the date, time or location picker does not change the draft or send anything', async () => {
  await render(wrap(<PublishScreen />));
  await tap(/^Date, not set/);
  await tap('wheel date');
  await tap('Close Date and time');
  expect(screen.getByLabelText(/^Date, not set/)).toBeTruthy();
  await tap(/^Location, not set/);
  await type('Search places', 'Austin Bouldering');
  await tap('Close Location');
  expect(screen.getByLabelText(/^Location, not set/)).toBeTruthy();
  expect(mockRpc).not.toHaveBeenCalled();
});

test('a denied location permission still leaves the typed address usable', async () => {
  await render(wrap(<PublishScreen />));
  await tap(/^Location, not set/);
  await tap('Use my current location');
  expect(screen.getByText(/Location is off for Sidequest/)).toBeTruthy();
  await type('Search places', '979 Springdale Rd');
  await tap(/^Use “979 Springdale Rd”/);
  expect(screen.getByLabelText('Location, 979 Springdale Rd')).toBeTruthy();
});

test('a cover photo needs the share confirmation, and a denied photo permission still lets the event go out', async () => {
  mockChoose.mockResolvedValueOnce('https://x.test/cover.jpg');
  await render(wrap(<PublishScreen />));
  await fillEverything();
  await tap('Add a cover photo'); await tap('Choose from library');
  expect(mockChoose).toHaveBeenCalledWith('me');
  await tap('Publish event');
  expect(screen.getByText('Confirm you may share this photo.')).toBeTruthy();
  expect(mockRpc).not.toHaveBeenCalledWith('submit_event', expect.anything());
  await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: /I may share this photo/ })));
  await tap('Publish event');
  expect(mockRpc).toHaveBeenCalledWith('submit_event', expect.objectContaining({ payload: expect.objectContaining({ image_url: 'https://x.test/cover.jpg', photo_confirmed: true }) }));
});

test('a photo permission that is off says so and leaves the form alone', async () => {
  const { PhotoPermissionDenied } = jest.requireActual('../../discovery/listingPhoto') as { PhotoPermissionDenied: new () => Error };
  mockChoose.mockRejectedValueOnce(new PhotoPermissionDenied());
  await render(wrap(<PublishScreen />));
  await type('Event name', 'Climbing Club Intro Night');
  await tap('Add a cover photo'); await tap('Choose from library');
  expect(screen.getByText(/Photos are off for Sidequest/)).toBeTruthy();
  expect(screen.getByLabelText('Event name').props.value).toBe('Climbing Club Intro Night');
});

test('an event sent back for changes opens as its own draft and resubmits the same submission', async () => {
  const draft = { ...EMPTY_EVENT, name: 'Climbing Club Intro Night', description, category: 'Active', startLocal: '2099-05-04T19:00', location: 'Austin Bouldering' };
  mockRows = [{ id: 'sub-9', author_id: 'me', kind: 'event', state: 'needs_changes', reason: 'Add the room number', payload: eventPayload(draft), created_at: '', updated_at: '' }];
  mockParams = { resubmit: 'sub-9' };
  await render(wrap(<PublishScreen />));
  await screen.findByText('Resend for review');
  expect(screen.getByLabelText('Event name').props.value).toBe('Climbing Club Intro Night');
  await type('Event name', 'Climbing Club Intro Night, room 2');
  await tap('Resend for review');
  expect(mockRpc).toHaveBeenCalledWith('submit_event', expect.objectContaining({ payload: expect.objectContaining({ submission_id: 'sub-9', name: 'Climbing Club Intro Night, room 2' }) }));
});

test('a link to a submission that is not waiting for changes says so', async () => {
  mockRows = [{ id: 'sub-9', author_id: 'me', kind: 'event', state: 'pending', reason: null, payload: {}, created_at: '', updated_at: '' }];
  mockParams = { resubmit: 'sub-9' };
  await render(wrap(<PublishScreen />));
  expect(await screen.findByText('Nothing to edit')).toBeTruthy();
});
