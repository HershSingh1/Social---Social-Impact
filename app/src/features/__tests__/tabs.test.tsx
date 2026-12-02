import { beforeEach, expect, jest, test } from '@jest/globals';
import { Text } from 'react-native';
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import TabsLayout from '../../app/(tabs)/_layout';
import HomeTab from '../../app/(tabs)/index';
import PlusTab from '../../app/(tabs)/plus';
import CreateRoute from '../../app/create';

const mockHub: { data?: { plans: unknown[]; picks: unknown[] } } = {};
const mockGroups: { isPending: boolean; isError: boolean; data?: { id: string; name: string }[]; refetch: () => Promise<void> } = {
  isPending: false, isError: false, refetch: async () => {},
};
jest.mock('@/features/plans/usePlansHub', () => ({ usePlansHubQuery: () => mockHub, usePlansHubRealtime: () => {} }));
jest.mock('@/features/groups/useMyGroups', () => ({ useMyGroups: () => mockGroups }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth', () => ({ useAuth: () => ({ session: { user: { id: 'me' } } }) }));
// The Home screen has its own tests; here it only has to stand in the first tab.
jest.mock('@/features/home/HomeScreen', () => ({
  __esModule: true,
  default: function MockHome() {
    const { Text: MockText } = jest.requireActual<typeof import('react-native')>('react-native');
    return <MockText>Home screen</MockText>;
  },
}));

const awaiting = {
  id: 'p1', experienceName: 'Comedy Night', groupName: 'Friday Crew', state: 'sent', viewerStatus: 'awaiting',
  startAt: '2099-11-14T02:00:00Z', endAt: '2099-11-14T04:00:00Z',
};

const show = (initialUrl = '/') => renderRouter({
  '(tabs)/_layout': TabsLayout,
  '(tabs)/index': HomeTab,
  '(tabs)/discover': () => <Text>Discover screen</Text>,
  '(tabs)/plus': PlusTab,
  '(tabs)/activity': () => <Text>Activity screen</Text>,
  '(tabs)/profile': () => <Text>Profile screen</Text>,
  suggest: () => <Text>Suggest screen</Text>,
  create: CreateRoute,
  'groups/new': () => <Text>New group form</Text>,
  'round/new': () => <Text>New plan form</Text>,
  publish: () => <Text>Post an event form</Text>,
}, { initialUrl });

const tabNames = () => screen.getAllByRole('button').map(item => item.props.accessibilityLabel);
const item = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}, tab`) });
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getByRole('button', { name })));

beforeEach(() => {
  mockHub.data = { plans: [], picks: [] };
  mockGroups.isPending = false;
  mockGroups.data = [{ id: 'g1', name: 'Friday Crew' }, { id: 'g2', name: 'Roommates' }];
});

test('the bar shows Home, Discover, +, Activity and Profile, with Home selected first', async () => {
  await show();
  expect(tabNames()).toEqual(['Home, tab, 1 of 5', 'Discover, tab, 2 of 5', 'Create, new plan or new group',
    'Activity, tab, 4 of 5', 'Profile, tab, 5 of 5']);
  expect(item('Home').props.accessibilityState).toMatchObject({ selected: true });
});

test('Discover opens the Map and List and becomes the selected item', async () => {
  await show();
  await act(async () => fireEvent.press(item('Discover')));
  expect(screen).toHavePathname('/discover');
  expect(item('Discover').props.accessibilityState).toMatchObject({ selected: true });
});

test('plans waiting on a reply badge the Activity item and are said in words', async () => {
  mockHub.data = { plans: [awaiting], picks: [] };
  await show();
  expect(tabNames()).toContain('Activity, 1 item needs your response');
});

test('the suggestion form keeps its /suggest link though it has no bar item', async () => {
  await show();
  await act(async () => router.push('/suggest'));
  expect(screen).toHavePathname('/suggest');
  expect(screen.getByText('Suggest screen')).toBeTruthy();
});

test('+ opens the Create sheet over the tab; New group opens the form', async () => {
  await show();
  await press('Create, new plan or new group');
  expect(screen).toHavePathname('/create');
  expect(screen.getByRole('button', { name: 'New plan' })).toBeTruthy();
  await press('New group');
  expect(screen).toHavePathname('/groups/new');
});

test('the Create sheet holds New plan and New group only; Post an event lives on Discover (4.1)', async () => {
  await show();
  await press('Create, new plan or new group');
  expect(screen.getByRole('button', { name: 'New group' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Post an event' })).toBeNull();
});

test('New plan from a tab asks which group, then opens the form for the one chosen', async () => {
  await show();
  await press('Create, new plan or new group');
  await press('New plan');
  expect(screen.getByText('Plan with which group?')).toBeTruthy();
  expect(screen.getByRole('radio', { name: 'Friday Crew' }).props.accessibilityState).toMatchObject({ checked: true });
  await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'Roommates' })));
  await press('Continue');
  expect(screen).toHavePathname('/round/new');
  expect(screen).toHaveSearchParams({ group: 'g2' });
});

test('the group picker says when there are no groups and offers New group', async () => {
  mockGroups.data = [];
  await show();
  await press('Create, new plan or new group');
  await press('New plan');
  expect(screen.getByText('No groups yet')).toBeTruthy();
  await press('New group');
  expect(screen).toHavePathname('/groups/new');
});

test('New plan from inside a group uses that group without asking', async () => {
  await show('/create?group=g1');
  await press('New plan');
  expect(screen).toHavePathname('/round/new');
  expect(screen).toHaveSearchParams({ group: 'g1' });
});
