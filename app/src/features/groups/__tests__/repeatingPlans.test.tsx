import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { repeatDetail, repeatTitle, stopFailed, type RepeatRow } from '../hub';
import { RepeatingPlans } from '../RepeatingPlans';

type Result = { data: unknown; error: { message: string } | null };
const mockRpc = jest.fn<(name: string, args: Record<string, unknown>) => Promise<Result>>();
jest.mock('../../../lib/supabase', () => ({ supabase: { rpc: (name: string, args: Record<string, unknown>) => mockRpc(name, args) } }));

// Friday 13 November, 8 PM in Austin; two weeks on is Friday 27 November.
const plan: RepeatRow = { kind: 'plan', id: 'p1', title: 'Comedy night', repeat_rule: 'every_2_weeks',
  start_at: '2026-11-14T02:00:00Z', next_at: '2026-11-28T02:00:00Z', can_stop: true };
const round: RepeatRow = { kind: 'round', id: 'r1', title: 'Saturday hangout', repeat_rule: 'weekly',
  start_at: null, next_at: null, can_stop: false };

let rows: RepeatRow[];
beforeEach(() => {
  rows = [plan];
  mockRpc.mockReset();
  mockRpc.mockImplementation(async name => name === 'group_repeats' ? { data: rows, error: null } : { data: null, error: null });
});

function renderRows() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><RepeatingPlans groupId="g1" userId="u1" /></QueryClientProvider>);
}

test('a plan row names the weekday and the next date in Austin time', () => {
  expect(repeatTitle(plan)).toBe('Every other Friday');
  expect(repeatTitle({ ...plan, repeat_rule: 'weekly' })).toBe('Every Friday');
  expect(repeatTitle({ ...plan, repeat_rule: 'monthly' })).toBe('Every month');
  expect(repeatDetail(plan)).toBe('Comedy night · next on Nov 27');
});

test('a round row has no date yet and reads like the New plan picker', () => {
  expect(repeatTitle(round)).toBe('Every week');
  expect(repeatDetail(round)).toBe('Saturday hangout · repeats once the plan is confirmed');
});

test('server refusals read in words', () => {
  expect(stopFailed({ message: 'not_organizer' })).toMatch(/Only the person who made this plan/);
  expect(stopFailed({ message: 'round_not_active' })).toMatch(/just confirmed/);
  expect(stopFailed(new Error('offline'))).toBe('Couldn’t stop repeating. Try again.');
});

test('turning the switch off asks first, then stops the plan and refreshes the rows', async () => {
  await renderRows();
  const toggle = await screen.findByLabelText('Every other Friday, Comedy night, repeating. Turn off to stop repeating');
  await fireEvent(toggle, 'valueChange', false);
  expect(screen.getByText('No more “Every other Friday” plans will be created.')).toBeTruthy();
  expect(mockRpc).not.toHaveBeenCalledWith('set_repeat', expect.anything());

  rows = [];
  await fireEvent.press(screen.getByRole('button', { name: 'Stop repeating' }));
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('set_repeat', { plan_id: 'p1', rule: null }));
  await waitFor(() => expect(screen.queryByText('Every other Friday')).toBeNull());
});

test('Cancel keeps the plan repeating', async () => {
  await renderRows();
  await fireEvent(await screen.findByLabelText(/Turn off to stop repeating/), 'valueChange', false);
  await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
  expect(mockRpc).not.toHaveBeenCalledWith('set_repeat', expect.anything());
  expect(screen.getByText('Every other Friday')).toBeTruthy();
});

test('a round is stopped through its own call; members who did not make it see no switch', async () => {
  rows = [{ ...round, can_stop: true }, { ...round, id: 'r2', title: 'Brunch' }];
  await renderRows();
  await fireEvent(await screen.findByLabelText('Every week, Saturday hangout, repeating. Turn off to stop repeating'), 'valueChange', false);
  await fireEvent.press(screen.getByRole('button', { name: 'Stop repeating' }));
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('stop_round_repeat', { round_id: 'r1' }));
  expect(screen.queryByLabelText(/Brunch, repeating/)).toBeNull();
});

test('a failed stop keeps the sheet open with the reason', async () => {
  mockRpc.mockImplementation(async name => name === 'group_repeats'
    ? { data: rows, error: null } : { data: null, error: { message: 'not_organizer' } });
  await renderRows();
  await fireEvent(await screen.findByLabelText(/Turn off to stop repeating/), 'valueChange', false);
  await fireEvent.press(screen.getByRole('button', { name: 'Stop repeating' }));
  expect(await screen.findByText(/Only the person who made this plan/)).toBeTruthy();
});

test('loading, empty and error states', async () => {
  rows = [];
  const empty = await renderRows();
  await waitFor(() => expect(screen.queryByText(/repeat/i)).toBeNull());
  expect(mockRpc).toHaveBeenCalledWith('group_repeats', { group_id: 'g1' });
  await empty.unmount();

  // Held until the loading line has been checked, so a fast reply can't skip past it.
  let fail = () => {};
  mockRpc.mockImplementation(() => new Promise(resolve => {
    fail = () => resolve({ data: null, error: { message: 'offline' } });
  }));
  await renderRows();
  expect(screen.getByText('Loading repeating plans…')).toBeTruthy();
  fail();
  expect(await screen.findByText('Couldn’t load repeating plans.')).toBeTruthy();
});
