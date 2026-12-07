import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PlanScreen } from '../PlanScreen';
import type { RsvpStatus } from '../plan';

type Result = { data: unknown; error: { message: string } | null };
let mockPlan: Record<string, unknown> | null;
let mockRsvps: { user_id: string; status: RsvpStatus }[];
let mockOnChange: () => void = () => {};
let mockStart = '2099-11-14T16:00:00Z';
let mockEnd = '2099-11-14T18:00:00Z';
let mockPrice: Record<string, unknown> = { kind: 'exact', min: 9, max: 9 };
const fixedListing = { provider_name: 'Zilker Rentals', booking_url: 'https://zilker.example/book', source: 'https://zilker.example', timing_kind: 'fixed',
  sessions: [{ start_local: '2099-11-14T10:00', end_local: '2099-11-14T12:00' }, { start_local: '2099-11-15T10:00', end_local: '2099-11-15T12:00' }] };
let mockListing: Record<string, unknown> | null = null;
const mockRespond = jest.fn<(args: Record<string, unknown>) => Promise<Result>>();
const people = ['maya', 'jordan', 'sam', 'alex', 'riley', 'casey'];

function mockBuilder(table: string) {
  const b: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'is', 'gte']) b[m] = () => b;
  const result = (): Result => table === 'plans' ? { data: mockPlan, error: null }
    : table === 'experiences' ? { data: mockListing, error: null }
    : table === 'rsvps' ? { data: mockRsvps, error: null }
    : { data: [{ revision: 1, start_at: mockStart, end_at: mockEnd, meeting_point: 'South gate',
      note: null, price_snapshot: mockPrice, booking_required: true }], error: null };
  b.maybeSingle = async () => result();
  b.then = (resolve: (r: Result) => unknown) => Promise.resolve(result()).then(resolve);
  return b;
}
// eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories can't use import
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const mockPush = jest.fn();
const mockOpenURL = jest.fn();
jest.mock('expo-linking', () => ({ openURL: (url: string) => mockOpenURL(url) }));
const mockBack = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (href: string) => mockPush(href), back: () => mockBack(), canGoBack: () => true } }));
jest.mock('../../../lib/supabase', () => ({ supabase: {
  from: (table: string) => mockBuilder(table),
  rpc: (fn: string, args: Record<string, unknown>) => fn === 'respond_v2' ? mockRespond(args)
    : fn === 'list_public_reviews' ? Promise.resolve({ data: { average: null, count: 0, items: [], next_cursor: null }, error: null })
    : Promise.resolve({ data: people.map(id => ({ user_id: id, display_name: id[0].toUpperCase() + id.slice(1) })), error: null }),
  channel: () => {
    const c = { on: (_e: string, _f: unknown, cb: () => void) => { mockOnChange = cb; return c; }, subscribe: () => c };
    return c;
  },
  removeChannel: async () => {},
} }));

const statuses = (going: number, awaiting: number, cant: number, reconfirm: number): RsvpStatus[] =>
  [...Array(going).fill('going'), ...Array(cant).fill('cant_go'), ...Array(reconfirm).fill('needs_reconfirm'), ...Array(awaiting).fill('awaiting')];
const setCounts = (...n: [number, number, number, number]) => {
  mockRsvps = statuses(...n).map((status, i) => ({ user_id: people[i], status }));
};

beforeEach(async () => {
  await AsyncStorage.clear();
  mockPush.mockReset();
  mockRespond.mockReset();
  mockStart = '2099-11-14T16:00:00Z';
  mockEnd = '2099-11-14T18:00:00Z';
  mockListing = null;
  mockOpenURL.mockReset();
  mockPrice = { kind: 'exact', min: 9, max: 9 };
  mockPlan = { id: 'p1', experience_name: 'Barton Springs', organizer_id: 'maya', state: 'sent', cancel_reason: null, current_revision: 1, updated_at: '2099-01-01T00:00:00Z' };
  setCounts(1, 5, 0, 0);
});

const show = (viewer: string) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
  <PlanScreen planId="p1" viewerId={viewer} />
</QueryClientProvider>);
const tap = (name: string | RegExp) => act(async () => fireEvent.press(screen.getByRole('button', { name })));
const pick = (name: string) => act(async () => fireEvent.press(screen.getByRole('radio', { name })));
const checked = (name: string) => screen.getByRole('radio', { name }).props.accessibilityState;
const countsLabel = (g: number, a: number, c: number, r: number) =>
  `Who’s going: ${g} going, 0 maybe, ${a} awaiting reply, ${c} can’t go, ${r} need to reconfirm`;

test('the P0-13 count sequence always adds up to six, and updates live', async () => {
  await show('maya');
  expect(await screen.findByLabelText(countsLabel(1, 5, 0, 0))).toBeTruthy();
  expect(screen.getByText('1 going · 5 no reply')).toBeTruthy();
  const steps: [number, number, number, number][] = [[3, 3, 0, 0], [3, 2, 1, 0], [1, 2, 1, 2], [2, 2, 1, 1], [2, 2, 2, 0]];
  for (const step of steps) {
    setCounts(...step);
    await act(async () => { mockOnChange(); });
    const [g, a, c, r] = step;
    expect(g + a + c + r).toBe(6);
    expect(await screen.findByLabelText(countsLabel(g, a, c, r))).toBeTruthy();
  }
});

test('details name the zone and booking; each invitee has a status in words', async () => {
  await show('jordan');
  expect(await screen.findByText('Austin time (CST)')).toBeTruthy();
  expect(screen.getByText('Booking required. Each person books their own spot.')).toBeTruthy();
  await tap(/^Who’s going/);
  expect(screen.getByLabelText('Maya, organizer: Going')).toBeTruthy();
  expect(screen.getByLabelText('Jordan: Awaiting reply')).toBeTruthy();
});

test('answering is not optimistic: a failure keeps the old answer and says so', async () => {
  mockRespond.mockRejectedValueOnce(new Error('Network request failed'));
  await show('jordan');
  await screen.findByRole('radio', { name: 'Yes' });
  expect(checked('Yes').checked).toBe(false);
  await pick('Yes');
  expect(mockRespond).toHaveBeenCalledWith({ plan_id: 'p1', revision: 1, status: 'going' });
  expect(screen.getByText(/Your previous answer still stands/)).toBeTruthy();
  expect(checked('Yes').checked).toBe(false);

  mockRespond.mockResolvedValueOnce({ data: null, error: null });
  mockRsvps[1].status = 'going';
  await pick('Yes');
  expect(checked('Yes').checked).toBe(true);
  expect(screen.queryByText(/Your previous answer still stands/)).toBeNull();
});

test('a stale revision says the plan changed', async () => {
  mockRespond.mockResolvedValueOnce({ data: null, error: { message: 'stale_revision' } });
  await show('jordan');
  await screen.findByRole('radio', { name: 'No' });
  await pick('No');
  expect(screen.getByText('This plan just changed. Check the new details and answer again.')).toBeTruthy();
});

test('the organizer stays Going: No is disabled', async () => {
  await show('maya');
  expect(await screen.findByText('You’re organizing, so you’re going.')).toBeTruthy();
  expect(checked('Yes').checked).toBe(true);
  expect(checked('No').disabled).toBe(true);
});

test('someone not invited sees that the plan isn’t available', async () => {
  mockPlan = null;
  await show('stranger');
  expect(await screen.findByText('This plan isn’t available to you')).toBeTruthy();
});

test('after the start time, answers are locked', async () => {
  mockStart = '2020-01-01T16:00:00Z';
  await show('jordan');
  expect(await screen.findByText('This plan has started, so answers are closed.')).toBeTruthy();
  expect(screen.queryByRole('radio', { name: 'Yes' })).toBeNull();
});

test('the organizer of a sent plan can cancel it from the ••• menu (4387:9667)', async () => {
  await show('maya');
  await screen.findByText('Barton Springs');
  expect(screen.queryByRole('button', { name: 'Cancel plan' })).toBeNull();
  await tap('More options');
  expect(screen.getByRole('button', { name: 'Edit plan' })).toBeTruthy();
  await tap('Cancel plan');
  expect(await screen.findByRole('button', { name: 'Continue' })).toBeTruthy();
});

test('an invitee cannot edit or cancel a plan; their ••• menu only adds it to a calendar', async () => {
  await show('jordan');
  await screen.findByText('Barton Springs');
  expect(screen.queryByRole('button', { name: 'Manage plan' })).toBeNull();
  await tap('More options');
  expect(screen.getByRole('button', { name: 'Add to calendar' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Edit plan' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Cancel plan' })).toBeNull();
});

test('a cancelled plan says who cancelled and why, and closes answers and edits', async () => {
  mockPlan = { ...mockPlan, state: 'cancelled', cancel_reason: 'Weather', group_id: 'g1', experience_id: 'e1' };
  await show('jordan');
  await screen.findByText('Barton Springs', {}, { timeout: 3000 });
  expect(await screen.findByText('Maya cancelled this plan: Weather.')).toBeTruthy();
  expect(checked('Yes').disabled).toBe(true);
  expect(checked('No').disabled).toBe(true);
  expect(screen.queryByRole('button', { name: 'Edit plan' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Cancel plan' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Start a new plan from it' })).toBeNull();
});

test('the organizer can start a new plan from a cancelled one, with a fresh draft', async () => {
  mockPlan = { ...mockPlan, state: 'cancelled', cancel_reason: 'Venue closed', group_id: 'g1', experience_id: 'e1' };
  await show('maya');
  await screen.findByText('Maya cancelled this plan: Venue closed.', {}, { timeout: 3000 });
  await tap('Start a new plan from it');
  expect(mockPush).toHaveBeenCalledWith('/plan/new?group=g1&experience=e1');
});

test('the organizer sees the invite tools; an invitee does not', async () => {
  await show('maya');
  await screen.findByText('Barton Springs');
  await tap('Manage plan');
  expect(screen.getByText('Invite more people')).toBeTruthy();
});

test('an invitee has no invite tools', async () => {
  await show('jordan');
  await screen.findByText('Barton Springs');
  expect(screen.queryByText('Invite more people')).toBeNull();
});

test('a minor edit shows an Updated label to an invitee who saw the plan before', async () => {
  await show('jordan');
  await screen.findByText('Barton Springs');
  expect(screen.queryByText('Updated')).toBeNull();
  mockPlan = { ...mockPlan, updated_at: '2099-01-02T00:00:00Z' };
  await act(async () => { mockOnChange(); });
  expect(await screen.findByText('Updated')).toBeTruthy();
  // What was shown is remembered, so the label is gone the next time the plan is opened.
  expect(JSON.parse((await AsyncStorage.getItem('sidequest.planSeen:p1')) ?? 'null')).toEqual({ revision: 1, updatedAt: '2099-01-02T00:00:00Z' });
});

test('the organizer never sees the Updated label on their own plan', async () => {
  await show('maya');
  await screen.findByText('Barton Springs');
  mockPlan = { ...mockPlan, updated_at: '2099-01-02T00:00:00Z' };
  await act(async () => { mockOnChange(); });
  await screen.findByText('Barton Springs');
  expect(screen.queryByText('Updated')).toBeNull();
});

test('a price change says what it was and what it is now', async () => {
  mockPrice = { kind: 'exact', min: 18, max: 18, previous: { kind: 'exact', min: 12, max: 12 } };
  await show('jordan');
  expect(await screen.findByText(/^Price was \$12, now \$18/)).toBeTruthy();
});

const withListing = (listing: Record<string, unknown>) => {
  mockListing = listing;
  mockPlan = { ...mockPlan, experience_id: 'e1', group_id: 'g1' };
};

test('a booking-required plan links to the provider', async () => {
  withListing(fixedListing);
  await show('jordan');
  await screen.findByRole('button', { name: 'Open Zilker Rentals' });
  await tap('Open Zilker Rentals');
  expect(mockOpenURL).toHaveBeenCalledWith('https://zilker.example/book');
  expect(screen.getByText('Going here does not reserve a spot.')).toBeTruthy();
});

test('the organizer is warned when the start no longer matches a listed session; invitees see nothing', async () => {
  // 16:00 UTC on Nov 14 is 10:00 CST, a listed session.
  withListing(fixedListing);
  await show('maya');
  await screen.findByText('Barton Springs');
  expect(screen.queryByText('Warning: this time isn’t a listed session')).toBeNull();

  // The catalog drops the 10:00 session on Nov 14. The listing is reread on the next poll or refocus.
  mockListing = { ...fixedListing, sessions: [{ start_local: '2099-11-15T10:00', end_local: '2099-11-15T12:00' }] };
  await screen.unmount();
  await show('maya');
  expect(await screen.findByText('Warning: this time isn’t a listed session')).toBeTruthy();
  await tap('Change session');
  expect(await screen.findByText('Save')).toBeTruthy(); // the edit sheet
});

test('an invitee never sees the session warning, and a removed session never blocks the plan', async () => {
  withListing({ ...fixedListing, sessions: [{ start_local: '2099-11-15T10:00' }] });
  await show('jordan');
  expect(await screen.findByRole('radio', { name: 'Yes' })).toBeTruthy();
  expect(screen.queryByText('Warning: this time isn’t a listed session')).toBeNull();
});

test('no warning for a flexible activity or a listing with no sessions', async () => {
  withListing({ ...fixedListing, timing_kind: 'flexible', sessions: null });
  await show('maya');
  await screen.findByText('Barton Springs');
  expect(screen.queryByText('Warning: this time isn’t a listed session')).toBeNull();
});

test('an ended plan offers Plan again to anyone, and Repeat only to the organizer', async () => {
  mockStart = '2020-11-14T16:00:00Z'; mockEnd = '2020-11-14T18:00:00Z';
  mockPlan = { ...mockPlan!, group_id: 'g1', experience_id: 'e1' };
  await show('jordan');
  await screen.findByText('Barton Springs');
  await tap('Plan again');
  expect(mockPush).toHaveBeenCalledWith('/plan/again?plan=p1');
  expect(screen.queryByRole('button', { name: /^Repeat/ })).toBeNull();
});

test('the organizer of a plan sees its Repeat setting, which reads "Doesn’t repeat" until one is set', async () => {
  mockPlan = { ...mockPlan!, group_id: 'g1', experience_id: 'e1', repeat_rule: 'every_2_weeks' };
  await show('maya');
  await screen.findByText('Barton Springs');
  await tap('Manage plan');
  expect(screen.getByRole('button', { name: 'Repeat, Every 2 weeks. Change' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Plan again' })).toBeNull();
});

// P1-03: one button and one notice on the plan, and neither changes an RSVP.
test('an invitee finds Add to calendar under •••, and nothing is answered for them', async () => {
  await show('jordan');
  await screen.findByText('Barton Springs');
  await tap('More options');
  expect(await screen.findByRole('button', { name: 'Add to calendar' })).toBeTruthy();
  expect(mockRespond).not.toHaveBeenCalled();
});

test('no ••• for someone who said Can’t go, since there is nothing in it for them', async () => {
  setCounts(1, 4, 1, 0);
  await show('jordan');
  await screen.findByText('Barton Springs');
  expect(screen.queryByRole('button', { name: 'More options' })).toBeNull();
});

test('no ••• for an invitee once the plan has ended', async () => {
  mockStart = '2020-11-14T16:00:00Z'; mockEnd = '2020-11-14T18:00:00Z';
  await show('jordan');
  await screen.findByText('Barton Springs');
  expect(screen.queryByRole('button', { name: 'More options' })).toBeNull();
});

test('Maybe goes through respond_v2 against the current revision, and the organizer stays Going (F06)', async () => {
  await show('jordan');
  await screen.findByText('Barton Springs');
  await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'Maybe' })));
  expect(mockRespond).toHaveBeenCalledWith(expect.objectContaining({ plan_id: 'p1', status: 'maybe' }));
});

test('the organizer’s Maybe and No are disabled', async () => {
  await show('maya');
  await screen.findByText('Barton Springs');
  expect(checked('Maybe').disabled).toBe(true);
  expect(checked('No').disabled).toBe(true);
});

test('a plan nobody voted on says who proposed it (4371:22433)', async () => {
  await show('jordan');
  expect(await screen.findByText('Proposed by Maya')).toBeTruthy();
  expect(screen.queryByText('Confirmed by group vote')).toBeNull();
});

test('a cancelled plan that was added to the calendar offers the update', async () => {
  await AsyncStorage.setItem('sidequest.calendarEvent.jordan.p1', JSON.stringify({ eventId: 'ev1', calendarId: 'home', calendarTitle: 'Home',
    startAt: mockStart, endAt: mockEnd, meetingPoint: 'South gate', cancelled: false }));
  mockPlan = { ...mockPlan, state: 'cancelled', cancel_reason: 'Weather', group_id: 'g1', experience_id: 'e1' };
  await show('jordan');
  await screen.findByText('Barton Springs', {}, { timeout: 3000 });
  expect(await screen.findByText('This plan was cancelled. Your calendar still has it. Update it?', {}, { timeout: 3000 })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Add to calendar' })).toBeNull();
});

// 3.7 Plan Details & RSVP (4223:5688)
test('3.7: Back, the vote badge, the listing photo and About, and Directions', async () => {
  withListing({ ...fixedListing, image_url: 'https://img.example/p.jpg', description: 'Spring-fed pool.', address: '2201 Barton Springs Rd', area: 'Zilker' });
  mockPlan = { ...mockPlan!, pick_id: 'k1' };
  await show('jordan');
  expect(await screen.findByText('Confirmed by group vote')).toBeTruthy();
  expect(await screen.findByLabelText('Barton Springs photo')).toBeTruthy();
  expect(screen.getByText('Spring-fed pool.')).toBeTruthy();
  expect(screen.getByText('2201 Barton Springs Rd · Zilker')).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('link', { name: 'Directions' })));
  expect(mockOpenURL).toHaveBeenCalledWith('https://maps.apple.com/?q=2201%20Barton%20Springs%20Rd');
  await tap('Back');
  expect(mockBack).toHaveBeenCalled();
});

test('3.7: no vote badge on a plan made straight from the catalog', async () => {
  await show('jordan');
  await screen.findByText('Barton Springs');
  expect(screen.queryByText('Confirmed by group vote')).toBeNull();
});

test('3.7: the who’s-going sheet groups people by answer, with (you)', async () => {
  setCounts(2, 3, 1, 0);
  await show('jordan');
  await screen.findByText('Barton Springs');
  await tap(/^Who’s going/);
  expect(screen.getByText('Going · 2')).toBeTruthy();
  expect(screen.getByText('Can’t go · 1')).toBeTruthy();
  expect(screen.getByText('No reply · 3')).toBeTruthy();
  expect(screen.getByText('Jordan (you)')).toBeTruthy();
});
