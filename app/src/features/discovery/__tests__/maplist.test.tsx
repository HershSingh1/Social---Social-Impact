import { beforeEach, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { chicagoToday } from '../dates';
import { FiltersProvider } from '../FiltersContext';
import { MapListScreen } from '../MapListScreen';
import { matchesSearch } from '../search';
import { groupLocationKey } from '../../groups/api';
import { myGroupsKey } from '../../groups/overview';
import { savesKey } from '../saves';
import { EXPERIENCES_KEY, type Experience } from '../useExperiences';

const mockAnimate = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));
jest.mock('react-native-maps', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Pressable, View } = jest.requireActual<typeof import('react-native')>('react-native');
  const MapView = React.forwardRef(function MockMap({ children, initialRegion, onTouchStart, onRegionChangeComplete }: {
    children: React.ReactNode; initialRegion: object; onTouchStart?: () => void; onRegionChangeComplete?: (region: object) => void;
  }, ref) {
    React.useImperativeHandle(ref, () => ({ animateToRegion: mockAnimate }));
    return <View testID="map" accessibilityHint={JSON.stringify(initialRegion)}
      {...{ onTouchStart, onRegionChangeComplete }}>{children}</View>;
  });
  function Marker({ accessibilityLabel, onPress }: { accessibilityLabel: string; onPress: (e: { stopPropagation: () => void }) => void }) {
    return <Pressable accessibilityRole="button" accessibilityLabel={`Pin ${accessibilityLabel}`} onPress={() => onPress({ stopPropagation: () => {} })} />;
  }
  return { __esModule: true, default: MapView, Marker };
});
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: 30.3, longitude: -97.7 } })),
}));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));

const row = (id: string, name: string, category: string, area: string, extra: Partial<Experience> = {}): Experience => ({
  id, name, category, area, description: '', lat: 30.26, lng: -97.74, image_url: null, timing_kind: 'flexible', hours_text: '9 AM–5 PM',
  booking_required: false, price_kind: 'exact', price_min: 20, price_max: 20, ...extra,
});
const CATALOG = [
  row('a', 'Barton Springs Pool', 'Outdoors', 'Zilker', { lng: -97.77, price_kind: 'estimated', price_min: 5, price_max: 9 }),
  row('b', 'Clay and conversation', 'Make something', 'East Austin', { lng: -97.72, booking_required: true }),
  row('c', 'Sketch and stroll', 'Art and walks', 'Downtown', { lng: -97.74, price_kind: 'free', price_min: 0, price_max: 0 }),
];

const onOpen = jest.fn();
const press = (role: 'button' | 'checkbox', name: string | RegExp) => act(async () => fireEvent.press(screen.getByRole(role, { name })));

/** Discover opens on the 4.1 feed; most tests here start from the Map (4.3), so they switch to it first. */
async function show(catalog: Experience[] = CATALOG, { feed = false } = {}) {
  const client = new QueryClient();
  client.setQueryData(EXPERIENCES_KEY, catalog);
  await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={client}><FiltersProvider><MapListScreen onOpen={onOpen} /></FiltersProvider></QueryClientProvider>
  </SafeAreaProvider>);
  if (!feed) await press('button', 'Show map');
}

const search = async (text: string) => {
  if (!screen.queryByLabelText('Search')) await press('button', 'Search activities');
  await act(async () => { fireEvent.changeText(screen.getByLabelText('Search'), text); });
};

beforeEach(() => { jest.useFakeTimers(); onOpen.mockReset(); mockAnimate.mockReset(); });

test('search matches name, area and category, every word', () => {
  expect(matchesSearch(CATALOG[0], 'zilker')).toBe(true);
  expect(matchesSearch(CATALOG[1], 'make east')).toBe(true);
  expect(matchesSearch(CATALOG[2], 'outdoors')).toBe(false);
});

test('a pin shows the preview card, and tapping the card opens Detail', async () => {
  await show();
  await press('button', 'Pin Clay and conversation');
  expect(screen.getByText('Place')).toBeTruthy();
  expect(screen.getByText('$20 · 1.5 mi · Make something')).toBeTruthy();
  expect(screen.getByText('Booking required')).toBeTruthy();
  await press('button', 'Clay and conversation, open details');
  expect(onOpen).toHaveBeenCalledWith('b');
});

test('search waits 300 ms, and search and selection survive switching to the List', async () => {
  await show();
  await press('button', 'Pin Barton Springs Pool');
  await search('pool');
  expect(screen.getByRole('button', { name: 'Pin Sketch and stroll' })).toBeTruthy();
  await act(async () => { jest.advanceTimersByTime(300); });
  expect(screen.queryByRole('button', { name: 'Pin Sketch and stroll' })).toBeNull();

  await press('button', 'Show list');
  expect(screen.getByRole('button', { name: 'Barton Springs Pool, selected' })).toBeTruthy();
  expect(screen.queryByText('Sketch and stroll')).toBeNull();
  await press('button', 'Show map');
  expect(screen.getByLabelText('Search').props.value).toBe('pool');
  expect(screen.getByText(/About \$5–9 · .* mi · Outdoors/)).toBeTruthy(); // the preview card is still open
});

test('an empty search offers Clear filters, which clears the search, filters and area together', async () => {
  await show();
  await press('checkbox', 'Free');
  await search('bowling');
  await act(async () => { jest.advanceTimersByTime(300); });
  expect(screen.getByText('Nothing matches “bowling”')).toBeTruthy();
  await press('button', 'Clear filters');
  await act(async () => { jest.advanceTimersByTime(300); });
  for (const name of ['Barton Springs Pool', 'Clay and conversation', 'Sketch and stroll']) {
    expect(screen.getByRole('button', { name: `Pin ${name}` })).toBeTruthy();
  }
  expect(screen.getByLabelText('Search').props.value).toBe('');
  expect(screen.getByRole('button', { name: 'Filters' })).toBeTruthy(); // no filter left applied
});

test('location is asked for only on Locate; denied offers a city and everything still works', async () => {
  jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue({ status: 'denied' } as never);
  await show();
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(JSON.parse(screen.getByTestId('map').props.accessibilityHint)).toMatchObject({ latitude: 30.2672, longitude: -97.7431 });
  await press('button', 'Locate me');
  expect(screen.getAllByText(/Location is off. Distances are from the city you choose/).length).toBeGreaterThan(0);
  expect(screen.getByRole('header', { name: 'Location' })).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'Austin, TX' })));
  await press('button', 'Done');
  expect(screen.queryByRole('header', { name: 'Location' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Location: Austin, TX. Change' })).toBeTruthy();
  expect(mockAnimate).not.toHaveBeenCalled();
  await press('button', 'Pin Sketch and stroll');
  await press('button', 'Sketch and stroll, open details');
  expect(onOpen).toHaveBeenCalledWith('c');
});

test('location allowed moves the map to the person', async () => {
  jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue({ status: 'granted' } as never);
  await show();
  await press('button', 'Locate me');
  expect(mockAnimate).toHaveBeenCalledWith(expect.objectContaining({ latitude: 30.3, longitude: -97.7 }));
});

test('moving the map waits for Search this area, then Map and List share the applied bounds', async () => {
  await show();
  const map = screen.getByTestId('map');
  const eastAustin = { latitude: 30.26, longitude: -97.72, latitudeDelta: 0.04, longitudeDelta: 0.02 };

  await act(async () => { map.props.onRegionChangeComplete(eastAustin); });
  expect(screen.queryByRole('button', { name: 'Search this area' })).toBeNull(); // programmatic moves do not prompt
  await act(async () => {
    map.props.onTouchStart();
    map.props.onRegionChangeComplete(eastAustin);
  });
  expect(screen.getByRole('button', { name: 'Pin Barton Springs Pool' })).toBeTruthy(); // panning alone keeps results
  expect(screen.getByRole('button', { name: 'Search this area' })).toBeTruthy();

  await press('button', 'Search this area');
  expect(screen.queryByRole('button', { name: 'Pin Barton Springs Pool' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Pin Clay and conversation' })).toBeTruthy();
  expect(screen.getByRole('checkbox', { name: 'In this area' })).toBeTruthy();

  await press('button', 'Show list');
  expect(screen.getByText('Clay and conversation')).toBeTruthy();
  expect(screen.queryByText('Barton Springs Pool')).toBeNull();

  await press('checkbox', 'In this area');
  expect(screen.getByText('Barton Springs Pool')).toBeTruthy();
  expect(screen.queryByRole('checkbox', { name: 'In this area' })).toBeNull();
});

test('context chips switch between all of Austin, my saves and a group', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(EXPERIENCES_KEY, CATALOG);
  client.setQueryData([...savesKey, 'me'], [
    { experience_id: 'a', user_id: 'me', group_id: null },
    { experience_id: 'c', user_id: 'maya', group_id: 'g1' },
  ]);
  client.setQueryData([...myGroupsKey, 'me'], [{ id: 'g1', name: 'Saturday crew', memberCount: 2, faces: [], next: '' }]);
  await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={client}><FiltersProvider><MapListScreen onOpen={onOpen} userId="me" /></FiltersProvider></QueryClientProvider>
  </SafeAreaProvider>);
  await press('button', 'Show map');
  expect(screen.getByRole('checkbox', { name: 'Explore Austin' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Pin Clay and conversation' })).toBeTruthy();
  await press('checkbox', 'My saves');
  expect(screen.getByRole('button', { name: 'Pin Barton Springs Pool' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Pin Clay and conversation' })).toBeNull();
  await press('checkbox', 'Saturday crew');
  expect(screen.getByRole('button', { name: 'Pin Sketch and stroll' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Pin Barton Springs Pool' })).toBeNull();
});

test('the controls follow Figma 4.3: round buttons, a title and the quick-filter circles', async () => {
  await show();
  for (const name of ['Show list', 'Search activities', 'Filters', 'Locate me']) expect(screen.getByRole('button', { name })).toBeTruthy();
  expect(screen.getByRole('header', { name: 'Austin.' })).toBeTruthy();
  expect(screen.queryByLabelText('Search')).toBeNull(); // the field opens from the search button
  expect(screen.getByRole('checkbox', { name: 'Outdoors' })).toBeTruthy();
});

test('a quick-filter circle narrows the pins, and tapping it again clears it', async () => {
  await show();
  await press('checkbox', 'Outdoors');
  expect(screen.getByRole('checkbox', { name: 'Outdoors' }).props.accessibilityState.checked).toBe(true);
  expect(screen.getByRole('button', { name: 'Pin Barton Springs Pool' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Pin Sketch and stroll' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Filters, 1 applied' })).toBeTruthy();
  await press('checkbox', 'Outdoors');
  await press('checkbox', 'Free');
  expect(screen.getByRole('button', { name: 'Pin Sketch and stroll' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Pin Barton Springs Pool' })).toBeNull();
  await press('checkbox', 'Free');
  expect(screen.getByRole('button', { name: 'Pin Barton Springs Pool' })).toBeTruthy();
});

test('signed in, 4.3 shows all seven quick filters and no share-location button; they combine and carry to the List', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tonight = `${chicagoToday()}T19:00`;
  client.setQueryData(EXPERIENCES_KEY, [...CATALOG,
    row('e', 'Night market', 'Food and drink', 'East Austin', { timing_kind: 'fixed', sessions: [{ start_local: tonight, end_local: null }] })]);
  client.setQueryData([...savesKey, 'me'], [
    { experience_id: 'a', user_id: 'me', group_id: null },
    { experience_id: 'e', user_id: 'me', group_id: 'g1' },
    { experience_id: 'c', user_id: 'maya', group_id: 'g1' },
  ]);
  client.setQueryData([...myGroupsKey, 'me'], [{ id: 'g1', name: 'Saturday crew', memberCount: 2, faces: [], next: '' }]);
  await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={client}><FiltersProvider><MapListScreen onOpen={onOpen} userId="me" /></FiltersProvider></QueryClientProvider>
  </SafeAreaProvider>);
  await press('button', 'Show map');
  const circles = screen.getByLabelText('Quick filters');
  expect(within(circles).getAllByRole('checkbox').map(c => c.props.accessibilityLabel))
    .toEqual(['Top picks', 'Events', 'Friends', 'Tonight', 'Free', 'Outdoors', 'Saved']);
  expect(screen.queryByRole('button', { name: 'Share my location with a group' })).toBeNull();
  const pins = () => screen.queryAllByRole('button', { name: /^Pin / }).map(pin => pin.props.accessibilityLabel.replace('Pin ', '')).sort();

  await press('checkbox', 'Saved');
  expect(pins()).toEqual(['Barton Springs Pool', 'Night market']);
  await press('checkbox', 'Tonight');
  expect(pins()).toEqual(['Night market']);
  await press('checkbox', 'Saved');
  await press('checkbox', 'Tonight');
  await press('checkbox', 'Friends');
  expect(pins()).toEqual(['Sketch and stroll']);

  await press('button', 'Show list');
  expect(screen.getByRole('checkbox', { name: 'Friends' }).props.accessibilityState.checked).toBe(true);
  expect(screen.getByRole('button', { name: 'Sketch and stroll' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Barton Springs Pool' })).toBeNull();
  await press('checkbox', 'Friends');
  expect(screen.queryByRole('checkbox', { name: 'Friends' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Barton Springs Pool' })).toBeTruthy();
});

test('when nothing in the results has a map position, the Map says so and offers the List', async () => {
  await show([row('x', 'Trivia night', 'Games and trivia', 'Downtown', { lat: null, lng: null })]);
  expect(screen.queryAllByRole('button', { name: /^Pin / })).toHaveLength(0);
  expect(screen.getByText('None of these have a map location yet.')).toBeTruthy();
  await press('button', 'See them in the list');
  expect(screen.getByRole('button', { name: 'Trivia night' })).toBeTruthy();
});

test('a group with nothing saved keeps its map, so location sharing can still start there', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(EXPERIENCES_KEY, CATALOG);
  client.setQueryData([...savesKey, 'me'], [{ experience_id: 'a', user_id: 'me', group_id: null }]);
  client.setQueryData([...myGroupsKey, 'me'], [{ id: 'g2', name: 'Climbers', memberCount: 3, faces: [], next: '' }]);
  client.setQueryData(groupLocationKey('me', 'g2'), { state: 'not_sharing', pins: [], minSharers: 3, midpoint: null });
  await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={client}><FiltersProvider><MapListScreen onOpen={onOpen} userId="me" /></FiltersProvider></QueryClientProvider>
  </SafeAreaProvider>);
  await press('button', 'Show map');
  await press('checkbox', 'Climbers');
  expect(screen.getByText('Share your location with Climbers?')).toBeTruthy();
  await press('button', 'Not now');
  expect(screen.getByTestId('map')).toBeTruthy();
  expect(screen.queryAllByRole('button', { name: /^Pin / })).toHaveLength(0);
  expect(screen.getByText('Nothing saved in Climbers yet. Open an activity and tap Save to add it here.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Share my location' })).toBeTruthy();
  await press('button', 'Explore Austin');
  expect(screen.getByRole('button', { name: 'Pin Clay and conversation' })).toBeTruthy();
});

test('the filter button opens the Filters sheet', async () => {
  await show();
  await press('button', 'Filters');
  expect(screen.getByRole('button', { name: 'Close Filters' })).toBeTruthy();
});

test('map pins, the pin preview and list rows show the same items and words for the same filters', async () => {
  await show([...CATALOG, row('d', 'Pop-up market', 'Food and drink', 'Downtown', { lat: null, lng: null, price_kind: 'unknown', price_min: null, price_max: null })]);
  await press('checkbox', 'Under $25');
  const pins = screen.getAllByRole('button', { name: /^Pin / }).map(pin => pin.props.accessibilityLabel.replace('Pin ', ''));
  expect(pins).not.toContain('Pop-up market'); // no coordinates, so no pin and, as in 4.3, no banner about it
  expect(screen.queryByText(/no map location/)).toBeNull();
  await press('button', 'Pin Clay and conversation');
  const preview = screen.getByText(/^\$20 · .* mi · Make something$/).props.children;

  await press('button', 'Show list');
  const names = [...pins, 'Pop-up market'];
  const rows = screen.getAllByRole('button').map(button => String(button.props.accessibilityLabel).replace(', selected', ''))
    .filter(label => names.includes(label) || CATALOG.some(item => item.name === label));
  expect(rows).toEqual(names);
  expect(screen.getByText(preview)).toBeTruthy();
  expect(screen.getByText('Price unknown · Distance unknown · Food and drink')).toBeTruthy();
});

test.each(['first-account', 'second-account'])('Community is open to %s and uses the same listings in list and map', async userId => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const localSpot = row('spot', 'Sunrise picnic', 'Outdoors', 'East Austin', { origin: 'local_spot' });
  const onShareExperience = jest.fn();
  client.setQueryData(EXPERIENCES_KEY, [...CATALOG, localSpot]);
  client.setQueryData([...myGroupsKey, userId], []);
  client.setQueryData([...savesKey, userId], []);
  await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={client}><FiltersProvider>
      <MapListScreen onOpen={onOpen} userId={userId} onShareExperience={onShareExperience} />
    </FiltersProvider></QueryClientProvider>
  </SafeAreaProvider>);

  await press('checkbox', 'Community');
  expect(screen.getByRole('button', { name: 'About Premium' })).toBeTruthy();
  expect(screen.queryByText('Barton Springs Pool')).toBeNull();
  await press('button', 'Sunrise picnic');
  expect(onOpen).toHaveBeenCalledWith('spot');
  await press('button', 'About Premium');
  await press('button', 'Got it');
  await press('button', 'Show map');
  expect(screen.getByRole('button', { name: 'Pin Sunrise picnic' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Pin Barton Springs Pool' })).toBeNull();
  await press('button', 'Share an experience');
  expect(onShareExperience).toHaveBeenCalledTimes(1);
});

test('Discover opens on the 4.1 feed: header, inline search, quick chips and photo rows', async () => {
  await show(CATALOG, { feed: true });
  expect(screen.getByRole('header', { name: 'Discover' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Location: Austin, TX. Change' })).toBeTruthy();
  expect(screen.getByRole('header', { name: 'Picked for you' })).toBeTruthy();
  expect(screen.getByLabelText('Search')).toBeTruthy(); // inline, not behind a button
  expect(screen.queryByRole('button', { name: 'Search activities' })).toBeNull();
  expect(screen.queryByRole('checkbox', { name: 'Outdoors' })).toBeNull(); // category circles stay on the Map
  expect(screen.queryByTestId('map')).toBeNull();
  for (const name of ['Barton Springs Pool', 'Clay and conversation', 'Sketch and stroll']) {
    expect(screen.getByRole('button', { name })).toBeTruthy();
  }
  await press('button', 'Clay and conversation');
  expect(onOpen).toHaveBeenCalledWith('b');
  await press('button', 'Show map');
  expect(screen.getByTestId('map')).toBeTruthy();
  await press('button', 'Show list');
  expect(screen.getByRole('header', { name: 'Picked for you' })).toBeTruthy();
});

test('the feed search and This weekend chip filter the rows', async () => {
  await show(CATALOG, { feed: true });
  await act(async () => { fireEvent.changeText(screen.getByLabelText('Search'), 'clay'); });
  await act(async () => { jest.advanceTimersByTime(300); });
  expect(screen.getByRole('button', { name: 'Clay and conversation' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Barton Springs Pool' })).toBeNull();
  await press('checkbox', 'This weekend');
  expect(screen.getByRole('checkbox', { name: 'This weekend' }).props.accessibilityState.checked).toBe(true);
  expect(screen.getByRole('button', { name: 'Filters, 1 applied' })).toBeTruthy();
});

test('signed in, each feed row has a bookmark that opens Save, and + opens Post an event', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(EXPERIENCES_KEY, CATALOG);
  client.setQueryData([...savesKey, 'me'], [{ experience_id: 'a', user_id: 'me', group_id: null }]);
  client.setQueryData([...myGroupsKey, 'me'], []);
  await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={client}><FiltersProvider><MapListScreen onOpen={onOpen} userId="me" /></FiltersProvider></QueryClientProvider>
  </SafeAreaProvider>);
  expect(screen.getByRole('button', { name: 'Saved. Change where Barton Springs Pool is saved' })).toBeTruthy();
  await press('button', 'Save Sketch and stroll');
  expect(screen.getByRole('header', { name: 'Save this activity' })).toBeTruthy();
  await press('button', 'Post an event');
  expect(mockPush).toHaveBeenCalledWith('/publish');
});
