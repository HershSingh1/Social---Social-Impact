import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { NewGroupScreen } from '../NewGroupScreen';
import { inviteMessage } from '../../invites/message';

type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
const mockRpc = jest.fn<Rpc>();
let mockCode: string | null = 'K7Q2MX';
const mockPick = jest.fn<() => Promise<unknown>>();
jest.mock('../../../lib/supabase', () => {
  const builder: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'is', 'gt', 'order', 'limit', 'in']) builder[m] = () => builder;
  builder.maybeSingle = () => Promise.resolve({ data: mockCode ? { code: mockCode, expires_at: '2026-11-25T00:00:00Z' } : null, error: null });
  builder.then = (resolve: (r: unknown) => unknown) => Promise.resolve({ data: [{ group_id: 'g0', user_id: 'maya' }], error: null }).then(resolve);
  return { supabase: { rpc: (fn: string, args: Record<string, unknown>) => mockRpc(fn, args), from: () => builder } };
});
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
const mockSendText = jest.fn<(numbers: string[], body: string) => Promise<string>>(async () => 'sent');
jest.mock('../../invites/contacts', () => ({ pickContact: () => mockPick(), canSendText: async () => true, sendText: (n: string[], b: string) => mockSendText(n, b) }));
let mockUuid = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `key-${++mockUuid}` }));

const created = { data: { group_id: 'g1', code: 'K7Q2MX', expires_at: '2026-11-25T00:00:00Z' }, error: null };
const cards = { data: [{ user_id: 'maya', display_name: 'Maya Kim', avatar_path: null }], error: null };
const typeName = (text: string) => fireEvent.changeText(screen.getByLabelText('Group name'), text);
const tapCreate = () => act(async () => fireEvent.press(screen.getByRole('button', { name: /^Create group/ })));
const open = async (onViewGroup = jest.fn()) => {
  mockRpc.mockImplementation(async fn => (fn === 'get_profile_cards' ? cards : fn === 'create_group' ? created : { data: null, error: null }));
  await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <NewGroupScreen userId="me" onClose={() => {}} onViewGroup={onViewGroup} />
  </QueryClientProvider>);
};

beforeEach(() => { mockRpc.mockReset(); mockPick.mockReset(); mockSendText.mockClear(); mockUuid = 0; mockCode = 'K7Q2MX'; jest.mocked(Clipboard.setStringAsync).mockClear(); });

test('an empty name shows the error under the field and creates nothing', async () => {
  await open();
  await tapCreate();
  expect(screen.getByText('Give your group a name.')).toBeTruthy();
  expect(mockRpc).not.toHaveBeenCalledWith('create_group', expect.anything());
  await typeName('Friday Crew');
  expect(screen.queryByText('Give your group a name.')).toBeNull();
});

test('a name over 50 characters is refused and stays in the field', async () => {
  await open();
  await typeName('x'.repeat(51));
  await tapCreate();
  expect(screen.getByText('Use 50 characters or fewer.')).toBeTruthy();
  expect(screen.getByLabelText('Group name').props.value).toBe('x'.repeat(51));
});

test('creating sends a trimmed name with a client key, then opens the group once the server code reads back', async () => {
  const onViewGroup = jest.fn();
  await open(onViewGroup);
  await typeName('  Saturday crew ');
  await tapCreate();
  expect(mockRpc).toHaveBeenCalledWith('create_group', { client_key: 'key-1', name: 'Saturday crew' });
  expect(onViewGroup).toHaveBeenCalledWith('g1');
  expect(screen.queryByText('Saturday crew is ready')).toBeNull();
});

test('the group does not open while the server has no code to read back', async () => {
  jest.useFakeTimers();
  mockCode = null;
  const onViewGroup = jest.fn();
  await open(onViewGroup);
  await typeName('Saturday crew');
  const pending = tapCreate();
  await act(async () => { await jest.advanceTimersByTimeAsync(5000); });
  await pending;
  expect(onViewGroup).not.toHaveBeenCalled();
  jest.useRealTimers();
});

test('the code is not shown before the server issues it', async () => {
  await open();
  expect(screen.queryByText(/Group code/)).toBeNull();
});

test('people checked on the contacts card are invited after the group exists', async () => {
  const onViewGroup = jest.fn();
  await open(onViewGroup);
  await typeName('Saturday crew');
  await fireEvent.press(await screen.findByRole('checkbox', { name: 'Maya Kim, On Figo' }));
  expect(screen.getByRole('button', { name: 'Create group · 1 invited' })).toBeTruthy();
  await tapCreate();
  expect(mockRpc).toHaveBeenCalledWith('invite_to_group', { group_id: 'g1', recipient_id: 'maya', client_key: 'key-2' });
  expect(onViewGroup).toHaveBeenCalledWith('g1');
});

test('search narrows the list', async () => {
  await open();
  await screen.findByRole('checkbox', { name: 'Maya Kim, On Figo' });
  await fireEvent.changeText(screen.getByLabelText('Search name or phone number'), 'zzz');
  expect(screen.queryByRole('checkbox', { name: 'Maya Kim, On Figo' })).toBeNull();
});

test('a failed create keeps the name and a retry reuses the same client key', async () => {
  const onViewGroup = jest.fn();
  await open(onViewGroup);
  mockRpc.mockImplementation(async fn => {
    if (fn === 'create_group' && mockRpc.mock.calls.filter(c => c[0] === 'create_group').length === 1) throw new Error('offline');
    return fn === 'create_group' ? created : cards;
  });
  await typeName('Saturday crew');
  await tapCreate();
  expect(screen.getByRole('alert').props.children).toMatch(/Couldn’t create the group/);
  expect(screen.getByLabelText('Group name').props.value).toBe('Saturday crew');
  await tapCreate();
  expect(mockRpc.mock.calls.filter(c => c[0] === 'create_group').map(c => c[1].client_key)).toEqual(['key-1', 'key-1']);
  expect(onViewGroup).toHaveBeenCalledWith('g1');
});

test('the server rejecting the name shows under the field; the group limit shows under the button', async () => {
  await open();
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'invalid_group_name' } })
    .mockResolvedValueOnce({ data: null, error: { message: 'group_limit_reached' } });
  await typeName('Saturday crew');
  await tapCreate();
  expect(screen.getByText('Enter a group name of 1 to 50 characters.')).toBeTruthy();
  await tapCreate();
  expect(screen.getByText('You are in 20 groups already. Leave one to create another.')).toBeTruthy();
  expect(screen.getByLabelText('Group name').props.value).toBe('Saturday crew');
});

test('contacts: the pre-prompt comes first, and a picker that fails to open says so', async () => {
  mockPick.mockResolvedValue({ kind: 'failed' });
  await open();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Add from your phone’s contacts' })));
  expect(screen.getByText('Find friends on Figo?')).toBeTruthy();
  expect(mockPick).not.toHaveBeenCalled();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Continue' })));
  expect(await screen.findByText('Couldn’t open your contacts. Try again.')).toBeTruthy();
});

test('a picked contact is counted as invited and is texted the code before the group opens', async () => {
  mockPick.mockResolvedValue({ kind: 'person', person: { key: 'Sam|555', name: 'Sam Patel', number: '555' } });
  const onViewGroup = jest.fn();
  await open(onViewGroup);
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Add from your phone’s contacts' })));
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Continue' })));
  expect(screen.getByRole('button', { name: 'Create group · 1 invited' })).toBeTruthy();
  await typeName('Saturday crew');
  await tapCreate();
  expect(mockSendText).toHaveBeenCalledWith(['555'], inviteMessage('Saturday crew', 'K7Q2MX'));
  expect(onViewGroup).toHaveBeenCalledWith('g1');
});
