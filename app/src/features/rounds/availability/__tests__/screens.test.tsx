import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { Interval } from '../../contract';
import { ACTORS, ELIGIBLE_MEMBERS, GRID, OVERLAP_SCENARIOS, ROUND_ID, START_ROUND, type OverlapScenario } from '../../fixtures/golden';
import { buildCells, computeOverlap } from '../../overlap';
import { BestTimesScreen } from '../BestTimesScreen';
import { MarkAvailabilityScreen } from '../MarkAvailabilityScreen';

type Result = { data: unknown; error: { message: string; details?: string } | null };
const mockRpc = jest.fn<(fn: string, args: Record<string, unknown>) => Promise<Result>>();
const mockTables: Record<string, unknown> = {};
jest.mock('../../../../lib/supabase', () => ({ supabase: {
  rpc: (fn: string, args: Record<string, unknown>) => mockRpc(fn, args),
  from: (table: string) => {
    const b: Record<string, unknown> = {};
    const result = () => ({ data: mockTables[table], error: null });
    for (const m of ['select', 'eq', 'order']) b[m] = () => b;
    b.single = async () => result();
    b.maybeSingle = async () => result();
    b.then = (resolve: (r: unknown) => unknown) => Promise.resolve(result()).then(resolve);
    return b;
  },
} }));
let mockKey = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `mutation-${++mockKey}` }));

const slots = buildCells(GRID).map((c, i) => ({ id: `slot-${i}`, ...c }));
const scenario = (name: string) => OVERLAP_SCENARIOS.find(s => s.name === name)!;

function useScenario(s: OverlapScenario) {
  mockTables.planning_rounds = { id: ROUND_ID, title: START_ROUND.title, start_date: START_ROUND.start_date, end_date: START_ROUND.end_date,
    time_zone: START_ROUND.time_zone, duration_min: s.duration_min, stage: 'collecting', version: 3, selected_start_at: null, selected_end_at: null };
  mockTables.round_slots = slots;
  mockTables.round_availability = [];
  mockTables.round_members = { availability_version: 2 };
  mockRpc.mockImplementation(async (fn, args) => {
    if (fn !== 'get_round_overlap') return { data: null, error: null };
    const preview: Interval | null = args.preview_start ? { start_at: args.preview_start as string, end_at: args.preview_end as string } : null;
    return { data: computeOverlap({ cells: buildCells(GRID), eligible: ELIGIBLE_MEMBERS, answers: s.answers, responded: s.responded,
      duration_min: s.duration_min, selected: preview, overlap_version: 1 }), error: null };
  });
}

const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
const press = (name: string | RegExp, role: 'button' | 'radio' = 'button') =>
  act(async () => { fireEvent.press(screen.getByRole(role, { name })); });

async function show(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>
  </SafeAreaProvider>);
  await flush();
}

const bestTimes = (onCommitted = jest.fn()) => show(<BestTimesScreen viewerId={ACTORS.ana} roundId={ROUND_ID} onBack={() => {}}
  onShowMine={() => {}} onCommitted={onCommitted} />);

beforeEach(() => { mockRpc.mockReset(); mockKey = 0; });

describe('3.4 Best times', () => {
  test('alternating answers: no shared time, and a two-hour range counts 0 free', async () => {
    useScenario(scenario('alternating'));
    await bestTimes();
    expect(screen.getByText('No shared time yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sat 2 PM, 1 of 2 free' })).toBeTruthy();
    await press('Sat 2 PM, 1 of 2 free');
    await flush();
    expect(screen.getByText('Sat 2–4 PM')).toBeTruthy();
    expect(screen.getByText('Selected on calendar · 0 of 2 free')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sat 3 PM, 1 of 2 free, selected' })).toBeTruthy();
  });

  test('picking Best shows Best first and the same hours again as the selection', async () => {
    useScenario(scenario('best_is_selected'));
    await bestTimes();
    await press(/^Best time: Sat 2–6 PM/, 'radio');
    await flush();
    const titles = screen.getAllByText('Sat 2–6 PM');
    expect(titles).toHaveLength(2);
    expect(screen.getByText('2 of 2 free')).toBeTruthy();
    expect(screen.getByText('Selected · 2 of 2 free')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Use selected time' })).not.toBeDisabled();
  });

  test('an alternate range stays second under Best', async () => {
    useScenario(scenario('alternate_selected'));
    await bestTimes();
    await press('Sun 6 PM, 1 of 2 free');
    await flush();
    const rows = screen.getAllByText(/^(Sat|Sun) \d+–\d+ PM$/).map(n => n.props.children);
    expect(rows).toEqual(['Sat 2–6 PM', 'Sun 6–10 PM']);
    expect(screen.getByText('Selected on calendar · 1 of 2 free')).toBeTruthy();
    expect(mockRpc).toHaveBeenCalledWith('get_round_overlap',
      { round_id: ROUND_ID, preview_start: '2026-12-14T00:00:00Z', preview_end: '2026-12-14T04:00:00Z' });
  });

  test('nothing is selected at first, so Use selected time is off', async () => {
    useScenario(scenario('empty_selection'));
    await bestTimes();
    expect(screen.getByText('No time selected')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Use selected time' })).toBeDisabled();
  });

  test('tells "nobody answered" apart from "no shared time"', async () => {
    useScenario(scenario('no_data'));
    await bestTimes();
    expect(screen.getByText('No one has marked their times yet')).toBeTruthy();
    expect(screen.queryByText('No shared time yet')).toBeNull();
  });

  test('a changed round refetches and shows the new count instead of committing', async () => {
    const s = scenario('best_is_selected');
    useScenario(s);
    const onCommitted = jest.fn();
    await bestTimes(onCommitted);
    await press(/^Best time:/, 'radio');
    await flush();
    const base = mockRpc.getMockImplementation()!;
    mockRpc.mockImplementation(async (fn, args) => fn === 'select_round_window'
      ? { data: null, error: { message: 'stale_round', details: '4' } } : base(fn, args));
    await press('Use selected time');
    await flush();
    expect(mockRpc).toHaveBeenCalledWith('select_round_window',
      { round_id: ROUND_ID, start_at: '2026-12-12T20:00:00Z', end_at: '2026-12-13T00:00:00Z', expected_version: 3 });
    expect(onCommitted).not.toHaveBeenCalled();
    expect(screen.getByText('Answers changed while you were choosing. This time now has 2 of 2 free.')).toBeTruthy();
  });
});

describe('3.3 Mark availability', () => {
  const mark = () => show(<MarkAvailabilityScreen viewerId={ACTORS.ana} roundId={ROUND_ID} onBack={() => {}} onShowGroup={() => {}} />);

  test('a failed save keeps the edits and retries with the same mutation id', async () => {
    useScenario(scenario('no_data'));
    await mark();
    await press('Sat 10 AM, not set');
    await press('Sat 11 AM, not set');
    expect(screen.getByRole('button', { name: 'Sat 10 AM, free' })).toBeTruthy();
    expect(screen.getByText('2 unsaved changes')).toBeTruthy();

    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'collection_closed' } });
    await press('Save availability');
    await flush();
    expect(screen.getByText('Availability is closed for this round. Your changes weren’t saved.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sat 10 AM, free' })).toBeTruthy();
    expect(screen.getByText('2 unsaved changes')).toBeTruthy();

    mockRpc.mockResolvedValueOnce({ data: { answer_version: 3, updated: 2, overlap_version: 2 }, error: null });
    await press('Save availability');
    await flush();
    const puts = mockRpc.mock.calls.filter(([fn]) => fn === 'put_round_availability').map(([, a]) => a);
    expect(puts).toHaveLength(2);
    expect(puts[0]).toEqual({ round_id: ROUND_ID, expected_answer_version: 2, mutation_id: puts[1].mutation_id, changes: [
      { slot_id: 'slot-0', status: 'free', source: 'manual' }, { slot_id: 'slot-1', status: 'free', source: 'manual' }] });
    expect(screen.getByText('Availability saved')).toBeTruthy();
  });

  test('calendar answers show the synced line and Busy (calendar), unless the round skips calendars', async () => {
    useScenario(scenario('no_data'));
    mockTables.round_availability = [{ slot_id: 'slot-0', status: 'busy', source: 'calendar' }];
    await mark();
    expect(screen.getByText('Busy times synced from your calendar')).toBeTruthy();
    expect(screen.getByText('Busy (calendar)', { includeHiddenElements: true })).toBeTruthy();
  });

  test('a round that skips calendars shows neither the synced line nor Busy (calendar)', async () => {
    useScenario(scenario('no_data'));
    mockTables.planning_rounds = { ...(mockTables.planning_rounds as object), use_calendars: false };
    mockTables.round_availability = [{ slot_id: 'slot-0', status: 'busy', source: 'calendar' }];
    await mark();
    expect(screen.queryByText('Busy times synced from your calendar')).toBeNull();
    expect(screen.queryByText('Busy (calendar)', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText('Tap or drag to mark when you’re free')).toBeTruthy();
  });

  test('a stale version is refetched and the draft stays for the next save', async () => {
    useScenario(scenario('no_data'));
    await mark();
    await press('Sat 2 PM, not set');
    mockTables.round_members = { availability_version: 5 };
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'stale_answer', details: '5' } });
    await press('Save availability');
    await flush();
    expect(screen.getByText('Your availability changed on another device. Check the grid and save again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sat 2 PM, free' })).toBeTruthy();
    mockRpc.mockResolvedValueOnce({ data: { answer_version: 6, updated: 1, overlap_version: 2 }, error: null });
    await press('Save availability');
    await flush();
    const last = mockRpc.mock.calls.filter(([fn]) => fn === 'put_round_availability').at(-1)![1];
    expect(last.expected_answer_version).toBe(5);
  });
});
