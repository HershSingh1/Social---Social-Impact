import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { roundPlanHref, roundStep } from '../../steps';
import { RoundPlanScreen } from '../RoundPlanScreen';

type Result = { data: unknown; error: { message: string; details?: string } | null };
const mockRpc = jest.fn<(fn: string, args: Record<string, unknown>) => Promise<Result>>();
const mockTables: Record<string, unknown> = {};
const mockFailing = new Set<string>();
const mockReads: string[] = [];
jest.mock('../../../../lib/supabase', () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return { supabase: {
    rpc: (fn: string, args: Record<string, unknown>) => mockRpc(fn, args),
    channel: () => channel,
    removeChannel: async () => {},
    from: (table: string) => {
      mockReads.push(table);
      const b: Record<string, unknown> = {};
      const result = () => (mockFailing.has(table) ? { data: null, error: { message: 'offline' } } : { data: mockTables[table], error: null });
      for (const m of ['select', 'eq', 'order', 'in', 'is']) b[m] = () => b;
      b.single = async () => result();
      b.maybeSingle = async () => result();
      b.then = (resolve: (r: unknown) => unknown) => Promise.resolve(result()).then(resolve);
      return b;
    },
  } };
});
jest.mock('expo-linking', () => ({ createURL: (path: string) => `sidequest://${path}` }));

const ME = 'user-hersh';
const ORGANIZER = 'user-maya';
const RSVPS = [
  { user_id: ORGANIZER, status: 'going', revision: 1 }, { user_id: ME, status: 'going', revision: 1 },
  { user_id: 'user-jordan', status: 'going', revision: 1 }, { user_id: 'user-alex', status: 'going', revision: 1 },
  { user_id: 'user-sam', status: 'maybe', revision: 1 }, { user_id: 'user-priya', status: 'awaiting', revision: 1 },
];
const NAMES: Record<string, string> = { [ORGANIZER]: 'Maya Kim', [ME]: 'Hersh Singh', 'user-jordan': 'Jordan Reyes',
  'user-alex': 'Alex Lee', 'user-sam': 'Sam Patel', 'user-priya': 'Priya Nair' };

function serve(overrides: Partial<Record<string, (args: Record<string, unknown>) => Result>> = {}) {
  mockRpc.mockImplementation(async (fn, args) => {
    const override = overrides[fn];
    if (override) return override(args);
    if (fn === 'get_profile_cards') return { data: (args.user_ids as string[]).map(id => ({ user_id: id, display_name: NAMES[id], avatar_path: null })), error: null };
    if (fn === 'respond_v2') return { data: { revision: 1, counts: {} }, error: null };
    return { data: null, error: { message: 'unexpected' } };
  });
}

const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
const settle = async () => { for (let i = 0; i < 5; i++) await flush(); };
const press = async (name: string | RegExp, role: 'button' | 'radio' | 'link' = 'button') => {
  await act(async () => { fireEvent.press(screen.getByRole(role, { name })); }); await settle();
};

async function show(viewerId = ME) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, refetchInterval: false } } });
  await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={client}><RoundPlanScreen viewerId={viewerId} roundId="round-1" onBack={() => {}} /></QueryClientProvider>
  </SafeAreaProvider>);
  await settle();
}

beforeEach(() => {
  mockRpc.mockReset(); mockFailing.clear(); mockReads.length = 0;
  mockTables.planning_rounds = { title: 'Saturday hangout', time_zone: 'America/Chicago', plan_id: 'plan-1' };
  mockTables.plans = { id: 'plan-1', experience_name: 'Cap City Comedy', organizer_id: ORGANIZER, state: 'sent', cancel_reason: null,
    current_revision: 1, group_id: 'group-1', experience_id: 'exp-comedy', updated_at: '2026-12-02T00:00:00Z', repeat_rule: null };
  mockTables.plan_revisions = [{ revision: 1, start_at: '2027-11-13T21:00:00Z', end_at: '2027-11-13T23:00:00Z',
    meeting_point: 'Cap City Comedy Club', note: null, price_snapshot: { kind: 'exact', min: 18, max: null }, booking_required: true }];
  mockTables.rsvps = RSVPS;
  mockTables.experiences = { id: 'exp-comedy', description: 'A Saturday matinee featuring stand-up comedy.', image_url: null,
    address: '8120 Research Blvd', area: 'North Austin', booking_url: 'https://example.com/tickets', provider_name: 'Cap City' };
  serve();
});

describe('3.7 Plan details and RSVP', () => {
  test('ready: name, when, where, tickets, About, counts with No reply apart from Maybe, and the review region', async () => {
    await show();
    expect(screen.getByText('Confirmed by group vote')).toBeTruthy();
    expect(screen.getByText('Cap City Comedy')).toBeTruthy();
    expect(screen.getByText(/Nov 13/)).toBeTruthy();
    expect(screen.getByText('8120 Research Blvd · North Austin')).toBeTruthy();
    expect(screen.getByText('A Saturday matinee featuring stand-up comedy.')).toBeTruthy();
    expect(screen.getByText('4 going · 1 maybe · 1 no reply')).toBeTruthy();
    expect(screen.getByText('No reviews yet.')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Yes' })).toBeChecked();
  });

  test('tickets open the https booking link; a missing link names the provider instead', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await show();
    await press('Get tickets · $18 each', 'link');
    expect(open).toHaveBeenCalledWith('https://example.com/tickets');
    (mockTables.experiences as Record<string, unknown>).booking_url = 'http://example.com';
    await show();
    expect(screen.getAllByText('Book with Cap City').length).toBeGreaterThan(0);
  });

  test('Maybe goes through respond_v2 against the current revision and rereads the plan', async () => {
    await show();
    const plansRead = mockReads.filter(t => t === 'plans').length;
    await press('Maybe', 'radio');
    expect(mockRpc).toHaveBeenCalledWith('respond_v2', { plan_id: 'plan-1', revision: 1, status: 'maybe' });
    expect(mockReads.filter(t => t === 'plans').length).toBeGreaterThan(plansRead);
  });

  test('a stale revision says the plan changed and refetches', async () => {
    serve({ respond_v2: () => ({ data: null, error: { message: 'stale_revision', details: '2' } }) });
    await show();
    const plansRead = mockReads.filter(t => t === 'plans').length;
    await press('No', 'radio');
    expect(screen.getByText('This plan just changed. Check the new details and answer again.')).toBeTruthy();
    expect(mockReads.filter(t => t === 'plans').length).toBeGreaterThan(plansRead);
    expect(screen.getByRole('radio', { name: 'Yes' })).toBeChecked();
  });

  test('the organizer stays Going: Maybe and No are disabled', async () => {
    await show(ORGANIZER);
    expect(screen.getByRole('radio', { name: 'No' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Maybe' })).toBeDisabled();
  });

  test('who’s going lists each bucket, with (you)', async () => {
    await show();
    await press(/^Who’s going/);
    expect(screen.getByText('Going · 4')).toBeTruthy();
    expect(screen.getByText('Maybe · 1')).toBeTruthy();
    expect(screen.getByText('No reply · 1')).toBeTruthy();
    expect(screen.getByText('Hersh Singh (you)')).toBeTruthy();
  });

  test('a round without a plan says so', async () => {
    mockTables.planning_rounds = { title: 'Saturday hangout', time_zone: 'America/Chicago', plan_id: null };
    await show();
    expect(screen.getByText('No plan yet')).toBeTruthy();
  });

  test('a first-load error, then Try again loads', async () => {
    mockFailing.add('planning_rounds');
    await show();
    expect(screen.getByText('Couldn’t load the plan')).toBeTruthy();
    mockFailing.clear();
    await press('Try again');
    expect(screen.getByText('Cap City Comedy')).toBeTruthy();
  });

  test('a confirmed round opens its frozen vote result, whose See plan goes to the plan screen', () => {
    expect(roundStep({ stage: 'confirmed', mode: 'quiz' }, true)).toBe('vote');
    expect(roundPlanHref('round-1')).toBe('/round/round-1/plan');
  });
});
