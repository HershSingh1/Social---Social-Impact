import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { chosenInterests, interestAnswers } from '../interests';
import { ProfileScreen } from '../ProfileScreen';

type Result = { data?: unknown; error: { message: string } | null };
const mockRpc = jest.fn<(fn: string, args?: unknown) => Promise<Result>>();
const mockProfile = jest.fn<() => Promise<Result>>();
const mockInterests = jest.fn<() => Promise<Result>>();
jest.mock('../../../lib/supabase', () => ({ supabase: {
  auth: { getUser: async () => ({ data: { user: { id: 'me' } }, error: null }) },
  rpc: (fn: string, args?: unknown) => mockRpc(fn, args),
  from: (table: string) => ({ select: () => table === 'interests' ? mockInterests()
    : { eq: () => ({ single: () => mockProfile() }) } }),
} }));
jest.mock('expo-calendar', () => ({}));
jest.mock('../../notifications/register', () => ({ unregisterPhone: async () => {} }));
// eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories can't use import
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const mockPush = jest.fn();
let mockFocus: () => void = () => {};
jest.mock('expo-router', () => ({
  router: { push: (path: string) => mockPush(path) },
  useFocusEffect: (callback: () => void) => { mockFocus = callback; },
}));

const header = { display_name: 'Maya Lin', username: 'maya_k', city: 'Austin, TX', avatar_path: null, age: 30 };
const summary = (plans: number, places: number, groups: number, level: number) =>
  ({ data: [{ plans_done: plans, places_visited: places, groups, level }], error: null });
const answers = (entries: Record<string, string>) =>
  ({ data: Object.entries(entries).map(([category, answer]) => ({ category, answer })), error: null });

const show = async ({ settled = true } = {}) => {
  await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ProfileScreen userId="me" /></QueryClientProvider>);
  if (settled) await waitFor(() => expect(screen.queryByLabelText(/^Loading/)).toBeNull());
};
const tap = (name: string | RegExp) => act(async () => fireEvent.press(screen.getByRole('button', { name })));
const saveButton = () => screen.getByRole('button', { name: 'Save' });

beforeEach(() => {
  jest.clearAllMocks();
  mockProfile.mockResolvedValue({ data: header, error: null });
  mockRpc.mockImplementation(async fn => fn === 'profile_summary' ? summary(23, 17, 4, 3) : { data: null, error: null });
  mockInterests.mockResolvedValue(answers({ brunch: 'yes', concerts: 'yes', markets: 'yes', film: 'maybe' }));
});

test('the header names the person and links to Settings; stats and the level card show the numbers from the server', async () => {
  await show();
  expect(screen.getByText('Maya Lin')).toBeTruthy();
  expect(screen.getByText('@maya_k · Austin, TX')).toBeTruthy();
  expect(screen.getByLabelText('23 plans done')).toBeTruthy();
  expect(screen.getByLabelText('17 places visited')).toBeTruthy();
  expect(screen.getByLabelText('4 groups')).toBeTruthy();
  expect(screen.getByText('Explorer · Level 3')).toBeTruthy();
  expect(screen.getByText('7 more plans to reach Trailblazer')).toBeTruthy();
  expect(mockRpc).toHaveBeenCalledWith('profile_summary', undefined);
  await tap('Settings');
  expect(mockPush).toHaveBeenCalledWith('/settings');
});

test('a person with no attended plans sees zeros, the first level and a hint, not an error', async () => {
  mockRpc.mockImplementation(async fn => fn === 'profile_summary' ? summary(0, 0, 0, 1) : { data: null, error: null });
  await show();
  expect(screen.getByLabelText('0 plans done')).toBeTruthy();
  expect(screen.getByLabelText('0 places visited')).toBeTruthy();
  expect(screen.getByLabelText('0 groups')).toBeTruthy();
  expect(screen.getByText('Newcomer · Level 1')).toBeTruthy();
  expect(screen.getByText('5 more plans to reach Regular')).toBeTruthy();
  expect(screen.getByText('Plans you went to show up here.')).toBeTruthy();
  expect(screen.queryByText(/Couldn’t/)).toBeNull();
});

test('the level card opens the levels sheet with every threshold and where you are', async () => {
  await show();
  await tap(/^Explorer · Level 3/);
  const rows = ['Newcomer. Level 1 · 0 plans. Reached', 'Regular. Level 2 · 5 plans. Reached', 'Explorer. Level 3 · 15 plans · you’re here. Reached',
    'Trailblazer. Level 4 · 30 plans. Not reached yet', 'Legend. Level 5 · 50 plans. Not reached yet'];
  for (const label of rows) expect(screen.getByLabelText(label)).toBeTruthy();
  expect(screen.getByText('Finishing a plan using Figo increases your level')).toBeTruthy();
  await tap('Close Levels');
  expect(screen.queryByText('Finishing a plan using Figo increases your level')).toBeNull();
});

test('interests show as chips; Edit opens the sheet, and Save stays off until three are picked', async () => {
  await show();
  for (const label of ['Brunch', 'Concerts', 'Markets']) expect(screen.getByText(label)).toBeTruthy();
  expect(screen.queryByText('Film')).toBeNull();
  await tap('Edit interests');
  expect(screen.getByText('Pick at least three.')).toBeTruthy();
  expect(saveButton().props.accessibilityState.disabled).toBe(false);
  await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Markets' })));
  expect(saveButton().props.accessibilityState.disabled).toBe(true);
  expect(screen.getByText('2 selected. 1 more to save.')).toBeTruthy();
  await act(async () => fireEvent.press(saveButton()));
  expect(mockRpc).not.toHaveBeenCalledWith('set_interests', expect.anything());
  await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Hiking' })));
  expect(saveButton().props.accessibilityState.disabled).toBe(false);
  expect(screen.getByText('3 selected.')).toBeTruthy();
});

test('saving sends the Yes list with the quiz’s Maybe answers kept, closes the sheet and shows the new chips', async () => {
  await show();
  await tap('Edit interests');
  await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Markets' })));
  await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Hiking' })));
  await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Comedy' })));
  await tap('Save');
  expect(mockRpc).toHaveBeenCalledWith('set_interests', { answers: { film: 'maybe', brunch: 'yes', concerts: 'yes', hiking: 'yes', comedy: 'yes' } });
  expect(screen.queryByText('Pick at least three.')).toBeNull();
  expect(screen.getByText('Hiking')).toBeTruthy();
  expect(screen.queryByText('Markets')).toBeNull();
});

test('a failed save keeps the sheet and the picks and says so under the button', async () => {
  mockRpc.mockImplementation(async fn => fn === 'set_interests' ? { error: { message: 'down' } } : summary(23, 17, 4, 3));
  await show();
  await tap('Edit interests');
  await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Hiking' })));
  await tap('Save');
  expect(screen.getByText(/Couldn’t save your interests/)).toBeTruthy();
  expect(screen.getByRole('checkbox', { name: 'Hiking' }).props.accessibilityState.checked).toBe(true);
});

test('with no interests the section offers to add them', async () => {
  mockInterests.mockResolvedValue(answers({ film: 'maybe' }));
  await show();
  expect(screen.getByText('No interests yet')).toBeTruthy();
  await tap('Add interests');
  expect(screen.getByText('Pick at least three.')).toBeTruthy();
  expect(saveButton().props.accessibilityState.disabled).toBe(true);
});

test('a stats failure with nothing loaded says so and Try again loads them', async () => {
  mockRpc.mockResolvedValueOnce({ error: { message: 'down' } });
  await show();
  expect(screen.getByText('Couldn’t load your stats.')).toBeTruthy();
  expect(screen.getByText('Maya Lin')).toBeTruthy();
  await tap('Try again');
  expect(await screen.findByLabelText('23 plans done')).toBeTruthy();
});

test('a failed refresh keeps what was on screen and offers Try again', async () => {
  await show();
  mockRpc.mockImplementation(async fn => fn === 'profile_summary' ? { error: { message: 'down' } } : { data: null, error: null });
  await act(async () => mockFocus());
  expect(await screen.findByText('Couldn’t refresh')).toBeTruthy();
  expect(screen.getByLabelText('23 plans done')).toBeTruthy();
  expect(screen.getByText('Explorer · Level 3')).toBeTruthy();
  mockRpc.mockImplementation(async fn => fn === 'profile_summary' ? summary(24, 17, 4, 3) : { data: null, error: null });
  await tap('Try again: couldn’t refresh');
  expect(await screen.findByLabelText('24 plans done')).toBeTruthy();
  expect(screen.queryByText('Couldn’t refresh')).toBeNull();
});

test('while the first load is in flight the screen says what is loading', async () => {
  mockProfile.mockReturnValue(new Promise(() => {}));
  await show({ settled: false });
  expect(screen.getByLabelText('Loading your profile…')).toBeTruthy();
});

test('saving interests keeps Maybe and No answers the quiz saved and drops a chip that was switched off', () => {
  const old = { brunch: 'yes', coffee: 'yes', film: 'maybe', hiking: 'no' } as const;
  expect(interestAnswers(old, ['brunch', 'film', 'markets'])).toEqual({ brunch: 'yes', film: 'yes', markets: 'yes', hiking: 'no' });
  expect(chosenInterests(old)).toEqual(['brunch', 'coffee']);
});
