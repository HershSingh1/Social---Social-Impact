// Figma: 4223:5823 4.3 Map, 4208:5127 4.1 Discover · revised, 4174:1178 Community, 4196:3726 pin preview, 4196:3256 search results
// (file 2kbelG2zUMSgjLrSy0YLUF). First built from 28:4763 and 28:4626 in MkYNxuYFuktTR0yGExJnK7, and the layout still
// follows those; D1 brought the card text, list/map parity, Clear filters and the city choice to the new frames.
// Map and List share the same filtered results; search, filters and the selected pin are kept when switching.
// Events & places opens on the 4.1 feed (list); the map button in its header switches to 4.3.
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { FlatList, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import MapView, { type Region } from 'react-native-maps';
import Feather from '@expo/vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, Empty, ErrorState, Label, Loading, Tag, TextField } from '../../ui';
import { color, inset, minTap, radius, screenGradient, shadow, size, space, type } from '../../ui/theme';
import { collectionLine, collectionState, seasonalIds, useCollections, type Collection } from '../bucket/collections';
import { useBudgetHidden } from '../budget/budget';
import { useMyGroups } from '../groups/useMyGroups';
import { CommunityCard, CommunityControls, DiscoverSegments, PremiumInformation } from './Community';
import { DiscoveryResults } from './DiscoveryResults';
import { FeedHeader, FeedRow, SearchRow, SeasonalCard } from './Feed';
import { GroupLocationSheet, LocationOptIn } from './GroupLocationSheet';
import { GroupPinMarkers, GroupPinsStatus } from './GroupPins';
import { LocalSpotTags } from './localSpots';
import { FilterSheet } from './FilterBar';
import { useFilters } from './FiltersContext';
import { type AreaSearchAction, INITIAL_AREA_SEARCH, updateAreaSearch } from './area';
import { cardMeta, catalogView, DEFAULT_CITY, type Origin, originPoint } from './catalog';
import { type CityChoice, CitySheet } from './CitySheet';
import { chicagoToday, dateFilterLabel } from './dates';
import { countActiveFilters } from './filters';
import { labelledPins, PlaceMarker, QuickFilterRow, RoundButton } from './MapControls';
import { QUICK_LABEL, quickMatcher, type QuickFilter } from './quick';
import { contextIds, EXPLORE, isSavedAnywhere, type MapContext, useSaves } from './saves';
import { SaveSheet } from './SaveSheet';
import { AUSTIN, SEARCH_DELAY_MS } from './search';
import { useExperiences, type Experience } from './useExperiences';

type Props = { onOpen: (experienceId: string) => void; userId?: string; onShareExperience?: () => void };
type Mode = 'map' | 'list';

const LOCATION_OFF = 'Location is off. Distances are from the city you choose. You can turn location on in Settings.';

/** One card's text, used by List rows and the pin preview alike, so a pin previews exactly what its row says. */
function Summary({ item, origin, community = false }: { item: Experience; origin: Origin; community?: boolean }) {
  const { overline, meta } = cardMeta(item, origin);
  return <View style={styles.summary}>
    <Label style={styles.overline}>{overline}</Label>
    <Label style={type.headline} numberOfLines={2}>{item.name}</Label>
    <Label style={styles.caption} numberOfLines={1}>{meta}</Label>
    <LocalSpotTags item={item} />
    {community && <Tag label="Premium" variant="outline" />}
    {item.matchesInterests && <Tag label="Matches your interests" variant="dark" />}
    {item.booking_required && <Tag label="Booking required" variant="outline" />}
  </View>;
}

/** The card above the title for the selected pin; tapping it opens Detail. */
function PreviewCard({ item, origin, onOpen, community }: { item: Experience; origin: Origin; onOpen: () => void; community: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${item.name}, open details`} onPress={onOpen} style={styles.preview}>
    {item.image_url ? <Image source={{ uri: item.image_url }} style={styles.thumb} accessible={false} /> : null}
    <Summary item={item} origin={origin} community={community} />
  </Pressable>;
}

/** `groupId` is set when the map shows a group: its opt-in pins and midpoint are drawn and described (D3). */
type Place = { origin: Origin; locationNote?: string; userId?: string; groupId?: string; groupName: string; onLocate: () => void; onChooseCity: () => void; onShareLocation: () => void };

/** What the map says when it has no pins: by default that none of the results has a map position. */
type MapEmpty = { text: string; action: string; onPress: () => void };

function MapPane({ items, selected, area, pendingArea, top, bottom, place, community, empty, onAreaAction, onSelect, onOpen, onShowList }: {
  items: Experience[]; selected?: Experience; area?: Region; pendingArea?: Region; top: number; bottom: number;
  place: Place; community: boolean; empty?: MapEmpty; onAreaAction: (action: AreaSearchAction) => void;
  onSelect: (id?: string) => void; onOpen: (id: string) => void; onShowList: () => void;
}) {
  const note = empty ?? { text: 'None of these have a map location yet.', action: 'See them in the list', onPress: onShowList };
  const map = useRef<MapView>(null);
  const center = originPoint(place.origin);
  const first = useRef(true);
  // A new city or the person's position moves the map; the first render already starts there.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    onAreaAction({ type: 'app-move' });
    map.current?.animateToRegion({ ...AUSTIN, ...center });
  }, [center.latitude, center.longitude]); // eslint-disable-line react-hooks/exhaustive-deps

  // Screen positions of the pins, read from the map after each move, decide which pins have room for a label.
  const [points, setPoints] = useState<{ id: string; x: number; y: number }[]>([]);
  const [moved, setMoved] = useState(0);
  useEffect(() => {
    let current = true;
    const located = items.filter(i => i.lat != null && i.lng != null);
    void Promise.all(located.map(async i => ({ id: i.id, ...await map.current!.pointForCoordinate({ latitude: i.lat!, longitude: i.lng! }) })))
      .then(next => { if (current) setPoints(next); })
      .catch(() => undefined);
    return () => { current = false; };
  }, [items, moved]);
  const labelled = useMemo(() => labelledPins(points, selected?.id), [points, selected?.id]);

  return <View style={styles.flex}>
    {/* Coming back from List reopens on the searched area, so the pins match the results. */}
    <MapView ref={map} style={styles.flex} initialRegion={area ?? { ...AUSTIN, ...center }} onPress={() => onSelect(undefined)}
      onTouchStart={() => onAreaAction({ type: 'user-touch' })}
      onMapReady={() => setMoved(n => n + 1)}
      onRegionChangeComplete={next => { setMoved(n => n + 1); onAreaAction({ type: 'region-complete', region: next }); }} accessibilityLabel="Map of activities">
      {items.map(i => <PlaceMarker key={i.id} item={i} showLabel={labelled.has(i.id)}
        selected={i.id === selected?.id} onPress={() => onSelect(i.id)} />)}
      <GroupPinMarkers userId={place.userId} groupId={place.groupId} />
    </MapView>
    <View style={[styles.overlay, { top, bottom }]} pointerEvents="box-none">
      {pendingArea && <View style={styles.searchArea}><Button label="Search this area" size="small" onPress={() => onAreaAction({ type: 'apply' })} /></View>}
      <View style={styles.flex} pointerEvents="none" />
      {place.locationNote && <Label accessibilityRole="alert" style={styles.note}>{place.locationNote}</Label>}
      <GroupPinsStatus userId={place.userId} groupId={place.groupId} groupName={place.groupName} onShare={place.onShareLocation} />
      <LocationOptIn userId={place.userId} groupId={place.groupId} groupName={place.groupName} />
      {/* 4.3 has no off-map banner; this shows only when there are no pins, so the map isn't blank without a word. */}
      {items.length === 0 && <View style={styles.unplaced}>
        <Label accessibilityLiveRegion="polite" style={styles.unplacedText}>{note.text}</Label>
        <Button label={note.action} variant="text" size="small" onPress={note.onPress} />
      </View>}
      {selected && <PreviewCard item={selected} origin={place.origin} community={community} onOpen={() => onOpen(selected.id)} />}
      <View style={styles.titleRow} pointerEvents="box-none">
        <Label accessibilityRole="header" style={styles.title}>{place.origin.city.title}</Label>
        <View style={styles.buttons}>
          <RoundButton icon="map-pin" label={`Location: ${place.origin.kind === 'here' ? 'current location' : place.origin.city.label}. Change`} onPress={place.onChooseCity} />
          <RoundButton icon="navigation" label="Locate me" onPress={place.onLocate} />
        </View>
      </View>
    </View>
  </View>;
}

/** The seasonal card shown above the feed: the first collection in season, with how many picks it has today. */
type Seasonal = { collection: Collection; count: number };

function ListPane({ items, origin, selectedId, top, community, feed, onOpen }: {
  items: Experience[]; origin: Origin; selectedId?: string; top: number; community: boolean; feed?: Feed; onOpen: (id: string) => void;
}) {
  const list = useRef<FlatList<Experience>>(null);
  const index = items.findIndex(i => i.id === selectedId);
  // Opening the List scrolls to whatever was selected on the Map.
  useEffect(() => {
    if (index > 0) requestAnimationFrame(() => list.current?.scrollToIndex({ index, animated: false, viewPosition: 0.3 }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <FlatList ref={list} data={items} keyExtractor={i => i.id}
    contentContainerStyle={[styles.listContent, feed && styles.feedContent, { paddingTop: feed ? space.lg : top }]}
    onScrollToIndexFailed={({ averageItemLength }) => list.current?.scrollToOffset({ offset: averageItemLength * index, animated: false })}
    keyboardDismissMode="on-drag"
    ListHeaderComponent={feed && <View style={styles.feedHeader}>
      {feed.seasonal && <SeasonalCard name={feed.seasonal.collection.name} count={feed.seasonal.count}
        onPress={() => router.push('/seasonal' as never)} />}
      <Label accessibilityRole="header" style={type.title2}>Picked for you</Label>
    </View>}
    renderItem={({ item }) => community ? <CommunityCard item={item} origin={origin} onOpen={() => onOpen(item.id)} />
      : <FeedRow item={item} origin={origin} selected={item.id === selectedId} saved={feed?.isSaved(item.id) ?? false}
        onOpen={() => onOpen(item.id)} onSave={feed?.onSave && (() => feed.onSave?.(item))} />} />;
}

/** What the 4.1 feed adds to the List: the seasonal card and a bookmark on each row. */
type Feed = { seasonal?: Seasonal; isSaved: (id: string) => boolean; onSave?: (item: Experience) => void };

type ChipsProps = {
  userId?: string; context: MapContext; groups: { id: string; name: string }[]; areaApplied: boolean;
  /** Seasonal collections with something to show today (P2-05), and the one picked. */
  collections: Collection[]; collectionId?: string; onCollection: (id?: string) => void;
  /** "Fits everyone's budget" (P1-05): drawn only when the server returned a list for the chosen group. */
  budget?: { available: boolean; on: boolean; failed: boolean; onToggle: () => void; onRetry: () => void };
  onContext: (context: MapContext) => void; onClearArea: () => void;
  /** The 4.3 quick filters that are on. The Map draws them as circles; the 4.1 feed lists them as chips. */
  quickOn: ReadonlySet<QuickFilter>; onQuick: (filter: QuickFilter) => void;
  /** On the 4.1 feed the filter chips take the quick style and the quick-filter circles are left out. */
  feed: boolean;
};

// The group chips, filter chips and quick-filter circles. On the Map they sit at the bottom, on the List under the buttons.
function Chips({ userId, context, groups, areaApplied, collections, collectionId, onCollection, budget, onContext, onClearArea, quickOn, onQuick, feed }: ChipsProps) {
  const { filters, setPrice, setDate, setIncludeUnknownPrices } = useFilters();
  const quick = feed ? 'quick' : 'default';
  const weekend = filters.date === 'this-weekend';
  return <View style={styles.chipsBlock}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chipRow, feed && styles.feedChips]}>
      {userId && <View style={styles.chipRow} accessibilityRole="radiogroup" accessibilityLabel="Show">
        <Chip label="Explore Austin" selected={context.kind === 'explore'} onPress={() => onContext(EXPLORE)} />
        <Chip label="My saves" selected={context.kind === 'mine'} onPress={() => onContext({ kind: 'mine' })} />
        {groups.map(group => <Chip key={group.id} label={group.name}
          selected={context.kind === 'group' && context.groupId === group.id}
          onPress={() => onContext({ kind: 'group', groupId: group.id })} />)}
      </View>}
      <Chip label="This weekend" variant={quick} selected={weekend} onPress={() => setDate(weekend ? 'any' : 'this-weekend')} />
      {/* On the Map, Free is one of the quick-filter circles. */}
      {feed && <Chip label="Free" variant={quick} selected={filters.price === 'free'} onPress={() => setPrice(filters.price === 'free' ? 'any' : 'free')} />}
      {feed && [...quickOn].map(filter => <Chip key={filter} label={QUICK_LABEL[filter]} selected onPress={() => onQuick(filter)} />)}
      <Chip label="Under $25" variant={quick} selected={filters.price === 'under25'} onPress={() => setPrice(filters.price === 'under25' ? 'any' : 'under25')} />
      {budget?.available && <Chip label="Fits everyone’s budget" selected={budget.on} onPress={budget.onToggle} />}
      {filters.date !== 'any' && !weekend && <Chip label={dateFilterLabel(filters.date)} selected onPress={() => setDate('any')} />}
      {!filters.includeUnknownPrices && <Chip label="Known prices only" selected onPress={() => setIncludeUnknownPrices(true)} />}
      {areaApplied && <Chip label="In this area" selected onPress={onClearArea} />}
      {userId && collections.length > 0 && <Chip label="Seasonal ideas" onPress={() => router.push('/seasonal' as never)} />}
      {collections.map(c => <Chip key={c.id} label={c.name} selected={collectionId === c.id}
        onPress={() => onCollection(collectionId === c.id ? undefined : c.id)} />)}
    </ScrollView>
    {collections.filter(c => c.id === collectionId).map(c => <Label key={c.id} accessibilityLiveRegion="polite" style={styles.collectionLine}>{collectionLine(c)}</Label>)}
    {budget?.on && <Label accessibilityLiveRegion="polite" style={styles.collectionLine}>Hiding activities above what everyone in this group opted in to spend. Nobody’s budget is shown.</Label>}
    {budget?.failed && <View style={styles.budgetWarn}>
      <Label accessibilityRole="alert" style={type.bodyStrong}>Couldn’t check the group’s budgets. Showing every activity.</Label>
      <Button label="Try again" size="small" variant="secondary" onPress={budget.onRetry} />
    </View>}
    {!feed && <QuickFilterRow on={quickOn} onToggle={onQuick} signedIn={Boolean(userId)} />}
  </View>;
}

export function MapListScreen({ onOpen, userId, onShareExperience }: Props) {
  const [communitySelected, setCommunitySelected] = useState(false);
  const [premiumOpen, setPremiumOpen] = useState(false);
  const community = Boolean(userId && communitySelected);
  const [mode, setMode] = useState<Mode>('list');
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const [context, setContext] = useState<MapContext>(EXPLORE);
  const [collectionId, setCollectionId] = useState<string>();
  const [quick, setQuick] = useState<ReadonlySet<QuickFilter>>(new Set());
  const [budgetGroup, setBudgetGroup] = useState<string>(); // the group the budget chip is on for
  const [headerHeight, setHeaderHeight] = useState(0);
  const [chipsHeight, setChipsHeight] = useState(0);
  const [origin, setOrigin] = useState<Origin>({ kind: 'city', city: DEFAULT_CITY });
  const [cityOpen, setCityOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [locationNote, setLocationNote] = useState<string>();
  const [saving, setSaving] = useState<Experience>();
  const { top } = useSafeAreaInsets();
  const { filters, clear: clearFilters } = useFilters();
  const saves = useSaves(userId);
  const groups = useMyGroups(userId);
  const groupList = groups.data ?? [];
  // A group you left, or that was archived, drops out of the chips; fall back to the whole catalog.
  const activeContext: MapContext = context.kind === 'group' && groups.data && !groupList.some(g => g.id === context.groupId) ? EXPLORE : context;
  const contextAllowed = userId && saves.data ? contextIds(saves.data, userId, activeContext) : null;
  // Seasonal collections (P2-05): in season only, so one disappears after its end date with no app update.
  const catalog = useExperiences().data;
  const collections = useCollections();
  const today = chicagoToday();
  const matchesQuick = useMemo(() => (quick.size ? quickMatcher(quick, { saves: saves.data ?? [], userId, today }) : undefined),
    [quick, saves.data, userId, today]);
  const seasonal = useMemo(() => (collections.data ?? [])
    .filter(collection => collectionState(collection, catalog ?? [], today) === 'valid')
    .map(collection => ({ collection, ids: seasonalIds(collection, catalog ?? [], today) })),
  [collections.data, catalog, today]);
  const activeCollection = seasonal.find(s => s.collection.id === collectionId);
  const inCollection = activeCollection
    ? (contextAllowed ? new Set([...contextAllowed].filter(id => activeCollection.ids.has(id))) : activeCollection.ids)
    : contextAllowed;
  // "Fits everyone's budget" (P1-05): the server says which activities to hide for the chosen group, never an amount.
  const budgetGroupId = activeContext.kind === 'group' ? activeContext.groupId : undefined;
  const budgetCheck = useBudgetHidden(budgetGroupId, catalog);
  const budgetAvailable = Array.isArray(budgetCheck.data);
  const budgetOn = budgetAvailable && budgetGroup === budgetGroupId;
  const hiddenByBudget = budgetOn ? new Set(budgetCheck.data) : null;
  const allowed = hiddenByBudget
    ? new Set([...(inCollection ?? (catalog ?? []).map(e => e.id))].filter(id => !hiddenByBudget.has(id)))
    : inCollection;
  const contextName = activeContext.kind === 'mine' ? 'My saves'
    : activeContext.kind === 'group' ? groupList.find(g => g.id === activeContext.groupId)?.name ?? 'this group' : '';
  const [areaSearch, dispatchArea] = useReducer(updateAreaSearch, INITIAL_AREA_SEARCH);
  const active = countActiveFilters(filters);
  const inList = mode === 'list';
  const inFeed = inList && !community;
  const firstSeason = seasonal[0];
  const feed: Feed | undefined = inFeed ? {
    seasonal: firstSeason && { collection: firstSeason.collection, count: firstSeason.ids.size },
    isSaved: id => Boolean(userId && saves.data && isSavedAnywhere(saves.data, userId, id)),
    onSave: userId ? setSaving : undefined,
  } : undefined;

  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  // Location is asked for only on Locate or "Use my current location" (rule 6). Denied opens the city choice.
  async function locate() {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') { setLocationNote(LOCATION_OFF); setCityOpen(true); return; }
    setLocationNote(undefined);
    const here = await Location.getCurrentPositionAsync({});
    setOrigin({ kind: 'here', city: origin.city, point: { latitude: here.coords.latitude, longitude: here.coords.longitude } });
  }

  function chooseCity(choice: CityChoice) {
    setCityOpen(false);
    if (choice.kind === 'here') { void locate(); return; }
    setLocationNote(undefined);
    setOrigin({ kind: 'city', city: choice.city });
  }

  // Clear filters from an empty result: search, filters, the searched area, collection and budget all reset.
  function clearAll() {
    setTyped(''); setSearch('');
    clearFilters();
    dispatchArea({ type: 'clear' });
    setCollectionId(undefined); setBudgetGroup(undefined);
    setQuick(new Set());
  }

  function toggleQuick(filter: QuickFilter) {
    setQuick(on => {
      const next = new Set(on);
      if (!next.delete(filter)) next.add(filter);
      return next;
    });
  }

  function chooseSurface(nextCommunity: boolean) {
    if (community === nextCommunity) return;
    clearAll();
    setContext(EXPLORE);
    setSelectedId(undefined);
    setCommunitySelected(nextCommunity);
    if (nextCommunity) setMode('list');
  }

  const chips = <Chips userId={userId} context={activeContext} groups={groupList} areaApplied={!!areaSearch.applied}
    collections={seasonal.map(s => s.collection)} collectionId={activeCollection?.collection.id} onCollection={setCollectionId}
    budget={budgetGroupId ? { available: budgetAvailable, on: budgetOn, failed: budgetCheck.isError,
      onToggle: () => setBudgetGroup(budgetOn ? undefined : budgetGroupId), onRetry: () => { void budgetCheck.refetch(); } } : undefined}
    onContext={setContext} onClearArea={() => dispatchArea({ type: 'clear' })} quickOn={quick} onQuick={toggleQuick} feed={inFeed} />;

  // 4.1 Discover · revised (4208:5127): the header sits above the feed instead of floating over a map.
  // The feed and the Community list share one header (4208:5127, 4174:1178), so switching between them moves nothing
  // but the controls under the segments.
  const listHeader = <View style={[styles.feedTop, { paddingTop: top + space.sm }]}>
    <View style={styles.feedTopInset}>
      <FeedHeader cityLabel={origin.kind === 'here' ? 'Current location' : origin.city.label} onChooseCity={() => setCityOpen(true)}
        onMap={() => setMode('map')} mapLabel={community ? 'Open Community map' : undefined}
        onAdd={community ? onShareExperience : userId ? () => router.push('/publish') : undefined}
        addLabel={community ? 'Share an experience from Discover' : 'Post an event'} />
      {userId && <DiscoverSegments community={community} onChoose={chooseSurface} onPremium={() => setPremiumOpen(true)} />}
      {community
        ? <CommunityControls mode={mode} typed={typed} onSearch={setTyped} onMode={setMode} onShare={onShareExperience} />
        : <SearchRow value={typed} onChange={setTyped} activeFilters={active} onFilters={() => setFiltersOpen(true)} />}
    </View>
    {!community && chips}
  </View>;

  return <View style={[styles.screen, community && mode === 'map' ? styles.communitySurface : styles.gradient]}>
    {inList && listHeader}
    <View style={styles.flex}>
      {activeContext.kind !== 'explore' && !saves.data
        ? <View style={{ paddingTop: inList ? 0 : headerHeight }}>{saves.isError
          ? <ErrorState message="Couldn’t load saved ideas." onRetry={async () => { await saves.refetch(); }} />
          : <Loading label="Loading saved ideas…" />}</View>
        : <DiscoveryResults community={community} statusTop={inList ? 0 : headerHeight}>{results => <Results results={results} matchesQuick={matchesQuick} community={community} allowed={allowed} contextName={activeCollection?.collection.name ?? contextName}
          fromCollection={!!activeCollection} budgetOn={budgetOn} onBudgetOff={() => setBudgetGroup(undefined)}
          onExplore={() => setContext(EXPLORE)} search={search} mode={mode} area={areaSearch.applied}
          pendingArea={areaSearch.candidate} selectedId={selectedId} onSelect={setSelectedId} onOpen={onOpen}
          top={inList ? 0 : headerHeight} bottom={community ? 0 : chipsHeight} feed={feed} onAreaAction={dispatchArea} onClearAll={clearAll} onShowList={() => setMode('list')}
          place={{ origin, locationNote, userId, groupId: !community && activeContext.kind === 'group' ? activeContext.groupId : undefined, groupName: contextName, onLocate: () => { void locate(); }, onChooseCity: () => setCityOpen(true), onShareLocation: () => setShareOpen(true) }} />}</DiscoveryResults>}
    </View>
    {!inList && <View style={[styles.header, community && styles.communityHeader, { paddingTop: top }]} pointerEvents="box-none"
      onLayout={event => setHeaderHeight(event.nativeEvent.layout.height)}>
      {community ? <View style={styles.buttons}>
        <View>
          <Label accessibilityRole="header" style={type.title1}>Discover</Label>
          <Pressable accessibilityRole="button" accessibilityLabel={`Location: ${origin.city.label}. Change`}
            onPress={() => setCityOpen(true)} style={styles.cityControl}>
            <Feather name="map-pin" color={color.textSecondary} size={size.mapIcon} />
            <Label style={type.subhead}>{origin.city.label}</Label>
            <Feather name="chevron-down" color={color.textSecondary} size={size.mapIcon} />
          </Pressable>
        </View>
        <View style={styles.buttons}>
          <Pressable accessibilityRole="button" accessibilityLabel="Open Community map" onPress={() => setMode('map')} style={styles.headerIcon}>
            <Feather name="map" size={size.tabIcon} color={color.text} />
          </Pressable>
          {onShareExperience && <Pressable accessibilityRole="button" accessibilityLabel="Share an experience from Discover"
            onPress={onShareExperience} style={styles.headerIcon}>
            <Feather name="plus" size={size.tabIcon} color={color.text} />
          </Pressable>}
        </View>
      </View> : <View style={styles.buttons} pointerEvents="box-none">
        <RoundButton icon={mode === 'map' ? 'list' : 'map'} label={mode === 'map' ? 'Show list' : 'Show map'}
          onPress={() => setMode(mode === 'map' ? 'list' : 'map')} />
        <View style={styles.buttons}>
          <RoundButton icon="search" label="Search activities" selected={searchOpen} onPress={() => setSearchOpen(open => !open)} />
          <RoundButton icon="sliders" label={active ? `Filters, ${active} applied` : 'Filters'} onPress={() => setFiltersOpen(true)} />
        </View>
      </View>}
      {/* 4.3 Map (4223:5823) has no Events & places / Community switch; the feed and Community keep it. */}
      {userId && community && <DiscoverSegments community={community} onChoose={chooseSurface} onPremium={() => setPremiumOpen(true)} />}
      {community && <CommunityControls mode={mode} typed={typed} onSearch={setTyped} onMode={setMode} onShare={onShareExperience} />}
      {!community && searchOpen && <View style={styles.searchBox}>
        <TextField label="Search" value={typed} onChangeText={setTyped} placeholder="Name, area or activity"
          returnKeyType="search" autoCorrect={false} clearButtonMode="while-editing" autoFocus />
      </View>}
    </View>}
    {mode === 'map' && !community && <View style={styles.bottom} onLayout={event => setChipsHeight(event.nativeEvent.layout.height)}>{chips}</View>}
    {userId && <GroupLocationSheet visible={shareOpen} onClose={() => setShareOpen(false)} userId={userId} />}
    <PremiumInformation visible={premiumOpen} onClose={() => setPremiumOpen(false)} />
    <FilterSheet visible={filtersOpen} onClose={() => setFiltersOpen(false)} />
    {userId && saving && <SaveSheet visible onClose={() => setSaving(undefined)} userId={userId}
      experienceId={saving.id} experienceName={saving.name} />}
    <CitySheet visible={cityOpen} onClose={() => setCityOpen(false)} onDone={chooseCity} locationNote={locationNote}
      current={origin.kind === 'here' ? { kind: 'here' } : { kind: 'city', city: origin.city }} />
  </View>;
}

function Results({ results: all, matchesQuick, community, allowed, contextName, fromCollection, budgetOn, onBudgetOff, onExplore, search, mode, area, pendingArea, selectedId, top, bottom, feed, place, onSelect, onOpen, onAreaAction, onClearAll, onShowList }: {
  results: Experience[]; matchesQuick?: (item: Experience) => boolean; community: boolean; allowed: Set<string> | null; contextName: string; fromCollection: boolean; budgetOn: boolean; onBudgetOff: () => void; onExplore: () => void; search: string; mode: Mode; area?: Region; pendingArea?: Region; selectedId?: string;
  top: number; bottom: number; feed?: Feed; place: Place; onSelect: (id?: string) => void; onOpen: (id: string) => void;
  onAreaAction: (action: AreaSearchAction) => void; onClearAll: () => void; onShowList: () => void;
}) {
  const results = useMemo(() => (matchesQuick ? all.filter(matchesQuick) : all), [all, matchesQuick]);
  const inContext = useMemo(() => (allowed ? results.filter(result => allowed.has(result.id)) : results), [allowed, results]);
  const { items, pins } = useMemo(() => catalogView(results, { allowed, search, area }), [allowed, area, results, search]);
  const nothingSaved = allowed?.size === 0 && !fromCollection && !budgetOn;
  // A group with nothing saved keeps its map, so location sharing with that group can still start there.
  if (nothingSaved && mode === 'map' && place.groupId) {
    return <MapPane items={[]} area={area} pendingArea={pendingArea} top={top} bottom={bottom} place={place} community={community}
      empty={{ text: `Nothing saved in ${contextName} yet. Open an activity and tap Save to add it here.`, action: 'Explore Austin', onPress: onExplore }}
      onAreaAction={onAreaAction} onSelect={onSelect} onOpen={onOpen} onShowList={onShowList} />;
  }
  if (allowed && inContext.length === 0) {
    return <View style={[styles.empty, { paddingTop: top + space.lg }]}>
      <Empty title={budgetOn ? 'Nothing fits everyone’s budget' : allowed.size === 0 && !fromCollection ? `Nothing saved in ${contextName} yet` : `Nothing in ${contextName} matches your filters`}
        description={budgetOn ? 'Turn the filter off to see all activities.' : allowed.size === 0 && !fromCollection ? 'Open an activity and tap Save to add it here.' : 'Clear a filter, or switch to Explore Austin.'} />
      <Button label={budgetOn ? 'Turn the filter off' : 'Explore Austin'} variant="secondary" onPress={budgetOn ? onBudgetOff : onExplore} />
    </View>;
  }
  if (items.length === 0) {
    return <View style={[styles.empty, { paddingTop: top + space.lg }]}>
      <Empty title={search ? `Nothing matches “${search}”` : 'Nothing matches this area'}
        description={search ? 'Try another word, or clear your search and filters.' : 'Clear your filters to see all of Austin again.'} />
      <Button label="Clear filters" variant="secondary" onPress={onClearAll} />
    </View>;
  }
  const selected = items.find(i => i.id === selectedId);
  return mode === 'map'
    ? <MapPane items={pins} selected={selected} area={area} pendingArea={pendingArea} top={top} bottom={bottom}
      place={place} community={community} onAreaAction={onAreaAction} onSelect={onSelect} onOpen={onOpen} onShowList={onShowList} />
    : <ListPane items={items} origin={place.origin} selectedId={selected?.id} top={top} community={community} feed={feed} onOpen={onOpen} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  gradient: { experimental_backgroundImage: screenGradient },
  flex: { flex: 1 },
  // The buttons float over the map, so the header and the chips are laid over the results, not above them.
  header: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: space.md },
  buttons: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.xs },
  cityControl: { minHeight: minTap, flexDirection: 'row', alignItems: 'center', gap: space.xs },
  headerIcon: { minHeight: minTap, minWidth: minTap, alignItems: 'center', justifyContent: 'center' },
  communitySurface: { backgroundColor: color.surface },
  communityHeader: { backgroundColor: color.surface, paddingHorizontal: space.lg + space.xs, gap: space.sm },
  searchBox: { padding: space.md, borderRadius: radius.lg, backgroundColor: color.bg, boxShadow: [...shadow.card] },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  chipsBlock: { gap: space.xs },
  budgetWarn: { gap: space.xs, paddingHorizontal: space.lg },
  collectionLine: { ...type.caption, color: color.text, paddingHorizontal: space.lg },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xs },
  overlay: { position: 'absolute', left: space.lg, right: space.lg },
  searchArea: { alignSelf: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  title: { ...type.title1, color: color.text },
  note: { ...type.callout, backgroundColor: color.bg, padding: space.sm, borderRadius: radius.sm },
  preview: { flexDirection: 'row', gap: space.md, padding: space.md, minHeight: minTap, backgroundColor: color.bg,
    borderRadius: radius.lg, boxShadow: [...shadow.card] },
  thumb: { width: size.thumb, height: size.thumb, borderRadius: radius.sm },
  summary: { flex: 1, gap: space.xxs },
  caption: { ...type.caption, color: color.textSecondary },
  overline: { ...type.overline, color: color.textSecondary },
  unplaced: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: color.bg, paddingHorizontal: space.sm, borderRadius: radius.sm },
  unplacedText: { ...type.caption, color: color.text, flex: 1 },
  listContent: { padding: space.lg, gap: space.sm },
  // 4.1 feed: 20 pt sides like the other revised screens; rows sit 12 pt apart with no card behind them.
  feedContent: { paddingHorizontal: inset.screen, gap: space.md },
  feedHeader: { gap: space.lg, marginBottom: space.xs },
  feedTop: { gap: space.md, paddingBottom: space.xs },
  feedChips: { paddingHorizontal: inset.screen },
  feedTopInset: { gap: space.md, paddingHorizontal: inset.screen },
  empty: { padding: space.lg, gap: space.md },
});
