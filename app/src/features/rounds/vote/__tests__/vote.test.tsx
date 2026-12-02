import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { GetRoundVoteResult } from '../../contract';
import { VoteScreen } from '../VoteScreen';

type Result = { data: unknown; error: { message: string; details?: string } | null };
const mockRpc = jest.fn<(fn: string, args: Record<string, unknown>) => Promise<Result>>();
const mockTables: Record<string, unknown> = {};
const mockFailing = new Set<string>();
jest.mock('../../../../lib/supabase', () => ({ supabase: {
  rpc: (fn: string, args: Record<string, unknown>) => mockRpc(fn, args),
  from: (table: string) => {
    const b: Record<string, unknown> = {};
    const result = () => (mockFailing.has(table) ? { data: null, error: { message: 'offline' } } : { data: mockTables[table], error: null });
    for (const m of ['select', 'eq', 'order', 'in']) b[m] = () => b;
    b.single = async () => result();
    b.maybeSingle = async () => result();
    b.then = (resolve: (r: unknown) => unknown) => Promise.resolve(result()).then(resolve);
    return b;
  },
} }));
let mockKey = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `mutation-${++mockKey}` }));

const ORGANIZER = 'user-ana';
const VOTER = 'user-ben';
const inMinutes = (m: number) => new Date(Date.now() + m * 60_000 - 20_000).toISOString();
const TIMES = [
  { time_id: 'time-1', ordinal: 1, start_at: '2026-11-14T20:00:00Z', end_at: '2026-11-15T00:00:00Z', experience_ids: ['exp-comedy', 'exp-market'], votes: 5 },
  { time_id: 'time-2', ordinal: 2, start_at: '2026-11-14T00:00:00Z', end_at: '2026-11-14T04:00:00Z', experience_ids: ['exp-comedy'], votes: 1 },
];
let tally: GetRoundVoteResult;

function serve(overrides: Partial<Record<string, (args: Record<string, unknown>) => Result | Promise<Result>>> = {}) {
  mockRpc.mockImplementation(async (fn, args) => {
    const override = overrides[fn];
    if (override) return override(args);
    if (fn === 'get_round_vote') return { data: tally, error: null };
    if (fn === 'submit_round_ballot') return { data: { ballot_version: 1, submitted_at: '2026-11-13T00:00:00Z', totals_version: 3 }, error: null };
    return { data: null, error: { message: 'unexpected' } };
  });
}

const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
const settle = async () => { await flush(); await flush(); await flush(); };
const press = async (name: string | RegExp, role: 'button' | 'checkbox' | 'radio' = 'button') => {
  await act(async () => { fireEvent.press(screen.getByRole(role, { name })); }); await settle();
};
const submitCalls = () => mockRpc.mock.calls.filter(([fn]) => fn === 'submit_round_ballot').map(([, args]) => args);

async function show(viewerId = VOTER) {
  const h = { onBack: jest.fn(), onOpenExperience: jest.fn(), onOpenPlan: jest.fn() };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, refetchInterval: false } } });
  await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={client}><VoteScreen viewerId={viewerId} roundId="round-1" {...h} /></QueryClientProvider>
  </SafeAreaProvider>);
  await settle();
  return h;
}

async function pickAndSubmit() {
  await press(/^Cap City Comedy/, 'checkbox');
  await press(/^Sat 2–6 PM/, 'radio');
  await press('Submit vote');
}

beforeEach(() => {
  mockRpc.mockReset(); mockKey = 0; mockFailing.clear();
  tally = { stage: 'voting', vote_by: inMinutes(5 * 60 + 12), eligible: 6, voted: 4, totals_version: 2, version: 6, result: null,
    activities: [{ experience_id: 'exp-comedy', approvals: 4 }, { experience_id: 'exp-market', approvals: 2 }], times: TIMES };
  mockTables.planning_rounds = { id: 'round-1', title: 'Saturday hangout', organizer_id: ORGANIZER, time_zone: 'America/Chicago',
    duration_min: 240, vote_by: tally.vote_by, plan_id: null };
  mockTables.round_shortlist = [{ experience_id: 'exp-comedy' }, { experience_id: 'exp-market' }];
  mockTables.experiences = [
    { id: 'exp-market', name: 'Farmers market + picnic', category: 'Outdoors', area: 'East Austin', image_url: null, price_kind: 'estimated', price_min: 0, price_max: 10 },
    { id: 'exp-comedy', name: 'Cap City Comedy', category: 'Comedy', area: 'North Austin', image_url: null, price_kind: 'exact', price_min: 18, price_max: null },
  ];
  mockTables.round_ballots = null;
  mockTables.round_ballot_activities = [];
  serve();
});

describe('3.6 Vote', () => {
  test('ready: countdown, progress, both cards with counts and Details; Submit waits for an activity and a time', async () => {
    const h = await show();
    expect(screen.getByText('Closes in 5h 12m')).toBeTruthy();
    expect(screen.getByText(/4 of 6 voted/)).toBeTruthy();
    expect(screen.getByText('4 votes')).toBeTruthy();
    expect(screen.getByText('$18 · North Austin · Comedy')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Submit vote' })).toBeDisabled();
    await press('Details: Cap City Comedy');
    expect(h.onOpenExperience).toHaveBeenCalledWith('exp-comedy');
    await press(/^Cap City Comedy/, 'checkbox');
    expect(screen.getByRole('button', { name: 'Submit vote' })).toBeDisabled();
    await press(/^Sat 2–6 PM/, 'radio');
    expect(screen.getByRole('button', { name: 'Submit vote' })).toBeEnabled();
  });

  test('a time that fits none of the picked activities is disabled', async () => {
    await show();
    await press(/^Farmers market/, 'checkbox');
    expect(screen.getByRole('radio', { name: /^Fri 6–10 PM/ })).toBeDisabled();
  });

  test('"Vote sent" appears only once the server accepts the ballot', async () => {
    let accept: (r: Result) => void = () => {};
    serve({ submit_round_ballot: () => new Promise<Result>(resolve => { accept = resolve; }) });
    await show();
    await pickAndSubmit();
    expect(submitCalls()).toEqual([{ round_id: 'round-1', activity_ids: ['exp-comedy'], time_id: 'time-1',
      expected_ballot_version: 0, mutation_id: 'mutation-1' }]);
    expect(screen.queryByText('Vote sent')).toBeNull();
    await act(async () => { accept({ data: { ballot_version: 1, submitted_at: '2026-11-13T00:00:00Z', totals_version: 3 }, error: null }); });
    await settle();
    expect(screen.getByText('Vote sent')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Change vote' })).toBeTruthy();
  });

  test('a lost reply keeps the picks, shows no confirmation, and the retry reuses the mutation_id', async () => {
    let calls = 0;
    serve({ submit_round_ballot: () => (++calls === 1 ? { data: null, error: { message: 'Failed to fetch' } }
      : { data: { ballot_version: 1, submitted_at: '2026-11-13T00:00:00Z', totals_version: 3 }, error: null }) });
    await show();
    await pickAndSubmit();
    expect(screen.getByText('Couldn’t send your vote. Try again.')).toBeTruthy();
    expect(screen.queryByText('Vote sent')).toBeNull();
    expect(screen.getByRole('checkbox', { name: /^Cap City Comedy/ })).toBeChecked();
    await press('Submit vote');
    expect(submitCalls().map(a => a.mutation_id)).toEqual(['mutation-1', 'mutation-1']);
    expect(screen.getByText('Vote sent')).toBeTruthy();
  });

  test('a stale ballot version says so, keeps the picks and resends against the current version', async () => {
    let calls = 0;
    serve({ submit_round_ballot: () => (++calls === 1 ? { data: null, error: { message: 'stale_ballot', details: '2' } }
      : { data: { ballot_version: 3, submitted_at: '2026-11-13T00:00:00Z', totals_version: 4 }, error: null }) });
    await show();
    await pickAndSubmit();
    expect(screen.getByText('Your vote changed on another device. Check your picks and send again.')).toBeTruthy();
    expect(screen.queryByText('Vote sent')).toBeNull();
    await press('Submit vote');
    expect(submitCalls().map(a => [a.expected_ballot_version, a.mutation_id])).toEqual([[0, 'mutation-1'], [2, 'mutation-2']]);
    expect(screen.getByText('Vote sent')).toBeTruthy();
  });

  test('a sent ballot opens with Change vote, and its picks checked', async () => {
    mockTables.round_ballots = { time_id: 'time-2', ballot_version: 2 };
    mockTables.round_ballot_activities = [{ experience_id: 'exp-comedy' }];
    await show();
    expect(screen.getByRole('button', { name: 'Change vote' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: /^Cap City Comedy/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /^Fri 6–10 PM/ })).toBeChecked();
  });

  test('closed: frozen cards with Picked, no checkboxes, and See plan', async () => {
    tally = { ...tally, stage: 'confirmed', voted: 5, result: { outcome: 'confirmed', plan_id: 'plan-1', tie_reason: 'most_approvals',
      winner: { experience_id: 'exp-comedy', time_id: 'time-1' }, counts: { ballots: 5, eligible: 6, approvals: 4, time_votes: 5 }, rules_version: 2 } };
    const h = await show();
    expect(screen.getByText('Vote closed')).toBeTruthy();
    expect(screen.getByText('Confirmed by group vote · 5 of 6 voted')).toBeTruthy();
    expect(screen.getAllByText('Picked')).toHaveLength(2);
    expect(screen.queryByRole('checkbox')).toBeNull();
    await press('See plan');
    expect(h.onOpenPlan).toHaveBeenCalledWith('plan-1');
  });

  test('no votes: says nothing was confirmed', async () => {
    tally = { ...tally, stage: 'no_votes', voted: 0, result: { outcome: 'no_votes', plan_id: null, winner: null, tie_reason: null,
      counts: { ballots: 0, eligible: 6 }, rules_version: 2 } };
    await show();
    expect(screen.getByText('No one voted')).toBeTruthy();
  });

  test('the organizer can close early; the tie-breaker explains the rules', async () => {
    serve({ close_round_vote: () => ({ data: null, error: null }) });
    await show(ORGANIZER);
    await press('Built-in tie-breaker');
    expect(screen.getByText(/Most votes wins/)).toBeTruthy();
    await press('Got it');
    await press('Close vote');
    expect(mockRpc).not.toHaveBeenCalledWith('close_round_vote', expect.anything());
    await press('Close vote now');
    expect(mockRpc).toHaveBeenCalledWith('close_round_vote', { round_id: 'round-1' });
  });

  test('a first-load error, then Try again loads', async () => {
    mockFailing.add('planning_rounds');
    await show();
    expect(screen.getByText('Couldn’t load the vote')).toBeTruthy();
    mockFailing.clear();
    await press('Try again');
    expect(screen.getByText('Cap City Comedy')).toBeTruthy();
  });
});
