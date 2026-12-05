import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Share } from 'react-native';
import { AlbumScreen } from '../AlbumScreen';

type Row = { id: string; user_id: string; kind: 'photo' | 'note'; storage_path: string | null; audience: 'plan' | 'group'; note: string | null; created_at: string };
type Result = { data: unknown; error: { message: string } | null };
const PLAN_ID = '6f1c2a40-8b1e-4d6a-9c3b-1a2b3c4d5e6f';
let mockRows: Row[];
let mockAttended: 'yes' | 'no' | null;
let mockFeedback: Record<string, unknown> | null;
let mockPlan: () => Promise<unknown>;
const mockRpc = jest.fn<(fn: string, args: Record<string, unknown>) => Promise<Result>>();
const mockInvoke = jest.fn<(fn: string, options: { body: FormData }) => Promise<Result>>();
const mockDownload = jest.fn<(url: string) => Promise<void>>();
const mockDelete = jest.fn();
const mockSign = jest.fn<(path: string) => Promise<{ data: { signedUrl: string }; error: null }>>();

jest.mock('../../../lib/supabase', () => ({ supabase: {
  from: (table: string) => {
    const b: Record<string, unknown> = {};
    for (const m of ['select', 'eq']) b[m] = () => b;
    b.order = async () => ({ data: mockRows, error: null });
    b.maybeSingle = async () => ({ error: null, data: table === 'feedback' ? mockFeedback : (mockAttended ? { attended: mockAttended } : null) });
    return b;
  },
  storage: { from: () => ({
    createSignedUrls: async (paths: string[]) => ({ data: paths.map(path => ({ path, signedUrl: `https://signed.example/${path}?t=1`, error: null })), error: null }),
    createSignedUrl: (path: string) => mockSign(path),
  }) },
  rpc: (fn: string, args: Record<string, unknown>) => mockRpc(fn, args),
  functions: { invoke: (fn: string, options: { body: FormData }) => mockInvoke(fn, options) },
} }));
jest.mock('../../plans/plan', () => ({ ...(jest.requireActual('../../plans/plan') as object), fetchPlan: () => mockPlan() }));
let mockUuid = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `00000000-0000-4000-8000-${String(++mockUuid).padStart(12, '0')}` }));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  File: class {
    uri = 'file:///cache/share.jpg';
    delete() { mockDelete(); }
    static async downloadFileAsync(url: string, destination: unknown): Promise<unknown> { await mockDownload(url); return destination; }
  },
}));
const mockSave = jest.fn<() => Promise<{ uri: string; width: number; height: number; base64: string }>>();
jest.mock('expo-image-manipulator', () => ({ SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: { manipulate: () => ({ renderAsync: async () => ({ saveAsync: () => mockSave() }) }) } }));
jest.mock('expo-image-picker', () => ({ requestMediaLibraryPermissionsAsync: async () => ({ granted: true }),
  launchImageLibraryAsync: async () => ({ canceled: false, assets: [{ uri: 'file:///a.heic', width: 400, height: 300 }, { uri: 'file:///b.heic', width: 400, height: 300 }] }) }));

const plan = (over: Record<string, unknown> = {}) => ({
  id: PLAN_ID, name: 'Barton Springs swim', organizerId: 'maya', state: 'sent', cancelReason: null, groupId: 'g1', experienceId: 'exp-1', updatedAt: '2026-11-20T00:00:00Z',
  current: { revision: 1, startAt: '2026-11-21T20:00:00Z', endAt: '2026-11-21T22:00:00Z', meetingPoint: 'Gate', note: null, price: { kind: 'free', min: null, max: null }, bookingRequired: false },
  revisions: [], invitees: [{ userId: 'me', name: 'Jordan' }, { userId: 'maya', name: 'Maya' }], ...over,
});
const row = (over: Partial<Row>): Row => ({ id: 'i1', user_id: 'maya', kind: 'photo', storage_path: `${PLAN_ID}/maya/a.jpg`, audience: 'plan', note: null, created_at: '2026-11-21T20:00:00Z', ...over });
const onBack = jest.fn();
const show = async () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
  <AlbumScreen planId={PLAN_ID} userId="me" onBack={onBack} now={Date.parse('2026-11-22T12:00:00Z')} /></QueryClientProvider>);
const calls = (fn: string) => mockRpc.mock.calls.filter(c => c[0] === fn).map(c => c[1]);

beforeEach(() => {
  mockRows = [row({}), row({ id: 'i2', user_id: 'me', storage_path: `${PLAN_ID}/me/b.jpg` })]; mockAttended = 'yes'; mockFeedback = null; mockUuid = 0;
  mockPlan = async () => plan();
  onBack.mockReset();
  mockRpc.mockReset().mockImplementation(async fn => fn === 'list_public_reviews' ? { data: { average: null, count: 0, items: [], next_cursor: null }, error: null } : { data: fn === 'feedback_summary' ? [] : null, error: null });
  mockInvoke.mockReset().mockImplementation(async (_fn, { body }) => ({ data: { path: `${PLAN_ID}/me/${String(body.get('client_key'))}.jpg` }, error: null }));
  mockDownload.mockReset().mockResolvedValue(undefined); mockDelete.mockReset();
  mockSign.mockReset().mockImplementation(async path => ({ data: { signedUrl: `https://signed.example/fresh/${path}?t=2` }, error: null }));
  mockSave.mockReset().mockResolvedValue({ uri: 'file:///out.jpg', width: 400, height: 300, base64: 'AAAA' });
});

test('Memories opens this screen: the outing, its album photos and the rating are on it', async () => {
  await show();
  expect(await screen.findByText('Barton Springs swim')).toBeTruthy();
  expect(screen.getByLabelText('Photo added by Maya')).toBeTruthy();
  expect(screen.getByLabelText('Photo added by You')).toBeTruthy();
  expect(screen.getByText('How was it?')).toBeTruthy();
});

test('loading shows a skeleton, then ready', async () => {
  let release = () => {};
  mockPlan = () => new Promise(resolve => { release = () => resolve(plan()); });
  await show();
  expect(screen.getByLabelText('Loading the album…')).toBeTruthy();
  release();
  expect(await screen.findByText('Barton Springs swim')).toBeTruthy();
});

test('error with nothing loaded offers Try again and then loads', async () => {
  mockPlan = async () => { throw new Error('down'); };
  await show();
  expect(await screen.findByText('Couldn’t load this album', {}, { timeout: 4000 })).toBeTruthy();
  mockPlan = async () => plan();
  await fireEvent.press(screen.getByLabelText('Try again'));
  expect(await screen.findByText('Barton Springs swim')).toBeTruthy();
});

test('someone who was not invited sees that it is not available, in words', async () => {
  mockPlan = async () => { throw new Error('plan_unavailable'); };
  await show();
  expect(await screen.findByText('This album isn’t available')).toBeTruthy();
});

test('before the outing ends there is no album yet', async () => {
  mockPlan = async () => plan({ current: { ...plan().current, endAt: '2026-11-23T22:00:00Z' } });
  await show();
  expect(await screen.findByText('The album opens after the outing')).toBeTruthy();
  expect(screen.queryByText('How was it?')).toBeNull();
});

test('someone who did not go can look but not rate or review', async () => {
  mockAttended = 'no';
  await show();
  expect(await screen.findByLabelText('Photo added by Maya')).toBeTruthy();
  expect(screen.queryByText('How was it?')).toBeNull();
  expect(screen.queryByText('Write a public review')).toBeNull();
});

test('the viewer opens on the tapped photo; native Share runs only on its own tap, with a copy of the file and not the link', async () => {
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
  await show();
  await fireEvent.press(await screen.findByLabelText('Photo added by You'));
  expect(await screen.findByText('Photo 2 of 2')).toBeTruthy();
  expect(share).not.toHaveBeenCalled();
  expect(mockDownload).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText('Share photo with another app'));
  await waitFor(() => expect(share).toHaveBeenCalledWith({ url: 'file:///cache/share.jpg' }));
  expect(mockSign).toHaveBeenCalledWith(`${PLAN_ID}/me/b.jpg`);
  expect(mockDownload).toHaveBeenCalledWith(expect.stringContaining('/fresh/'));
  expect(mockDelete).toHaveBeenCalled();
  expect(calls('share_album_item')).toHaveLength(0);
  expect(await screen.findByText(/Shared\. This photo is still only visible here as before\./)).toBeTruthy();
});

test('a share that fails says so under the button and keeps the viewer open', async () => {
  mockDownload.mockRejectedValue(new Error('offline'));
  await show();
  await fireEvent.press(await screen.findByLabelText('Photo added by Maya'));
  await fireEvent.press(await screen.findByLabelText('Share photo with another app'));
  expect(await screen.findByText('Couldn’t open sharing for this photo. Try again.')).toBeTruthy();
  expect(screen.getByText('Photo 1 of 2')).toBeTruthy();
});

test('Share with group stays a different action: it is behind More, asks first, and changes the audience only', async () => {
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
  share.mockClear();
  await show();
  await fireEvent.press(await screen.findByLabelText('Photo added by You'));
  await fireEvent.press(await screen.findByLabelText('More options for this photo: share with group, report or delete'));
  await fireEvent.press(await screen.findByLabelText('Share with group'));
  await fireEvent.press(await screen.findByLabelText('Share with group'));
  await waitFor(() => expect(calls('share_album_item')).toEqual([{ id: 'i2' }]));
  expect(share).not.toHaveBeenCalled();
});

test('a rating saves on one tap, stays private, and never creates a public review', async () => {
  await show();
  await fireEvent.press(await screen.findByLabelText('Would do again'));
  await waitFor(() => expect(calls('set_feedback')).toEqual([{ plan_id: PLAN_ID, rating: 'would_do_again', tags: [], reason: null, shared: false }]));
  expect(await screen.findByText(/Rating saved: Would do again\. Only you can see it\./)).toBeTruthy();
  expect(calls('publish_review')).toHaveLength(0);
});

test('changing a rating keeps the tags, reason and share choice already set', async () => {
  mockFeedback = { rating: 'maybe', tags: ['Too far'], reason: 'Long drive', shared: true };
  await show();
  await fireEvent.press(await screen.findByLabelText('Would do again'));
  await waitFor(() => expect(calls('set_feedback')).toEqual([{ plan_id: PLAN_ID, rating: 'would_do_again', tags: ['Too far'], reason: 'Long drive', shared: true }]));
});

test('a rating that fails to save says so and nothing is marked saved', async () => {
  mockRpc.mockImplementation(async fn => fn === 'set_feedback' ? { data: null, error: { message: 'down' } } : { data: fn === 'list_public_reviews' ? { average: null, count: 0, items: [], next_cursor: null } : [], error: null });
  await show();
  await fireEvent.press(await screen.findByLabelText('Maybe'));
  expect(await screen.findByText('Couldn’t save your feedback. What you wrote is still here.')).toBeTruthy();
  expect(screen.queryByText(/Rating saved/)).toBeNull();
});

test('a public review needs the explicit consent switch: without it nothing is sent and the error is under the field', async () => {
  await show();
  await fireEvent.press(await screen.findByLabelText('Write a public review'));
  await fireEvent.press(await screen.findByLabelText('4 stars'));
  await fireEvent.press(screen.getByLabelText('Post public review, 4 out of 5 stars'));
  expect(await screen.findByText('Confirm that you want this review to be public.')).toBeTruthy();
  expect(calls('publish_review')).toHaveLength(0);
});

test('an explicit public review sends consent, and a retry after a failure reuses the same client key', async () => {
  let attempts = 0;
  mockRpc.mockImplementation(async fn => {
    if (fn === 'publish_review') { attempts += 1; return attempts === 1 ? { data: null, error: { message: 'network' } } : { data: { review_id: 'r1', state: 'published', expires_at: '2026-12-19T00:00:00Z' }, error: null }; }
    return { data: fn === 'list_public_reviews' ? { average: null, count: 0, items: [], next_cursor: null } : [], error: null };
  });
  await show();
  await fireEvent.press(await screen.findByLabelText('Write a public review'));
  await fireEvent.press(await screen.findByLabelText('5 stars'));
  await fireEvent.changeText(screen.getByLabelText('What was it like? (optional)'), 'Cold and lovely');
  await fireEvent(screen.getByLabelText('Make this review public'), 'valueChange', true);
  const post = () => fireEvent.press(screen.getByLabelText('Post public review, 5 out of 5 stars'));
  await post();
  expect(await screen.findByText('Couldn’t send your review. What you wrote is still here.')).toBeTruthy();
  expect(screen.getByDisplayValue('Cold and lovely')).toBeTruthy();
  await post();
  await waitFor(() => expect(calls('publish_review')).toHaveLength(2));
  const [first, second] = calls('publish_review');
  expect(second).toMatchObject({ plan_id: PLAN_ID, stars: 5, comment: 'Cold and lovely', consent: true });
  expect(second.client_key).toBe(first.client_key);
  expect(await screen.findByText('Your public review is posted. It shows for four weeks.')).toBeTruthy();
});

test('an outing without a listing has no public review card', async () => {
  mockPlan = async () => plan({ experienceId: null });
  await show();
  expect(await screen.findByText('How was it?')).toBeTruthy();
  expect(screen.queryByText('Write a public review')).toBeNull();
});

test('uploads: each photo has its own progress and a failed one retries alone with its own key', async () => {
  let release: (v: Result) => void = () => {};
  mockInvoke.mockReset()
    .mockImplementationOnce(() => new Promise<Result>(resolve => { release = resolve; }))
    .mockRejectedValueOnce(new Error('network'))
    .mockImplementation(async (_fn, { body }) => ({ data: { path: `${PLAN_ID}/me/${String(body.get('client_key'))}.jpg` }, error: null }));
  await show();
  await fireEvent.press(await screen.findByLabelText('Add to the album'));
  await fireEvent.press(screen.getByLabelText('Choose photos'));
  await waitFor(() => expect(screen.getAllByLabelText('Photo to add')).toHaveLength(2));
  await fireEvent.press(screen.getByLabelText('Add to album'));
  const bar = await screen.findByLabelText('Photo 1 progress');
  expect(bar.props.accessibilityValue).toMatchObject({ now: 60, text: 'Uploading' });
  expect(screen.getByText('Waiting…')).toBeTruthy();
  release({ data: { path: `${PLAN_ID}/me/x.jpg` }, error: null });
  expect(await screen.findByText(/Not posted\./)).toBeTruthy();
  const failedKey = String(mockInvoke.mock.calls[1][1].body.get('client_key'));
  await fireEvent.press(await screen.findByLabelText(/^Retry photo/));
  await waitFor(() => expect(mockInvoke).toHaveBeenCalledTimes(3));
  expect(String(mockInvoke.mock.calls[2][1].body.get('client_key'))).toBe(failedKey);
  await waitFor(() => expect(calls('add_album_item').filter(a => a.kind === 'photo')).toHaveLength(2));
});

test('Back goes back', async () => {
  await show();
  await fireEvent.press(await screen.findByLabelText('Back to the group'));
  expect(onBack).toHaveBeenCalled();
});
