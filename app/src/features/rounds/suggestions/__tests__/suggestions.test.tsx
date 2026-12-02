import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { RoundSuggestion } from '../../contract';
import { SuggestionsScreen } from '../SuggestionsScreen';

type Result = { data: unknown; error: { message: string; details?: string } | null };
const mockRpc = jest.fn<(fn: string, args: Record<string, unknown>) => Promise<Result>>();
const mockTables: Record<string, unknown> = {};
const mockFailing = new Set<string>();
jest.mock('../../../../lib/supabase', () => ({ supabase: {
  rpc: (fn: string, args: Record<string, unknown>) => mockRpc(fn, args),
  from: (table: string) => {
    const b: Record<string, unknown> = {};
    const result = () => (mockFailing.has(table) ? { data: null, error: { message: 'offline' } } : { data: mockTables[table], error: null });
    for (const m of ['select', 'eq', 'order']) b[m] = () => b;
    b.single = async () => result();
    b.maybeSingle = async () => result();
    b.then = (resolve: (r: unknown) => unknown) => Promise.resolve(result()).then(resolve);
    return b;
  },
} }));
let mockKey = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `key-${++mockKey}` }));
let mockPermission = 'denied';
const mockRequest = jest.fn();
jest.mock('expo-location', () => ({
  getForegroundPermissionsAsync: async () => ({ status: mockPermission }),
  requestForegroundPermissionsAsync: (...args: unknown[]) => mockRequest(...args),
  getLastKnownPositionAsync: async () => ({ coords: { latitude: 30.2672, longitude: -97.7431 } }),
  getCurrentPositionAsync: async () => ({ coords: { latitude: 30.2672, longitude: -97.7431 } }),
}));

const ORGANIZER = 'user-ana';
const ROUND = { id: 'round-1', title: 'Saturday hangout', group_id: 'group-1', organizer_id: ORGANIZER, time_zone: 'America/Chicago',
  stage: 'shortlisting', version: 4, selected_window_id: 'window-1', selected_start_at: '2026-11-14T20:00:00Z', selected_end_at: '2026-11-15T00:00:00Z' };
const WINDOW = { window_id: 'window-1', start_at: '2026-11-14T20:00:00Z', end_at: '2026-11-15T00:00:00Z' };
const item = (id: string, name: string, extra: Partial<RoundSuggestion> = {}): RoundSuggestion => ({
  experience_id: id, name, category: 'Comedy', kind: 'event', area: 'North Austin', lat: 30.3, lng: -97.74, match_pct: null, image_url: null, price_kind: 'exact', price_min: 18, price_max: null,
  timing_kind: 'fixed', duration_min: 120, session: { start_at: '2026-11-14T21:00:00Z', end_at: '2026-11-14T23:00:00Z' },
  in_round: true, selected: false, ...extra });
const COMEDY = item('exp-comedy', 'Cap City Comedy');
const MARKET = item('exp-market', 'Farmers market + picnic', { category: 'Outdoors', kind: 'place', price_kind: 'estimated',
  price_min: 0, price_max: 10, timing_kind: 'flexible', session: null });

let listItems: RoundSuggestion[];
let shortlist: string[];
function serve(overrides: Partial<Record<string, (args: Record<string, unknown>) => Result>> = {}) {
  mockRpc.mockImplementation(async (fn, args) => {
    const override = overrides[fn];
    if (override) return override(args);
    if (fn === 'list_round_suggestions') return { data: { items: listItems, next_cursor: null, window: WINDOW, version: 4 }, error: null };
    if (fn === 'set_round_shortlist') {
      shortlist = args.selected ? [...shortlist, args.experience_id as string] : shortlist.filter(id => id !== args.experience_id);
      return { data: { experience_ids: shortlist, version: (args.expected_version as number) + 1 }, error: null };
    }
    if (fn === 'open_round_vote') return { data: { pick_id: 'pick-1', stage: 'voting', version: 6 }, error: null };
    return { data: null, error: { message: 'unexpected' } };
  });
}

const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
const tap = async (name: string) => { await act(async () => { fireEvent.press(screen.getByRole('checkbox', { name })); }); await flush(); await flush(); };
const filtersSent = () => mockRpc.mock.calls.filter(([fn]) => fn === 'list_round_suggestions').at(-1)?.[1].filters;
const press = async (name: string | RegExp) => { await act(async () => { fireEvent.press(screen.getByRole('button', { name })); }); await flush(); await flush(); await flush(); };
const handlers = () => ({ onBack: jest.fn(), onOpenExperience: jest.fn(), onChangeTime: jest.fn(), onVoteOpened: jest.fn() });

async function show(viewerId = ORGANIZER, h = handlers()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={client}><SuggestionsScreen viewerId={viewerId} roundId="round-1" {...h} /></QueryClientProvider>
  </SafeAreaProvider>);
  await flush(); await flush(); await flush();
  return h;
}

beforeEach(() => {
  mockRpc.mockReset(); mockRequest.mockReset(); mockKey = 0; mockFailing.clear(); mockPermission = 'denied';
  shortlist = ['exp-comedy'];
  listItems = [{ ...COMEDY, selected: true }, MARKET];
  mockTables.planning_rounds = ROUND;
  mockTables.groups = { name: 'Friday Crew' };
  mockTables.round_shortlist = shortlist.map(experience_id => ({ experience_id }));
  serve();
});

describe('3.5 Group suggestions', () => {
  test('ready: cards with date, price and the window in the subtitle; Start vote waits for two options', async () => {
    await show();
    expect(screen.getByText('For Friday Crew · Sat 2–6 PM')).toBeTruthy();
    expect(screen.getByText('Cap City Comedy')).toBeTruthy();
    expect(screen.getByText('$18 · North Austin · Comedy')).toBeTruthy();
    expect(screen.getByText('Free–$10 · North Austin · Outdoors')).toBeTruthy();
    expect(screen.queryByText(/match/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Start vote · 1 option' })).toBeDisabled();
    expect(mockRequest).not.toHaveBeenCalled();
  });

  test('a match chip shows only when the server has a percentage; a Community experience says Premium', async () => {
    listItems = [{ ...COMEDY, match_pct: 94 }, { ...MARKET, kind: 'experience', area: null }];
    await show();
    expect(screen.getByText('94% match')).toBeTruthy();
    expect(screen.getAllByText(/% match/)).toHaveLength(1);
    expect(screen.getByText('Premium')).toBeTruthy();
    expect(screen.getByText('Free–$10 · Austin · Outdoors')).toBeTruthy();
  });

  test('with location already allowed, cards show miles from the device instead of the area', async () => {
    mockPermission = 'granted';
    listItems = [COMEDY, { ...MARKET, lat: null, lng: null }];
    await show();
    expect(screen.getByText('$18 · 2.3 mi · Comedy')).toBeTruthy();
    expect(screen.getByText('Free–$10 · North Austin · Outdoors')).toBeTruthy();
    expect(mockRequest).not.toHaveBeenCalled();
  });

  test('kind and price chips combine, and All clears both', async () => {
    await show();
    expect(filtersSent()).toEqual({});
    await tap('Events');
    expect(filtersSent()).toEqual({ kind: 'event' });
    await tap('Free');
    expect(filtersSent()).toEqual({ kind: 'event', price: 'free' });
    await tap('Experiences');
    expect(filtersSent()).toEqual({ kind: 'experience', price: 'free' });
    await tap('All');
    expect(filtersSent()).toEqual({});
  });

  test('a card opens the experience; Add to vote is its own control', async () => {
    const h = await show();
    await press(/^Cap City Comedy/);
    expect(h.onOpenExperience).toHaveBeenCalledWith('exp-comedy');
    await press('Add Farmers market + picnic to vote');
    expect(mockRpc).toHaveBeenCalledWith('set_round_shortlist',
      { round_id: 'round-1', experience_id: 'exp-market', selected: true, expected_version: 4 });
    expect(screen.getByRole('button', { name: 'Added to vote: Farmers market + picnic. Tap to remove' })).toBeTruthy();
    expect(h.onOpenExperience).toHaveBeenCalledTimes(1);
  });

  test('start vote retries a lost reply with the same client_key and the latest version', async () => {
    let calls = 0;
    serve({ open_round_vote: () => (++calls === 1 ? { data: null, error: { message: 'Failed to fetch' } }
      : { data: { pick_id: 'pick-1', stage: 'voting', version: 6 }, error: null }) });
    const h = await show();
    await press('Add Farmers market + picnic to vote');
    await press('Start vote · 2 options');
    expect(screen.getByText('Couldn’t start the vote. Try again.')).toBeTruthy();
    expect(h.onVoteOpened).not.toHaveBeenCalled();
    await press('Start vote · 2 options');
    const keys = mockRpc.mock.calls.filter(([fn]) => fn === 'open_round_vote').map(([, args]) => args);
    expect(keys).toEqual([{ round_id: 'round-1', expected_version: 5, client_key: 'key-1' }, { round_id: 'round-1', expected_version: 5, client_key: 'key-1' }]);
    expect(h.onVoteOpened).toHaveBeenCalledTimes(1);
  });

  test('a stale version rolls back, says so and refetches the list', async () => {
    serve({ set_round_shortlist: () => ({ data: null, error: { message: 'stale_round', details: '9' } }) });
    await show();
    const before = mockRpc.mock.calls.filter(([fn]) => fn === 'list_round_suggestions').length;
    await press('Add Farmers market + picnic to vote');
    expect(screen.getByText('The list changed while you were choosing. Check it and try again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add Farmers market + picnic to vote' })).toBeTruthy();
    expect(mockRpc.mock.calls.filter(([fn]) => fn === 'list_round_suggestions').length).toBeGreaterThan(before);
  });

  test('a full shortlist rolls the card back and keeps it on screen', async () => {
    serve({ set_round_shortlist: () => ({ data: null, error: { message: 'shortlist_full' } }) });
    await show();
    await press('Add Farmers market + picnic to vote');
    expect(screen.getByText('A vote can have up to 5 options. Remove one to add another.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start vote · 1 option' })).toBeDisabled();
  });

  test('empty: the organizer can choose another time', async () => {
    listItems = [];
    const h = await show();
    expect(screen.getByText('No suggestions yet')).toBeTruthy();
    await press('Choose another time');
    expect(h.onChangeTime).toHaveBeenCalled();
  });

  test('a member sees what is on the vote but cannot change it', async () => {
    await show('user-ben');
    expect(screen.queryByRole('button', { name: /to vote/ })).toBeNull();
    expect(screen.getByText('Added to vote')).toBeTruthy();
    expect(screen.getByText('The organizer picks what goes to the vote.')).toBeTruthy();
  });

  test('loading, then a first-load error, then Try again loads', async () => {
    mockFailing.add('planning_rounds');
    await show();
    expect(screen.getByText('Couldn’t load suggestions')).toBeTruthy();
    mockFailing.clear();
    await press('Try again');
    expect(screen.getByText('Cap City Comedy')).toBeTruthy();
  });
});
