import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Share } from 'react-native';
import { directionsUrl, ExperienceDetail, goBack } from '../ExperienceDetailScreen';
import { scheduleHref } from '../PlanThisSheet';
import { myGroupsKey } from '../../groups/overview';

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockCanGoBack = true;
jest.mock('expo-router', () => ({
  router: { push: (p: unknown) => mockPush(p), back: () => mockBack(), replace: (p: unknown) => mockReplace(p), canGoBack: () => mockCanGoBack },
  useLocalSearchParams: () => ({}),
}));
const mockOpenURL = jest.fn(async (_url: string) => true);
jest.mock('expo-linking', () => ({ openURL: (url: string) => mockOpenURL(url), createURL: (path: string) => `sidequest://${path.replace(/^\//, '')}` }));
const mockInterest = jest.fn<(name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: null }>>();
jest.mock('@/lib/supabase', () => ({ supabase: { rpc: (name: string, args: Record<string, unknown>) => mockInterest(name, args) } }));
jest.mock('@/features/auth', () => ({ useAuth: () => ({ session: { user: { id: 'me' } } }) }));
jest.mock('@/features/bucket/WantToDo', () => ({ WantToDo: () => null }));
jest.mock('@/features/reviews', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { PublicReviews: ({ experienceId }: { experienceId: string }) => <Text>{`public reviews for ${experienceId}`}</Text> };
});
jest.mock('../SaveSheet', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { SaveSheet: ({ visible }: { visible: boolean }) => (visible ? <Text>save sheet open</Text> : null) };
});
jest.mock('../saves', () => ({ useSaves: () => ({ data: [] }), isSavedAnywhere: () => false }));
jest.mock('../localSpots', () => ({ LocalSpotTags: () => null }));
jest.mock('@/lib/analytics', () => ({ logEvent: () => undefined }));

const experience = (over: Record<string, unknown> = {}) => ({
  id: 'e1', name: 'Eastside Night Market', category: 'Food and drink', description: 'Food trucks and live music.', area: 'East Austin',
  image_url: null, address: '1100 E 5th St', provider_name: 'Night Market Co', price_kind: 'free', price_min: 0, price_max: 0,
  timing_kind: 'flexible', sessions: null, hours_text: 'Sat 6–11 PM', duration_min: 120, meeting_point: null,
  booking_required: true, booking_url: 'https://example.com/tickets', source: 'https://example.com', checked_on: null, status: 'published',
  origin: 'catalog', added_by: null, ...over,
}) as never;

async function show(over: Record<string, unknown> = {}, userId: string | null = 'me') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData([...myGroupsKey, 'me'], [
    { id: 'g1', name: 'Friday Crew', memberCount: 6, faces: [], next: '' },
    { id: 'g2', name: 'Roommates', memberCount: 4, faces: [], next: '' },
  ]);
  await render(<QueryClientProvider client={client}><ExperienceDetail experience={experience(over)} userId={userId ?? undefined} /></QueryClientProvider>);
}
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getByRole('button', { name })));

beforeEach(() => {
  jest.clearAllMocks();
  mockCanGoBack = true;
  mockInterest.mockResolvedValue({ data: { total: 0, mine: false, friends: [] }, error: null });
});

test('Detail has About, location with directions, price, tickets, Save and Plan this', async () => {
  await show();
  expect(screen.getByText('About')).toBeTruthy();
  expect(screen.getByText('Food trucks and live music.')).toBeTruthy();
  expect(screen.getByText('East Austin · 1100 E 5th St')).toBeTruthy();
  expect(screen.getAllByText('Free').length).toBeGreaterThan(0);
  expect(screen.getByText('Booking required')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Open Night Market Co' })).toBeTruthy();
  await press('Directions to East Austin · 1100 E 5th St');
  expect(mockOpenURL).toHaveBeenCalledWith('https://maps.apple.com/?daddr=1100%20E%205th%20St');
  await press('Save');
  expect(screen.getByText('save sheet open')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Plan this' })).toBeTruthy();
});

test('Reviews sit under About for a signed-in reader, and only on a live listing', async () => {
  await show();
  expect(screen.getByText('public reviews for e1')).toBeTruthy();
});

test('signed out, the reviews section is not requested', async () => {
  await show({}, null);
  expect(screen.queryByText('public reviews for e1')).toBeNull();
});

test('a removed listing shows no reviews', async () => {
  await show({ status: 'archived' });
  expect(screen.getByText('This listing was removed')).toBeTruthy();
  expect(screen.queryByText('public reviews for e1')).toBeNull();
});

test('without an address, Directions is hidden and the row says why', async () => {
  await show({ address: null, area: null });
  expect(screen.queryByRole('button', { name: /^Directions/ })).toBeNull();
  expect(screen.getByText('Directions open once the address is checked.')).toBeTruthy();
  expect(directionsUrl({ address: '  ', meeting_point: 'North gate' })).toBe('https://maps.apple.com/?daddr=North%20gate');
});

test('signed out, Save and Plan this are not offered', async () => {
  await show({}, null);
  expect(screen.queryByRole('button', { name: 'Plan this' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
});

test('Plan this picks a group and opens the schedule form (/plan/new) for it with the activity', async () => {
  await show();
  await press('Plan this');
  expect(screen.getByRole('header', { name: 'Plan this with…' })).toBeTruthy();
  expect(screen.getByRole('radio', { name: 'Friday Crew, 6 members' }).props.accessibilityState.checked).toBe(true);
  await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'Roommates, 4 members' })));
  await press('Send to Roommates');
  expect(mockPush).toHaveBeenCalledWith('/plan/new?group=g2&experience=e1');
});

test('sending twice opens the form once', async () => {
  await show();
  await press('Plan this');
  const send = screen.getByRole('button', { name: 'Send to Friday Crew' });
  await act(async () => { fireEvent.press(send); fireEvent.press(send); });
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith(scheduleHref('g1', 'e1'));
});

test('New group leaves for the create form', async () => {
  await show();
  await press('Plan this');
  await press('New group');
  expect(mockPush).toHaveBeenCalledWith('/groups/new');
});

test('Back returns to Discover as it was, or lands on Discover from a cold link', () => {
  goBack();
  expect(mockBack).toHaveBeenCalledTimes(1);
  mockCanGoBack = false;
  goBack();
  expect(mockReplace).toHaveBeenCalledWith('/discover');
  expect(scheduleHref('a b', 'x&y')).toBe('/plan/new?group=a%20b&experience=x%26y');
});

test('the interest sheet gives outsiders a total and never shows the returned initials', async () => {
  mockInterest.mockResolvedValue({ data: { total: 24, mine: false, friends: [], others_initials: ['ZZ'] }, error: null });
  await show();
  const summary = await screen.findByText('24 people interested');
  await act(async () => { fireEvent.press(summary); });
  expect(await screen.findByText('Interested · 24')).toBeTruthy();
  expect(screen.getByText('People who share a group with you can see your name here.')).toBeTruthy();
  expect(screen.queryByText('ZZ')).toBeNull();
});

test('eligible friends appear by name and the interest action refreshes the count', async () => {
  const friends = [{ user_id: 'friend', name: 'Maya Kim' }];
  mockInterest.mockResolvedValue({ data: { total: 1, mine: false, friends }, error: null });
  await show();
  const summary = await screen.findByText('Maya is interested');
  expect(screen.getByText('1 friend from your groups')).toBeTruthy();
  await act(async () => { fireEvent.press(summary); });
  expect(await screen.findByText('Maya Kim')).toBeTruthy();
  mockInterest.mockResolvedValue({ data: { total: 2, mine: true, friends }, error: null });
  await press('I’m interested');
  expect(mockInterest).toHaveBeenCalledWith('set_interest', { experience_id: 'e1', interested: true });
  expect(await screen.findByText('Maya and 1 other interested')).toBeTruthy();
  expect(screen.getByText('Interested · 2')).toBeTruthy();
});

test('Share sends the listing name and its link', async () => {
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
  await show();
  await press('Share Eastside Night Market');
  expect(share).toHaveBeenCalledWith({ message: 'Eastside Night Market on Sidequest: sidequest://experience/e1' });
});
