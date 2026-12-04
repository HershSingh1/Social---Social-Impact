// TEC-171 (A2 QA): lobby cases manage.test.tsx leaves out. Owner-only controls, the owner's blocked Leave,
// a stale sheet refused by the server, transfer reloading the menus, and the revoked-code state.
import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { GroupLobbyScreen } from '../GroupLobbyScreen';

type Result = { data: unknown; error: { message: string } | null };
type Row = { user_id: string; role: 'owner' | 'member' };
let mockRoster: Row[];
let mockCode: { code: string; expires_at: string } | null;
let mockRpc: Record<string, () => Result>;
const mockCalls: [string, unknown][] = [];
const mockBlockedReads: string[] = [];

function mockBuilder(table: string) {
  const filters: Record<string, unknown> = {};
  const builder: Record<string, unknown> = {};
  for (const m of ['select', 'is', 'in', 'gt', 'order', 'limit']) builder[m] = () => builder;
  builder.eq = (column: string, value: unknown) => { filters[column] = value; return builder; };
  builder.maybeSingle = async () => ({ data: table === 'groups' ? { name: 'Saturday crew' } : mockCode, error: null });
  builder.then = (resolve: (r: Result) => unknown) => {
    if (table !== 'group_members') return resolve({ data: [], error: null });
    if (filters.blocked === true) { mockBlockedReads.push(table); return resolve({ data: [], error: null }); }
    return resolve({ data: mockRoster, error: null });
  };
  return builder;
}
// eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories can't use import
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('../../invites/contacts', () => ({ pickContact: async () => ({ kind: 'cancelled' }), canSendText: async () => true, sendText: async () => 'sent' }));
jest.mock('../../../lib/supabase', () => ({ supabase: {
  from: (table: string) => mockBuilder(table),
  rpc: async (fn: string, args: unknown) => { mockCalls.push([fn, args]); return mockRpc[fn]?.() ?? { data: null, error: null }; },
  channel: () => { const c = { on: () => c, subscribe: () => c }; return c; },
  removeChannel: async () => {},
} }));

const cards = [{ user_id: 'maya', display_name: 'Maya' }, { user_id: 'jordan', display_name: 'Jordan' }];
beforeEach(() => {
  mockCalls.length = 0;
  mockBlockedReads.length = 0;
  mockRoster = [{ user_id: 'maya', role: 'owner' }, { user_id: 'jordan', role: 'member' }];
  mockCode = { code: 'K7Q2MX', expires_at: '2026-11-25T18:00:00Z' };
  mockRpc = { get_profile_cards: () => ({ data: cards, error: null }) };
});

function renderAs(userId: string, onBack = () => {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return render(<QueryClientProvider client={client}>
    <GroupLobbyScreen groupId="g1" userId={userId} onStartPlan={() => {}} onBack={onBack} />
  </QueryClientProvider>);
}
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getByRole('button', { name })));
const menu = () => press('Group menu');
const rpcNames = () => mockCalls.map(([fn]) => fn);

test('the owner sees every management control', async () => {
  await renderAs('maya');
  await screen.findByText('K7Q 2MX');
  await menu();
  for (const name of ['New code', 'Revoke code', 'Remove member', 'Transfer ownership', 'Leave group']) expect(screen.getByRole('button', { name })).toBeTruthy();
  expect(mockBlockedReads.length).toBeGreaterThan(0);
});

test('a member sees no management control and never reads the removed list', async () => {
  await renderAs('jordan');
  await screen.findByText('K7Q 2MX');
  await menu();
  for (const name of ['New code', 'Revoke code', 'Remove member', 'Transfer ownership', 'Removed members']) {
    expect(screen.queryByRole('button', { name })).toBeNull();
  }
  expect(mockBlockedReads).toEqual([]);
});

test('an owner with other members is told to transfer first and cannot confirm leaving', async () => {
  const onBack = jest.fn();
  await renderAs('maya', onBack);
  await screen.findByText('K7Q 2MX');
  await menu();
  await press('Leave group');
  expect(screen.getByText('You’re the owner. Make someone else the owner first: open the ⋯ menu and choose Transfer ownership.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Leave (group|and archive)$/ })).toBeNull();
  await press('OK');
  expect(rpcNames()).not.toContain('leave_group');
  expect(onBack).not.toHaveBeenCalled();
});

test('a sole owner leaves and archives after confirming', async () => {
  mockRoster = [{ user_id: 'maya', role: 'owner' }];
  const onBack = jest.fn();
  await renderAs('maya', onBack);
  await screen.findByText('K7Q 2MX');
  await menu();
  await press('Leave group');
  await press('Leave and archive');
  expect(mockCalls).toContainEqual(['leave_group', { group_id: 'g1' }]);
  expect(onBack).toHaveBeenCalled();
});

test('transfer: the sheet says the owner stays a member, and the menus reload for the former owner', async () => {
  mockRpc.transfer_owner = () => {
    mockRoster = [{ user_id: 'maya', role: 'member' }, { user_id: 'jordan', role: 'owner' }];
    return { data: null, error: null };
  };
  await renderAs('maya');
  await screen.findByText('K7Q 2MX');
  await menu();
  await press('Transfer ownership');
  await press('Transfer ownership: Jordan');
  expect(screen.getByText('Jordan will manage the code and members. You stay in the group as a member.')).toBeTruthy();
  await press('Make owner');
  expect(mockCalls).toContainEqual(['transfer_owner', { group_id: 'g1', user_id: 'jordan' }]);
  expect(await screen.findByText('Jordan is now the owner.')).toBeTruthy();
  await menu();
  expect(screen.queryByRole('button', { name: 'Revoke code' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Transfer ownership' })).toBeNull();
  expect(screen.getByText('Maya (you)')).toBeTruthy();
});

test('a stale sheet: the server refuses a transfer from someone no longer the owner', async () => {
  mockRpc.transfer_owner = () => ({ data: null, error: { message: 'not_owner' } });
  await renderAs('maya');
  await screen.findByText('K7Q 2MX');
  await menu();
  await press('Transfer ownership');
  await press('Transfer ownership: Jordan');
  await press('Make owner');
  expect(await screen.findByText('Only the group’s owner can do that.')).toBeTruthy();
  expect(screen.getByText('Make Jordan the owner?')).toBeTruthy();
  expect(screen.queryByText('Jordan is now the owner.')).toBeNull();
});

test('a stale sheet: a revoke refused by the server shows no success notice', async () => {
  mockRpc.revoke_code = () => ({ data: null, error: { message: 'not_owner' } });
  await renderAs('maya');
  await screen.findByText('K7Q 2MX');
  await menu();
  await press('Revoke code');
  await press('Revoke code');
  expect(await screen.findByText('Only the group’s owner can do that.')).toBeTruthy();
  expect(screen.queryByText('Code revoked. Current members stay.')).toBeNull();
});

test('a stale Leave sheet after removal keeps the person on the sheet with the reason', async () => {
  mockRpc.leave_group = () => ({ data: null, error: { message: 'not_a_member' } });
  const onBack = jest.fn();
  await renderAs('jordan', onBack);
  await screen.findByText('K7Q 2MX');
  await menu();
  await press('Leave group');
  await press('Leave group');
  expect(await screen.findByText('You’re no longer in this group.')).toBeTruthy();
  expect(onBack).not.toHaveBeenCalled();
});

test('with the code revoked, members still see the group and the roster', async () => {
  mockCode = null;
  await renderAs('jordan');
  expect(await screen.findByText('No active code. The owner can make a new one.')).toBeTruthy();
  expect(screen.getByText('Jordan (you)')).toBeTruthy();
  expect(screen.getByText('Maya')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Copy group code' })).toBeNull();
});
