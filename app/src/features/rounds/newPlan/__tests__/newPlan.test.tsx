import { beforeEach, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { StartRoundArgs } from '../../contract';
import { ACTORS, CATALOG, GROUP_ID, NOW, START_ROUND } from '../../fixtures/golden';
import { RoundError } from '../../api';
import { roundStep } from '../../steps';
import { loadPlanDraft, newPlanDraft, planAction, deadlineLabel, rangeDates, savePlanDraft, startRoundArgs, type NewPlanDraft } from '../draft';
import { requestFor, sendRound } from '../send';
import { NewPlanScreen } from '../NewPlanScreen';

type Result = { data: unknown; error: { message: string; details?: string } | null };
const mockRpc = jest.fn<(fn: string, args: Record<string, unknown>) => Promise<Result>>();
function mockBuilder(result: Result) {
  const b: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'is', 'in', 'order', 'limit']) b[m] = () => b;
  b.maybeSingle = async () => result;
  b.then = (resolve: (r: Result) => unknown) => Promise.resolve(result).then(resolve);
  return b;
}
const mockTables: Record<string, unknown> = {};
jest.mock('../../../../lib/supabase', () => ({ supabase: {
  from: (table: string) => mockBuilder({ data: mockTables[table] ?? [], error: null }),
  rpc: (fn: string, args: Record<string, unknown>) => mockRpc(fn, args),
} }));
// eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories can't use import
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
let mockKey = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `key-${++mockKey}` }));

const now = new Date(NOW);
const { ana, ben } = ACTORS;
const quizIds = [CATALOG.compatibleShow.id, CATALOG.flexiblePlace.id];

/** A fake start_round with the server's key rules: same key + same request returns the same round. */
function fakeServer(options: { loseFirstReply?: boolean } = {}) {
  const rounds = new Map<string, { id: string; request: string }>();
  let calls = 0;
  mockRpc.mockImplementation(async (fn, args) => {
    if (fn === 'group_bucket_list') return { data: quizIds.map(id => ({ experience_id: id, want_count: 2, user_ids: [ben] })), error: null };
    if (fn !== 'start_round') return { data: null, error: null };
    calls += 1;
    const { client_key, ...request } = args as StartRoundArgs;
    const existing = rounds.get(client_key);
    if (existing && existing.request !== JSON.stringify(request)) return { data: null, error: { message: 'client_key_reused' } };
    const round = existing ?? { id: `round-${rounds.size + 1}`, request: JSON.stringify(request) };
    rounds.set(client_key, round);
    if (options.loseFirstReply && calls === 1) return { data: null, error: { message: 'Network request failed' } };
    return { data: { round_id: round.id, stage: 'collecting', version: 1, contract_version: 2 }, error: null };
  });
  return rounds;
}

beforeEach(async () => { mockRpc.mockReset(); mockKey = 0; await AsyncStorage.clear(); });

const draft = (change: Partial<NewPlanDraft> = {}): NewPlanDraft => ({ ...newPlanDraft(GROUP_ID), title: 'Weekend plan', ...change });

test('the request matches the golden start_round for a weekend quiz', () => {
  const d = draft({ clientKey: START_ROUND.client_key });
  const args = startRoundArgs(d, { kind: 'start_round', mode: 'quiz', experienceIds: START_ROUND.experience_ids }, now);
  expect(args).toMatchObject({ ...START_ROUND, collect_by: expect.any(String), vote_by: '2026-12-08T03:00:00Z' });
  expect(Date.parse(args.collect_by)).toBeLessThan(Date.parse(args.vote_by));
  expect(Date.parse(args.collect_by)).toBeGreaterThan(now.getTime());
});

test('a retry after a lost reply reuses the client key and the request, so there is one round', async () => {
  const rounds = fakeServer({ loseFirstReply: true });
  const d = draft();
  const action = planAction(d, quizIds);
  if (action.kind !== 'start_round') throw new Error('expected start_round');
  await expect(sendRound(ana, d, action, now)).rejects.toMatchObject({ message: 'Network request failed' });
  const saved = await loadPlanDraft(ana, GROUP_ID);
  expect(saved?.sent?.args.client_key).toBe(d.clientKey);
  // The retry happens a minute later; the saved request goes out unchanged.
  const result = await sendRound(ana, saved!, action, new Date(now.getTime() + 60_000));
  expect(result.round_id).toBe('round-1');
  expect(rounds.size).toBe(1);
  const sent = mockRpc.mock.calls.filter(([fn]) => fn === 'start_round').map(([, args]) => args);
  expect(sent[1]).toEqual(sent[0]);
  expect(await loadPlanDraft(ana, GROUP_ID)).toBeNull();
});

test('editing after a lost reply takes a new key when the server says the old one is used', async () => {
  fakeServer({ loseFirstReply: true });
  const d = draft();
  const action = planAction(d, quizIds) as Extract<ReturnType<typeof planAction>, { kind: 'start_round' }>;
  await expect(sendRound(ana, d, action, now)).rejects.toMatchObject({ message: 'Network request failed' });
  const edited = { ...(await loadPlanDraft(ana, GROUP_ID))!, title: 'Sunday plan' };
  await sendRound(ana, edited, action, now);
  const keys = mockRpc.mock.calls.filter(([fn]) => fn === 'start_round').map(([, args]) => args.client_key);
  expect(keys).toEqual([d.clientKey, d.clientKey, 'key-2']);
});

test('v2_rounds_disabled keeps the draft', async () => {
  mockRpc.mockResolvedValue({ data: null, error: { message: 'v2_rounds_disabled' } });
  const d = draft();
  await expect(sendRound(ana, d, { kind: 'start_round', mode: 'quiz', experienceIds: quizIds }, now))
    .rejects.toEqual(new RoundError('v2_rounds_disabled'));
  expect((await loadPlanDraft(ana, GROUP_ID))?.title).toBe('Weekend plan');
});

test('drafts are scoped to the account', async () => {
  await savePlanDraft(ana, draft());
  expect((await loadPlanDraft(ana, GROUP_ID))?.title).toBe('Weekend plan');
  expect(await loadPlanDraft(ben, GROUP_ID)).toBeNull();
});

test('each mode sends the right request', () => {
  expect(planAction(draft(), quizIds)).toEqual({ kind: 'start_round', mode: 'quiz', experienceIds: quizIds });
  expect(planAction(draft(), [])).toMatchObject({ kind: 'invalid', field: 'ideas' });
  expect(planAction(draft({ mode: 'idea', timing: 'find_time' }))).toEqual({ kind: 'start_round', mode: 'find_time', experienceIds: [] });
  expect(planAction(draft({ mode: 'idea', timing: 'find_time', title: ' ' }))).toMatchObject({ kind: 'invalid', field: 'title' });
  // An own idea at a set time goes to the plan draft with its title (and description as the note) instead of a listing.
  expect(planAction(draft({ mode: 'idea', timing: 'fixed', title: ' Picnic & frisbee ', description: 'Bring a blanket' })))
    .toEqual({ kind: 'send_plan', href: `/plan/new?group=${GROUP_ID}&idea=Picnic%20%26%20frisbee&note=Bring%20a%20blanket` });
  expect(planAction(draft({ mode: 'idea', timing: 'fixed', title: ' ' }))).toMatchObject({ kind: 'invalid', field: 'title' });
  expect(planAction(draft({ mode: 'idea', timing: 'fixed', experienceIds: [CATALOG.compatibleShow.id] })))
    .toEqual({ kind: 'send_plan', href: `/plan/new?group=${GROUP_ID}&experience=${CATALOG.compatibleShow.id}` });
  expect(planAction(draft({ mode: 'saved', experienceIds: [CATALOG.flexiblePlace.id] })))
    .toEqual({ kind: 'send_plan', href: `/plan/new?group=${GROUP_ID}&experience=${CATALOG.flexiblePlace.id}` });
  expect(planAction(draft({ mode: 'idea', timing: 'fixed', experienceIds: [CATALOG.compatibleShow.id], repeat: 'monthly' })))
    .toEqual({ kind: 'send_plan', href: `/plan/new?group=${GROUP_ID}&experience=${CATALOG.compatibleShow.id}&repeat=monthly` });
  expect(planAction(draft({ mode: 'saved', experienceIds: quizIds }))).toEqual({ kind: 'start_round', mode: 'quiz', experienceIds: quizIds });
});

test('a round opens the step it is on', () => {
  expect(roundStep({ stage: 'collecting', mode: 'quiz' }, false)).toBe('quiz');
  expect(roundStep({ stage: 'collecting', mode: 'quiz' }, true)).toBe('availability');
  expect(roundStep({ stage: 'collecting', mode: 'find_time' }, false)).toBe('availability');
  expect(roundStep({ stage: 'shortlisting', mode: 'quiz' }, true)).toBe('suggestions');
  expect(roundStep({ stage: 'voting', mode: 'quiz' }, true)).toBe('vote');
  expect(roundStep({ stage: 'cancelled', mode: 'quiz' }, true)).toBe('vote');
});

async function renderScreen(props: { experienceId?: string; ideaTitle?: string } = {}) {
  const onStarted = jest.fn(); const onOpen = jest.fn();
  mockTables.groups = { name: 'Friday Crew' };
  mockTables.group_members = [{ user_id: ana }, { user_id: ben }];
  mockTables.experiences = [{ id: CATALOG.compatibleShow.id, name: CATALOG.compatibleShow.name }, { id: CATALOG.flexiblePlace.id, name: CATALOG.flexiblePlace.name }];
  mockTables.saves = [];
  await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <NewPlanScreen userId={ana} groupId={GROUP_ID} onClose={() => {}} onStarted={onStarted} onOpen={onOpen} {...props} />
  </QueryClientProvider>);
  return { onStarted, onOpen };
}

test('Help us decide sends a quiz over the group’s ideas', async () => {
  fakeServer();
  const { onStarted } = await renderScreen();
  await fireEvent.press(await screen.findByText('Send quiz to 1 member'));
  await waitFor(() => expect(onStarted).toHaveBeenCalledWith(expect.objectContaining({ round_id: 'round-1' })));
  const [, args] = mockRpc.mock.calls.find(([fn]) => fn === 'start_round')!;
  expect(args).toMatchObject({ mode: 'quiz', group_id: GROUP_ID, experience_ids: quizIds, title: 'Saturday hangout' });
});

test('an own idea at a set time opens the send_plan draft, not start_round', async () => {
  fakeServer();
  const { onOpen } = await renderScreen({ experienceId: CATALOG.compatibleShow.id });
  await fireEvent.press(await screen.findByLabelText('I already have an idea'));
  await fireEvent.press(screen.getByText('Continue'));
  await fireEvent.press(screen.getByText('Pick a time'));
  await fireEvent.press(screen.getByText('Send to 1 member'));
  await waitFor(() => expect(onOpen).toHaveBeenCalledWith(`/plan/new?group=${GROUP_ID}&experience=${CATALOG.compatibleShow.id}`));
  expect(mockRpc.mock.calls.some(([fn]) => fn === 'start_round')).toBe(false);
});

test('Plan this on a free-text bucket-list idea opens I already have an idea with the title filled in', async () => {
  fakeServer();
  await renderScreen({ ideaTitle: 'Learn to surf' });
  expect(await screen.findByDisplayValue('Learn to surf')).toBeTruthy();
  expect(screen.getByText('What’s the idea?')).toBeTruthy();
});

test('saved ideas use the current group, and a private idea prefills a free-text proposal', async () => {
  fakeServer();
  const fallback = mockRpc.getMockImplementation()!;
  mockRpc.mockImplementation(async (name, args) => {
    if (name !== 'list_bucket_ideas') return fallback(name, args);
    const mine = args.scope === 'mine';
    return { data: { items: [{
      id: mine ? 'private-idea' : 'shared-idea', experience_id: null,
      title: mine ? 'Private picnic' : 'Group bike ride',
      expired: false, done_at: null,
    }], next_cursor: null }, error: null };
  });
  await renderScreen();
  await fireEvent.press(await screen.findByLabelText('Pick from saved ideas'));
  await fireEvent.press(screen.getByText('Continue'));
  expect(await screen.findByText('Group bike ride')).toBeTruthy();
  expect(screen.queryByText('Private picnic')).toBeNull();
  await fireEvent.press(screen.getByText('Mine'));
  expect(await screen.findByText('Private picnic')).toBeTruthy();
  expect(screen.queryByText('Group bike ride')).toBeNull();
  await fireEvent.press(screen.getByText('Private picnic'));
  expect(await screen.findByDisplayValue('Private picnic')).toBeTruthy();
  expect(mockRpc).toHaveBeenCalledWith('list_bucket_ideas', expect.objectContaining({ scope: 'group', group_id: GROUP_ID }));
  expect(mockRpc).toHaveBeenCalledWith('list_bucket_ideas', expect.objectContaining({ scope: 'mine', group_id: null }));
});

test('Find a time from calendars is a switch, and off sends use_calendars false', async () => {
  fakeServer();
  const { onStarted } = await renderScreen();
  const toggle = await screen.findByLabelText('Find a time from calendars');
  expect(toggle.props.value).toBe(true);
  await fireEvent(toggle, 'valueChange', false);
  expect(screen.getByLabelText('Find a time from calendars').props.value).toBe(false);
  await fireEvent.press(screen.getByText('Send quiz to 1 member'));
  await waitFor(() => expect(onStarted).toHaveBeenCalled());
  const [, args] = mockRpc.mock.calls.find(([fn]) => fn === 'start_round')!;
  expect(args).toMatchObject({ mode: 'quiz', use_calendars: false });
});

test('use_calendars is left out unless the round skips calendars', () => {
  const action = { kind: 'start_round', mode: 'quiz', experienceIds: quizIds } as const;
  expect(startRoundArgs(draft(), action, now)).not.toHaveProperty('use_calendars');
  expect(startRoundArgs(draft({ useCalendars: true }), action, now)).not.toHaveProperty('use_calendars');
  expect(startRoundArgs(draft({ useCalendars: false }), action, now)).toMatchObject({ use_calendars: false });
  // I already have an idea never carries it, even if the switch was turned off before changing mode.
  expect(startRoundArgs(draft({ mode: 'idea', useCalendars: false }), { ...action, mode: 'find_time' }, now)).not.toHaveProperty('use_calendars');
});

test('a saved request whose deadlines have passed is replaced with one made from now', async () => {
  const sentArgs: StartRoundArgs[] = [];
  mockRpc.mockImplementation(async (fn, args) => {
    if (fn !== 'start_round') return { data: null, error: null };
    sentArgs.push(args as StartRoundArgs);
    // The server refuses the old deadlines and accepts new ones.
    if (Date.parse((args as StartRoundArgs).collect_by) <= now.getTime()) return { data: null, error: { message: 'invalid_deadline' } };
    return { data: { round_id: 'round-1', stage: 'collecting', version: 1, contract_version: 2 }, error: null };
  });
  const action = { kind: 'start_round', mode: 'quiz', experienceIds: quizIds } as const;
  const old = new Date(now.getTime() - 3 * 86_400_000);
  const first = requestFor(draft(), action, old);
  const result = await sendRound(ana, first, action, now);
  expect(result.round_id).toBe('round-1');
  expect(sentArgs).toHaveLength(2);
  expect(sentArgs[1].client_key).not.toBe(sentArgs[0].client_key);
  expect(Date.parse(sentArgs[1].collect_by)).toBeGreaterThan(now.getTime());
});

test('Sunday night rolls the weekend and names the actual deadline day', () => {
  const now = new Date('2026-12-07T04:11:00Z');
  expect(rangeDates('this_weekend', now)).toEqual({ start: '2026-12-12', end: '2026-12-13' });
  expect(deadlineLabel('tonight', now)).toBe('Tomorrow at 9:00 PM');
});

test('a custom voting deadline goes to the server as a UTC instant', () => {
  const draft = { ...newPlanDraft(GROUP_ID), deadline: 'custom' as const, customDeadline: '2026-12-07T23:15:00.000Z' };
  const result = startRoundArgs(draft, { kind: 'start_round', mode: 'quiz', experienceIds: [] }, new Date('2026-12-07T18:00:00Z'));
  expect(result.vote_by).toBe('2026-12-07T23:15:00Z');
  expect(Date.parse(result.collect_by)).toBeLessThan(Date.parse(result.vote_by));
});
