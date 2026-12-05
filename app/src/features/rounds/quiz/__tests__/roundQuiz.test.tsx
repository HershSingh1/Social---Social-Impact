import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ACTORS, CATALOG, GROUP_ID, ROUND_ID, START_ROUND } from '../../fixtures/golden';
import { completionText, nextUnanswered, rebase, type QuizActivity } from '../quiz';
import { RoundQuizScreen } from '../RoundQuizScreen';

type Result = { data: unknown; error: { message: string; details?: string } | null };
const mockRpc = jest.fn<(fn: string, args: Record<string, unknown>) => Promise<Result>>();
const mockTables: Record<string, unknown> = {};
function mockBuilder(table: string) {
  const result = () => ({ data: mockTables[table], error: null });
  const b: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'is', 'in', 'order', 'limit']) b[m] = () => b;
  b.maybeSingle = async () => result();
  b.then = (resolve: (r: Result) => unknown) => Promise.resolve(result()).then(resolve);
  return b;
}
jest.mock('../../../../lib/supabase', () => ({ supabase: {
  from: (table: string) => mockBuilder(table),
  // Names for the "who has finished" avatar stack are a side read; the tests count only the quiz writes.
  rpc: (fn: string, args: Record<string, unknown>) => fn === 'get_profile_cards'
    ? Promise.resolve({ data: ((args.user_ids ?? []) as string[]).map(user_id => ({ user_id, display_name: 'Ben Cho', avatar_path: null })), error: null })
    : mockRpc(fn, args),
} }));

const { ana, ben } = ACTORS;
const [show, friday, park] = START_ROUND.experience_ids;
const catalog = [CATALOG.compatibleShow, CATALOG.fridayOnlyShow, CATALOG.flexiblePlace];

function seed(answers: { experience_id: string; value: string }[], version = 0, submitted = false) {
  mockTables.planning_rounds = { title: 'Weekend plan', group_id: GROUP_ID };
  mockTables.groups = { name: 'Friday Crew' };
  mockTables.round_activities = START_ROUND.experience_ids.map((experience_id, i) => ({ experience_id, position: i + 1 }));
  mockTables.experiences = catalog.map(e => ({ id: e.id, name: e.name, category: e.category, image_url: null,
    duration_min: 120, price_kind: 'exact', price_min: 25, price_max: null }));
  mockTables.round_quiz_answers = answers;
  mockTables.round_members = [
    { user_id: ana, quiz_version: version, quiz_submitted_at: submitted ? '2026-12-07T15:10:00Z' : null },
    { user_id: ben, quiz_version: 2, quiz_submitted_at: '2026-12-07T15:05:00Z' },
  ];
}

beforeEach(() => { mockRpc.mockReset(); });

async function open() {
  const onBack = jest.fn();
  await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <RoundQuizScreen userId={ana} roundId={ROUND_ID} onClose={() => {}} onBack={onBack} />
  </QueryClientProvider>);
  return onBack;
}
const quizCalls = () => mockRpc.mock.calls.filter(([fn]) => fn === 'put_round_quiz').map(([, args]) => args);

test('aggregate completion reads "4 of 6 friends have finished"', () => {
  expect(completionText(4, 6)).toBe('4 of 6 friends have finished');
});

test('resume finds the next unanswered card, wrapping past the end', () => {
  const acts = START_ROUND.experience_ids.map(id => ({ id }) as QuizActivity);
  expect(nextUnanswered(acts, { [show]: 'yes' })).toBe(1);
  expect(nextUnanswered(acts, { [friday]: 'no' }, 2)).toBe(2);
  expect(nextUnanswered(acts, { [park]: 'no' }, 2)).toBe(0);
  expect(nextUnanswered(acts, { [show]: 'yes', [friday]: 'no', [park]: 'maybe' })).toBe(-1);
  expect(rebase({ [show]: 'yes', [friday]: 'no' }, { [friday]: 'maybe' })).toEqual({ [show]: 'yes', [friday]: 'maybe' });
});

test('opens at the next unanswered card and answers go to this round only, never set_interests', async () => {
  seed([{ experience_id: show, value: 'yes' }], 1);
  let version = 1;
  mockRpc.mockImplementation(async (_fn, args) => {
    version += 1;
    return { data: { answer_version: version, completed: args.complete ? 2 : 1, eligible: 2, submitted: Boolean(args.complete) }, error: null };
  });
  const onBack = await open();
  expect(await screen.findByText('Question 2 of 3')).toBeTruthy();
  expect(screen.getByText(CATALOG.fridayOnlyShow.name)).toBeTruthy();
  expect(screen.getByText('1 of 2 friends have finished')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('No'));
  await waitFor(() => expect(quizCalls()).toHaveLength(1));
  await fireEvent.press(await screen.findByLabelText('Maybe'));
  expect(await screen.findByText('Quiz done')).toBeTruthy();
  expect(quizCalls()).toEqual([
    { round_id: ROUND_ID, answers: [{ experience_id: friday, value: 'no' }], complete: false, expected_answer_version: 1 },
    { round_id: ROUND_ID, answers: [{ experience_id: park, value: 'maybe' }], complete: true, expected_answer_version: 2 },
  ]);
  expect(mockRpc.mock.calls.map(([fn]) => fn)).not.toContain('set_interests');
  expect(screen.getByText('2 of 2 friends have finished')).toBeTruthy();
  await fireEvent.press(screen.getByText('Back to Friday Crew'));
  expect(onBack).toHaveBeenCalledWith(GROUP_ID);
});

test('stale_answer refetches, keeps the unsent answer and sends it on the new version', async () => {
  seed([], 0);
  mockRpc.mockImplementationOnce(async () => {
    // Another phone answered the show in the meantime.
    seed([{ experience_id: show, value: 'maybe' }], 3);
    return { data: null, error: { message: 'stale_answer', details: '3' } };
  }).mockImplementation(async () => ({ data: { answer_version: 4, completed: 1, eligible: 2, submitted: false }, error: null }));
  await open();
  await fireEvent.press(await screen.findByLabelText('Yes'));
  await waitFor(() => expect(quizCalls()).toHaveLength(2));
  expect(quizCalls()[1]).toEqual({ round_id: ROUND_ID, answers: [{ experience_id: show, value: 'yes' }], complete: false, expected_answer_version: 3 });
  expect(screen.getByText('Question 2 of 3')).toBeTruthy();
});

test('a finished quiz opens on the done view', async () => {
  seed(START_ROUND.experience_ids.map(experience_id => ({ experience_id, value: 'yes' })), 3, true);
  await open();
  expect(await screen.findByText('Quiz done')).toBeTruthy();
  expect(screen.getByText('2 of 2 friends have finished')).toBeTruthy();
  expect(mockRpc).not.toHaveBeenCalled();
});
test('the avatar stack names who has finished', async () => {
  seed([], 0);
  await open();
  expect(await screen.findByLabelText('Ben Cho')).toBeTruthy();
});
