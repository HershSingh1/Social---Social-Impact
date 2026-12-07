import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import type { Experience } from '../../discovery/useExperiences';
import { BucketIdeas } from '../BucketIdeas';
import { collectionState, type Collection } from '../collections';
import {
  addIdea, checkIdeaForm, detailLine, emptyIdeaForm, fetchIdeasPage, ideaErrorMessage, ideasKey, markIdeaDone, planHref,
  type BucketIdea,
} from '../ideas';

type Result = { data: unknown; error: { message: string } | null };
const mockRpc = jest.fn<(fn: string, args: Record<string, unknown>) => Promise<Result>>();
jest.mock('../../../lib/supabase', () => ({ supabase: { rpc: (fn: string, args: Record<string, unknown>) => mockRpc(fn, args) } }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (href: unknown) => mockPush(href) } }));
let mockKey = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `key-${++mockKey}` }));

const row = (id: string, extra: Record<string, unknown> = {}) => ({
  id, scope: 'group', group_id: 'g1', experience_id: null, title: `Idea ${id}`, cost_cents: null, progress_done: null,
  progress_total: null, ends_on: null, expired: false, done_at: null, version: 1, created_at: '2026-12-02T12:00:00Z', ...extra,
});
const page = (items: unknown[], next: unknown = null) => ({ data: { items, next_cursor: next }, error: null });
const idea = (extra: Partial<BucketIdea> = {}): BucketIdea => ({ id: 'a', scope: 'group', groupId: 'g1', experienceId: null, title: 'Pumpkin patch',
  costCents: null, progressDone: null, progressTotal: null, endsOn: null, expired: false, doneAt: null, version: 1, createdAt: '', ...extra });

function client() { return new QueryClient({ defaultOptions: { queries: { retry: false } } }); }
const wrap = (c: QueryClient, node: ReactNode) => <QueryClientProvider client={c}>{node}</QueryClientProvider>;
const group = { kind: 'group', groupId: 'g1' } as const;
const rpcCalls = (fn: string) => mockRpc.mock.calls.filter(([f]) => f === fn);

beforeEach(() => { mockRpc.mockReset(); mockPush.mockReset(); mockKey = 0; });

test('list_bucket_ideas is called with the scope, a cursor and a bounded page size; rows are mapped', async () => {
  mockRpc.mockResolvedValueOnce(page([row('a', { cost_cents: 1250 })], { done: 0, ts: 't', id: 'a' }));
  const result = await fetchIdeasPage(group, null);
  expect(mockRpc).toHaveBeenCalledWith('list_bucket_ideas', { scope: 'group', group_id: 'g1', cursor: null, limit: 20 });
  expect(result.items[0]).toMatchObject({ id: 'a', costCents: 1250, groupId: 'g1' });
  expect(result.nextCursor).toEqual({ done: 0, ts: 't', id: 'a' });
  mockRpc.mockResolvedValueOnce(page([]));
  await fetchIdeasPage({ kind: 'mine' }, { done: 0, ts: 't', id: 'a' });
  expect(mockRpc).toHaveBeenLastCalledWith('list_bucket_ideas', { scope: 'mine', group_id: null, cursor: { done: 0, ts: 't', id: 'a' }, limit: 20 });
  expect(ideasKey('u1', { kind: 'mine' })).not.toEqual(ideasKey('u2', { kind: 'mine' }));
});

test('adding sends the client key and at most one detail; marking done sends the version it saw', async () => {
  mockRpc.mockResolvedValue({ data: row('a'), error: null });
  await addIdea({ clientKey: 'k1', scope: { kind: 'mine' }, title: ' Learn to surf ', detail: { kind: 'progress', done: 1, total: 4 } });
  expect(mockRpc).toHaveBeenCalledWith('set_bucket_idea', {
    client_key: 'k1', group_id: null, title: 'Learn to surf', cost_cents: null, progress_done: 1, progress_total: 4, ends_on: null });
  await markIdeaDone(idea({ version: 3 }), 'k2');
  expect(mockRpc).toHaveBeenLastCalledWith('set_bucket_idea', { client_key: 'k2', idea_id: 'a', expected_version: 3, done: true });
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'not_a_member' } });
  await expect(addIdea({ clientKey: 'k3', scope: group, title: 'x', detail: { kind: 'none' } })).rejects.toBeTruthy();
  expect(ideaErrorMessage({ message: 'not_a_member' })).toBe('You’re no longer in this group.');
  expect(ideaErrorMessage({ message: 'boom' })).toBe('Couldn’t save that. Try again.');
});

test('the add form: title required, one detail at a time, each error names its field', () => {
  expect(checkIdeaForm(emptyIdeaForm(), '2026-12-02')).toEqual({ errors: { title: 'Say what you want to do.' } });
  expect(checkIdeaForm({ ...emptyIdeaForm(), title: 'Surf', detail: 'cost', cost: '$12.50' }, '2026-12-02'))
    .toEqual({ title: 'Surf', detail: { kind: 'cost', cents: 1250 } });
  expect(checkIdeaForm({ ...emptyIdeaForm(), title: 'Surf', detail: 'cost', cost: 'free' }, '2026-12-02')).toHaveProperty('errors.detail');
  expect(checkIdeaForm({ ...emptyIdeaForm(), title: 'Surf', detail: 'progress', done: '5', total: '3' }, '2026-12-02')).toHaveProperty('errors.detail');
  expect(checkIdeaForm({ ...emptyIdeaForm(), title: 'Surf', detail: 'progress', total: '4' }, '2026-12-02'))
    .toEqual({ title: 'Surf', detail: { kind: 'progress', done: 0, total: 4 } });
  expect(checkIdeaForm({ ...emptyIdeaForm(), title: 'Surf', detail: 'end_date', endsOn: '2026-12-01' }, '2026-12-02')).toHaveProperty('errors.detail');
  expect(checkIdeaForm({ ...emptyIdeaForm(), title: 'Surf', detail: 'end_date', endsOn: '2026-02-30' }, '2026-12-02')).toHaveProperty('errors.detail');
  expect(checkIdeaForm({ ...emptyIdeaForm(), title: 'Surf', detail: 'end_date', endsOn: '2026-12-02' }, '2026-12-02'))
    .toEqual({ title: 'Surf', detail: { kind: 'end_date', day: '2026-12-02' } });
});

test('details are said in words, and an ended idea says Ended', () => {
  expect(detailLine(idea({ costCents: 2500 }))).toBe('$25');
  expect(detailLine(idea({ costCents: 1250 }))).toBe('$12.50');
  expect(detailLine(idea({ costCents: 0 }))).toBe('Free');
  expect(detailLine(idea({ progressDone: 2, progressTotal: 4 }))).toBe('2 of 4 done');
  expect(detailLine(idea({ endsOn: '2026-12-05' }))).toBe('Ends Dec 5');
  expect(detailLine(idea({ endsOn: '2026-12-01', expired: true }))).toBe('Ended Dec 1');
  expect(detailLine(idea())).toBeNull();
});

test('Plan this carries the activity for a catalog idea and the title for free text', () => {
  expect(planHref(idea({ experienceId: 'exp 1' }), 'g1')).toBe('/round/new?group=g1&experience=exp%201');
  expect(planHref(idea({ title: 'Learn to surf & swim' }), null)).toBe('/round/new?idea=Learn%20to%20surf%20%26%20swim');
});

const exp = (id: string, extra: Partial<Experience> = {}): Experience => ({ id, name: id, category: 'Outdoors', description: '', lat: null, lng: null, area: null,
  image_url: null, timing_kind: 'flexible', hours_text: null, booking_required: false, price_kind: 'free', price_min: 0, price_max: 0, ...extra });
const season = (startsOn: string, endsOn: string, experienceIds: string[]): Collection => ({ id: 'c', name: 'Winter', curatorName: 'Ana', startsOn, endsOn, reviewOn: startsOn, experienceIds });

test('a seasonal collection is valid, empty, expired or upcoming', () => {
  const catalog = [exp('lights')];
  expect(collectionState(season('2026-12-01', '2026-12-31', ['lights']), catalog, '2026-12-02')).toBe('valid');
  expect(collectionState(season('2026-12-01', '2026-12-31', []), catalog, '2026-12-02')).toBe('empty');
  expect(collectionState(season('2026-12-01', '2026-12-31', ['gone']), catalog, '2026-12-02')).toBe('empty');
  expect(collectionState(season('2026-11-01', '2026-12-01', ['lights']), catalog, '2026-12-02')).toBe('expired');
  expect(collectionState(season('2026-12-01', '2026-12-31', ['lights']), catalog, '2026-12-31')).toBe('valid');
  expect(collectionState(season('2026-12-10', '2026-12-31', ['lights']), catalog, '2026-12-02')).toBe('upcoming');
});

test('Loading, then Ready with To do before Done, an end date in words and a Plan this link', async () => {
  let resolve: (r: Result) => void = () => {};
  mockRpc.mockReturnValueOnce(new Promise<Result>(r => { resolve = r; }));
  await render(wrap(client(), <BucketIdeas userId="u1" scope={group} listName="Saturday crew" />));
  expect(screen.getByLabelText('Loading the bucket list…')).toBeTruthy();
  await act(async () => resolve(page([row('a', { title: 'Pumpkin patch', ends_on: '2026-12-05' }), row('b', { title: 'Kayak', done_at: '2026-12-01T00:00:00Z' })])));
  expect(await screen.findByText('Ends Dec 5')).toBeTruthy();
  expect(screen.getByText('To do · 1')).toBeTruthy();
  expect(screen.getByText('Done · 1')).toBeTruthy();
  expect(screen.getByText('Done')).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Plan Pumpkin patch' })));
  expect(mockPush).toHaveBeenCalledWith('/round/new?group=g1&idea=Pumpkin%20patch');
  expect(screen.queryByRole('checkbox', { name: 'Mark Kayak done' })).toBeNull();
});

test('Mine says it is private; an empty list offers the first idea', async () => {
  mockRpc.mockResolvedValue(page([]));
  await render(wrap(client(), <BucketIdeas userId="u1" scope={{ kind: 'mine' }} listName="Mine" />));
  expect(await screen.findByText('Nothing here yet')).toBeTruthy();
  expect(screen.getByText('Only you can see this list.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Add the first idea' })).toBeTruthy();
});

test('Error with nothing loaded offers Try again; a failed refresh keeps the list on screen', async () => {
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'down' } });
  const c = client();
  await render(wrap(c, <BucketIdeas userId="u1" scope={group} listName="Saturday crew" />));
  expect(await screen.findByText('Couldn’t load the bucket list.')).toBeTruthy();
  mockRpc.mockResolvedValueOnce(page([row('a', { title: 'Pumpkin patch' })]));
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Try again' })));
  expect(await screen.findByText('Pumpkin patch')).toBeTruthy();
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'down' } });
  await act(async () => { await c.invalidateQueries({ queryKey: ideasKey('u1', group) }); });
  expect(await screen.findByText('Couldn’t refresh the bucket list')).toBeTruthy();
  expect(screen.getByText('Pumpkin patch')).toBeTruthy();
});

test('Mark done sends the key once per version and reloads the list', async () => {
  mockRpc.mockResolvedValueOnce(page([row('a', { title: 'Pumpkin patch', version: 2 })]));
  await render(wrap(client(), <BucketIdeas userId="u1" scope={group} listName="Saturday crew" />));
  await screen.findByText('Pumpkin patch');
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'down' } });
  await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Mark Pumpkin patch done' })));
  expect(await screen.findByText('Couldn’t save that. Try again.')).toBeTruthy();
  mockRpc.mockResolvedValueOnce({ data: row('a', { done_at: 'now' }), error: null });
  mockRpc.mockResolvedValueOnce(page([row('a', { title: 'Pumpkin patch', done_at: '2026-12-02T00:00:00Z', version: 3 })]));
  await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Mark Pumpkin patch done' })));
  const sets = rpcCalls('set_bucket_idea');
  expect(sets).toHaveLength(2);
  expect(sets[0][1]).toMatchObject({ idea_id: 'a', expected_version: 2, done: true });
  expect(sets[1][1].client_key).toBe(sets[0][1].client_key);
  expect(await screen.findByText('Done · 1')).toBeTruthy();
});

test('Add: a field error stays under the field with the text kept; a retry resends the same key and the new idea shows first', async () => {
  mockRpc.mockResolvedValueOnce(page([row('old', { title: 'Old idea' })]));
  await render(wrap(client(), <BucketIdeas userId="u1" scope={group} listName="Saturday crew" />));
  await screen.findByText('Old idea');
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Add an idea to Saturday crew' })));
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Add idea to Saturday crew' })));
  expect(screen.getByText('Say what you want to do.')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('What do you want to do?'), 'Learn to surf');
  await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Cost' })));
  await fireEvent.changeText(screen.getByLabelText('Cost in dollars'), 'lots');
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Add idea to Saturday crew' })));
  expect(screen.getByText('Enter a cost like 25 or 12.50.')).toBeTruthy();
  expect(screen.getByDisplayValue('Learn to surf')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Cost in dollars'), '25');
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'down' } });
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Add idea to Saturday crew' })));
  expect(await screen.findByText('Couldn’t save that. Try again.')).toBeTruthy();
  mockRpc.mockResolvedValueOnce({ data: row('new', { title: 'Learn to surf', cost_cents: 2500 }), error: null });
  mockRpc.mockResolvedValueOnce(page([row('new', { title: 'Learn to surf', cost_cents: 2500 }), row('old', { title: 'Old idea' })]));
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Add idea to Saturday crew' })));
  const sets = rpcCalls('set_bucket_idea');
  expect(sets).toHaveLength(2);
  expect(sets[1][1].client_key).toBe(sets[0][1].client_key);
  expect(sets[0][1]).toMatchObject({ group_id: 'g1', title: 'Learn to surf', cost_cents: 2500 });
  const titles = screen.getAllByText(/Learn to surf|Old idea/).map(n => n.props.children);
  expect(titles.indexOf('Learn to surf')).toBeLessThan(titles.indexOf('Old idea'));
});

test('Hub variant (4192:3259): add pill names the group, one card of rows with Plan and no checkbox', async () => {
  mockRpc.mockResolvedValueOnce(page([row('a', { title: 'Hot air balloon ride', cost_cents: 5000 })]));
  await render(wrap(client(), <BucketIdeas userId="u1" scope={group} listName="Friday Crew" variant="hub" />));
  expect(await screen.findByText('Hot air balloon ride')).toBeTruthy();
  expect(screen.getByText('Add an idea for Friday Crew')).toBeTruthy();
  expect(screen.getByText('Group bucket list')).toBeTruthy();
  expect(screen.queryByRole('checkbox', { name: 'Mark Hot air balloon ride done' })).toBeNull();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Plan Hot air balloon ride' })));
  expect(mockPush).toHaveBeenCalledWith('/round/new?group=g1&idea=Hot%20air%20balloon%20ride');
});
