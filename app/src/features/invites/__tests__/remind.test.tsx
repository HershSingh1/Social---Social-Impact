// TEC-173 (A4): the lobby's "Not joined yet" card and its reminder copy.
import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { NotJoinedCard } from '../NotJoinedCard';
import { invitedAgo, reminderNotice, remindedAgo } from '../remind';

type Reply = { data: unknown; error: { message: string } | null };
const mockRpc = jest.fn<(fn: string, args: Record<string, unknown>) => Promise<Reply>>();
jest.mock('../../../lib/supabase', () => ({ supabase: { rpc: (fn: string, args: Record<string, unknown>) => mockRpc(fn, args) } }));
let mockUuid = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `key-${++mockUuid}` }));

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const row = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  invite_id: `i-${id}`, recipient_id: id, display_name: name, avatar_path: null, invited_at: hoursAgo(14),
  last_reminded_at: null, can_remind: true, ...over,
});
let list: unknown[];
let remindReply: () => Reply;

beforeEach(() => {
  mockUuid = 0;
  list = [row('sam', 'Sam Patel'), row('priya', 'Priya Nair')];
  remindReply = () => ({ data: { sent_count: 1, skipped_count: 0 }, error: null });
  mockRpc.mockReset().mockImplementation(async (fn) => fn === 'list_group_invites' ? { data: list, error: null } : remindReply());
});

const onNotice = jest.fn<(m: string) => void>();
function show() {
  onNotice.mockReset();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><NotJoinedCard groupId="g1" onNotice={onNotice} /></QueryClientProvider>);
}
const press = (name: string) => act(async () => fireEvent.press(screen.getByRole('button', { name })));
const calls = (fn: string) => mockRpc.mock.calls.filter(([name]) => name === fn);

test('lists who has not joined, with Remind per person and Remind all', async () => {
  await show();
  expect(await screen.findByText('Not joined yet')).toBeTruthy();
  expect(screen.getByText('Sam Patel')).toBeTruthy();
  expect(screen.getAllByText('Invited 14 hours ago').length).toBe(2);
  expect(screen.getByRole('button', { name: 'Remind Sam Patel' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Remind all 2 people' })).toBeTruthy();
});

test('Remind sends one reminder to that one invite and says who', async () => {
  await show();
  await screen.findByText('Sam Patel');
  await press('Remind Sam Patel');
  expect(calls('remind_recipients')).toEqual([['remind_recipients',
    { context_id: 'g1', kind: 'group_invite', recipient_ids: ['sam'], all_pending: false, client_key: 'key-1' }]]);
  expect(onNotice).toHaveBeenCalledWith('Reminder sent to Sam');
});

test('Remind all names no one and reports the count the server returns', async () => {
  remindReply = () => ({ data: { sent_count: 1, skipped_count: 1 }, error: null });
  await show();
  await screen.findByText('Sam Patel');
  await press('Remind all 2 people');
  expect(calls('remind_recipients')[0][1]).toMatchObject({ recipient_ids: null, all_pending: true });
  expect(onNotice).toHaveBeenCalledWith('Reminder sent to 1 person. 1 not sent: reminded in the last 24 hours, or already answered.');
});

test('a failed reminder says so and the retry reuses the same key, so it cannot remind twice', async () => {
  remindReply = () => ({ data: null, error: { message: 'network' } });
  await show();
  await screen.findByText('Sam Patel');
  await press('Remind Sam Patel');
  expect(await screen.findByText('Couldn’t send the reminder. Try again.')).toBeTruthy();
  remindReply = () => ({ data: { sent_count: 1, skipped_count: 0 }, error: null });
  await press('Remind Sam Patel');
  expect(calls('remind_recipients').map(([, args]) => args.client_key)).toEqual(['key-1', 'key-1']);
  expect(onNotice).toHaveBeenCalledWith('Reminder sent to Sam');
});

test('a person reminded recently shows when, in words', async () => {
  list = [row('sam', 'Sam Patel', { last_reminded_at: hoursAgo(3) }), row('priya', 'Priya Nair')];
  await show();
  expect(await screen.findByText('Reminded 3 hours ago')).toBeTruthy();
});

test('a member who did not send an invite sees the person but no Remind button', async () => {
  list = [row('sam', 'Sam Patel', { can_remind: false })];
  await show();
  expect(await screen.findByText('Sam Patel')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Remind/ })).toBeNull();
});

test('one remindable person has Remind but no Remind all', async () => {
  list = [row('sam', 'Sam Patel')];
  await show();
  await screen.findByText('Sam Patel');
  expect(screen.queryByRole('button', { name: /Remind all/ })).toBeNull();
});

test('nobody pending shows nothing', async () => {
  list = [];
  await show();
  await act(async () => {});
  expect(screen.queryByText('Not joined yet')).toBeNull();
});

test('a failed load offers Try again and does not look like an empty list', async () => {
  mockRpc.mockImplementationOnce(async () => ({ data: null, error: { message: 'down' } }));
  await show();
  expect(await screen.findByText('Couldn’t load invitations')).toBeTruthy();
  await press('Try again: couldn’t load invitations');
  expect(await screen.findByText('Sam Patel')).toBeTruthy();
});

test('the screen never reads contacts and sends no names or codes to the server', async () => {
  await show();
  await screen.findByText('Sam Patel');
  await press('Remind Sam Patel');
  expect(JSON.stringify(mockRpc.mock.calls)).not.toMatch(/Sam Patel|code|phone/i);
});

test('nothing sent says so without claiming why, and the list is refreshed', async () => {
  remindReply = () => ({ data: { sent_count: 0, skipped_count: 1 }, error: null });
  await show();
  await screen.findByText('Sam Patel');
  const listCalls = () => calls('list_group_invites').length;
  const before = listCalls();
  await press('Remind Sam Patel');
  expect(onNotice).toHaveBeenCalledWith('No reminder was sent to Sam. They may have been reminded in the last 24 hours, or already joined or answered.');
  expect(listCalls()).toBeGreaterThan(before);
});

test('copy: nothing sent is neutral and never blames the 24-hour limit alone', () => {
  expect(reminderNotice({ sent: 0, skipped: 1 }, ['Sam'])).toBe('No reminder was sent to Sam. They may have been reminded in the last 24 hours, or already joined or answered.');
  expect(reminderNotice({ sent: 0, skipped: 3 }, [])).toBe('No reminders were sent. They may have been reminded in the last 24 hours, or already joined or answered.');
  expect(invitedAgo(hoursAgo(49))).toBe('Invited 2 days ago');
  expect(remindedAgo(hoursAgo(0))).toBe('Reminded just now');
});
