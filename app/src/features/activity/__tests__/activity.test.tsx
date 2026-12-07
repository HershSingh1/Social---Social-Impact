import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import type { ActivityItem, ActivityPage } from '../api';
import ActivityScreen from '../ActivityScreen';
import { ago, localWhen, sections, toRow } from '../model';

type Result = { data: unknown; error: { message: string } | null };
const mockRpc = jest.fn<(fn: string, args: Record<string, unknown>) => Promise<Result>>();
jest.mock('../../../lib/supabase', () => ({ supabase: { rpc: (fn: string, args: Record<string, unknown>) => mockRpc(fn, args) } }));
const mockPush = jest.fn();
jest.mock('expo-router', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories can't use import
  const { useEffect } = require('react');
  return { useRouter: () => ({ push: (p: string) => mockPush(p) }), useFocusEffect: (cb: () => void) => { useEffect(cb, [cb]); } };
});

const NOW = Date.parse('2026-12-05T18:00:00Z');
const PLAN = '6f1c2a40-8b1e-4d6a-9c3b-1a2b3c4d5e6f';
const PICK = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

const item = (over: Partial<ActivityItem> & Pick<ActivityItem, 'id' | 'kind'>): ActivityItem => ({
  category: 'updates', created_at: '2026-12-05T17:58:00Z', read_at: null, available: true, ...over,
});
const invite = item({ id: 'a1', kind: 'plan_sent', category: 'invites', plan_id: PLAN, group_name: 'Crew', actor_name: 'Maya',
  subject: 'Sketch and stroll', at_time: '2026-12-09T20:00:00Z', target_state: 'sent', my_status: 'awaiting' });
const closing = item({ id: 'a2', kind: 'pick_closing', category: 'reminders', pick_id: PICK, group_name: 'Crew', actor_name: 'Maya',
  subject: 'Saturday hangout', at_time: '2026-12-05T19:00:00Z', target_state: 'open', my_status: 'not_voted', created_at: '2026-12-05T17:00:00Z' });
const result = item({ id: 'a3', kind: 'pick_result', pick_id: PICK, group_name: 'Crew', subject: 'Saturday hangout',
  target_state: 'closed', my_status: 'voted', read_at: '2026-12-05T17:30:00Z', created_at: '2026-12-04T10:00:00Z' });
const gone = item({ id: 'a4', kind: 'plan_sent', category: 'invites', available: false, created_at: '2026-12-03T10:00:00Z' });

const page = (items: ActivityItem[], next: ActivityPage['next_cursor'] = null, unread = items.filter(i => i.read_at === null).length): Result =>
  ({ data: { items, next_cursor: next, unread_count: unread }, error: null });

async function show() {
  return await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{
    <ActivityScreen /> as ReactNode}</QueryClientProvider>);
}

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'], now: NOW });
  mockPush.mockReset();
  mockRpc.mockReset().mockImplementation(async fn => fn === 'list_activity' ? page([invite, closing, result, gone]) : { data: 0, error: null });
});

test('relative ages read in words', () => {
  expect(ago('2026-12-05T17:59:40Z', NOW)).toBe('just now');
  expect(ago('2026-12-05T17:55:00Z', NOW)).toBe('5m ago');
  expect(ago('2026-12-05T15:00:00Z', NOW)).toBe('3h ago');
  expect(ago('2026-12-03T18:00:00Z', NOW)).toBe('2d ago');
});

test('a row says what happened, to whom, and offers the one action that is still open', () => {
  const inviteRow = toRow(invite, NOW);
  expect(inviteRow.title).toBe('Maya invited you: Sketch and stroll');
  expect(inviteRow.person).toBe('Maya');
  expect(inviteRow.href).toBe(`/plan/${PLAN}`);
  expect(inviteRow.action).toEqual({ label: 'Reply', href: `/plan/${PLAN}` });
  expect(toRow({ ...invite, my_status: 'going' }, NOW).action).toBeNull();
  expect(toRow({ ...invite, my_status: 'going' }, NOW).detail).toContain('you’re going');

  const reminder = toRow(closing, NOW);
  expect(reminder.title).toBe('Voting closes in 1 h');
  expect(reminder.detail).toBe('Saturday hangout · Crew · you haven’t voted');
  expect(reminder.action).toEqual({ label: 'Vote', href: `/pick/${PICK}` });
  expect(toRow({ ...closing, my_status: 'voted' }, NOW).action).toBeNull();
  expect(toRow({ ...closing, target_state: 'closed' }, NOW).title).toBe('Voting has closed');
});

test('a row the viewer lost access to has no target and no names', () => {
  const row = toRow(gone, NOW);
  expect(row).toMatchObject({ title: 'No longer available', available: false, href: null, action: null, person: null });
  expect(JSON.stringify(row)).not.toMatch(/Maya|Sketch|Crew/);
});

test('a plan’s time carries its date, a missing organizer is left out, and a cancelled plan says so (F19)', () => {
  // The device's own zone: noon UTC is Wednesday from Hawaii to Japan, so CI in UTC and a laptop in Austin agree.
  expect(localWhen('2026-12-09T12:00:00Z')).toMatch(/^Wed, Dec 9 · \d{1,2} (AM|PM)$/);
  expect(localWhen('2026-12-09T12:30:00Z')).toMatch(/^Wed, Dec 9 · \d{1,2}:30 (AM|PM)$/);
  const orphan = toRow({ ...invite, actor_name: null }, NOW);
  expect(orphan.title).toBe('You’re invited to Sketch and stroll');
  expect(orphan.person).toBeNull();
  const cancelled = toRow({ ...invite, my_status: 'going', target_state: 'cancelled' }, NOW);
  expect(cancelled.detail).toContain('cancelled');
  expect(cancelled.detail).not.toContain('you’re going');
});

test('unread rows sit under New, the rest under Earlier, and an empty list has no sections', () => {
  const rows = [invite, closing, result].map(i => toRow(i, NOW));
  expect(sections(rows).map(s => [s.title, s.rows.length])).toEqual([['New', 2], ['Earlier', 1]]);
  expect(sections([])).toEqual([]);
});

test('the feed lists the rows in New and Earlier, asks for the first page of All, and shows the vote button', async () => {
  await show();
  expect(await screen.findByText('Maya invited you: Sketch and stroll')).toBeTruthy();
  expect(screen.getByText('New')).toBeTruthy();
  expect(screen.getByText('Earlier')).toBeTruthy();
  expect(mockRpc).toHaveBeenCalledWith('list_activity', { filter: 'all', cursor: null, limit: 20 });
  expect(screen.getByLabelText('Vote: Voting closes in 1 h')).toBeTruthy();
  expect(screen.getByLabelText(/^New\. Maya invited you/)).toBeTruthy();
});

test('Invites and Reminders ask the server for their own segment', async () => {
  await show();
  await screen.findByText('Earlier');
  await fireEvent.press(screen.getByRole('tab', { name: 'Invites' }));
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('list_activity', { filter: 'invites', cursor: null, limit: 20 }));
  expect(screen.getByRole('tab', { name: 'Invites' }).props.accessibilityState.selected).toBe(true);
  await fireEvent.press(screen.getByRole('tab', { name: 'Reminders' }));
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('list_activity', { filter: 'reminders', cursor: null, limit: 20 }));
});

test('tapping a row marks it read and opens its plan; the button opens the vote', async () => {
  await show();
  await fireEvent.press(await screen.findByLabelText(/^New\. Maya invited you/));
  expect(mockPush).toHaveBeenCalledWith(`/plan/${PLAN}`);
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('mark_activity_read', { ids: ['a1'], mark_all: false }));
  await fireEvent.press(screen.getByLabelText('Vote: Voting closes in 1 h'));
  expect(mockPush).toHaveBeenLastCalledWith(`/pick/${PICK}`);
});

test('a stale item opens a recoverable "no longer available" sheet instead of a screen', async () => {
  await show();
  await fireEvent.press(await screen.findByLabelText(/No longer available/));
  expect(await screen.findByText(/Nothing else about it is shown/)).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('mark_activity_read', { ids: ['a4'], mark_all: false }));
  await fireEvent.press(screen.getByLabelText('Back to Activity'));
  await waitFor(() => expect(screen.queryByText(/Nothing else about it is shown/)).toBeNull());
  expect(screen.getByText('Maya invited you: Sketch and stroll')).toBeTruthy();
});

test('Mark all read clears every segment through one call', async () => {
  await show();
  await fireEvent.press(await screen.findByLabelText('Mark all read'));
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('mark_activity_read', { ids: null, mark_all: true }));
});

test('older items load on Show more, with the cursor the server gave', async () => {
  const cursor = { created_at: '2026-12-04T10:00:00Z', id: 'a3' };
  mockRpc.mockImplementation(async (fn, args) => {
    if (fn !== 'list_activity') return { data: 0, error: null };
    return args.cursor ? page([result], null, 0) : page([invite], cursor, 1);
  });
  await show();
  await screen.findByText('Maya invited you: Sketch and stroll');
  expect(screen.queryByText('The vote result is in')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Show more'));
  expect(await screen.findByText('The vote result is in')).toBeTruthy();
  expect(mockRpc).toHaveBeenCalledWith('list_activity', { filter: 'all', cursor, limit: 20 });
  expect(screen.queryByLabelText('Show more')).toBeNull();
});

test('nothing yet shows the empty state, per segment', async () => {
  mockRpc.mockResolvedValue(page([]));
  await show();
  expect(await screen.findByText('No activity yet')).toBeTruthy();
  expect(screen.getByText('Invites, votes and reminders from your groups show up here.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', { name: 'Reminders' }));
  expect(await screen.findByText('No reminders')).toBeTruthy();
});

test('a failed first load offers Try again, and retrying loads the feed', async () => {
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'offline' } });
  await show();
  expect(await screen.findByText('Couldn’t load activity')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Try again'));
  expect(await screen.findByText('Maya invited you: Sketch and stroll')).toBeTruthy();
});

test('a failed refresh keeps the rows on screen and says so', async () => {
  await show();
  await screen.findByText('Maya invited you: Sketch and stroll');
  mockRpc.mockResolvedValue({ data: null, error: { message: 'offline' } });
  await act(async () => { await screen.getByTestId('activity-scroll').props.refreshControl.props.onRefresh(); });
  expect(await screen.findByText('Couldn’t refresh activity')).toBeTruthy();
  expect(screen.getByText('Maya invited you: Sketch and stroll')).toBeTruthy();
  mockRpc.mockImplementation(async () => page([invite, closing, result, gone]));
  await fireEvent.press(screen.getByLabelText(/^Try again/));
  await waitFor(() => expect(screen.queryByText('Couldn’t refresh activity')).toBeNull());
  expect(screen.getByText('Maya invited you: Sketch and stroll')).toBeTruthy();
});

test('the settings button opens notification settings', async () => {
  await show();
  await fireEvent.press(await screen.findByLabelText('Notification settings'));
  expect(mockPush).toHaveBeenCalledWith('/notification-settings');
});
