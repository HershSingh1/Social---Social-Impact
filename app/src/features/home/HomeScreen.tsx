// Figma: 4322:7392 2.1 Home · revised · parity (file 2kbelG2zUMSgjLrSy0YLUF), which wins over 4208:4869.
// The bell opens Activity.
// The parity frame draws no "All plans", no "View plan" button (the whole Up next card opens the plan), no + on Your groups
// and no Join with code or Manage groups: "See all" opens the group list and Join with code lives in the + menu.
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AvatarStack, Button, Card, ErrorState, Label, Loading, Tag } from '@/ui';
import { color, screenGradient, inset, minTap, radius, space, type } from '@/ui/theme';
import { useActivityUnread } from '../activity/useActivity';
import { useMyGroups } from '../groups/useMyGroups';
import { usePlansHubQuery } from '../plans/usePlansHub';
import { goingLabel, greeting, groupState, needsInput, pickUpNext, roundNeedsInput, todayLine, type NeedsInputItem } from './home';
import { useDisplayName, useHomeRealtime, useUpNextDetails } from './useHome';
import { Icon, type IconName } from '@/ui/Icon';


// Icon tile (4322:7392): 40 pt with a 10 pt corner on needs rows, 44 pt with 12 on group rows; both hold a 20 pt icon.
function IconTile({ name, tile = 40, corner = radius.sm }: { name: IconName; tile?: number; corner?: number }) {
  return <View style={[styles.iconTile, { width: tile, height: tile, borderRadius: corner }]} accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants">
    <Icon name={name} size={20} color={color.orangeInk} />
  </View>;
}

function Heading({ title, aside }: { title: string; aside?: ReactNode }) {
  return <View style={styles.heading}>
    <Label accessibilityRole="header" style={type.title2}>{title}</Label>
    {aside}
  </View>;
}

function UpNextCard({ plan, onOpen }: { plan: NonNullable<ReturnType<typeof pickUpNext>>; onOpen: () => void }) {
  const details = useUpNextDetails(plan.id);
  const [imageFailed, setImageFailed] = useState(false);
  const imageUrl = details.data?.imageUrl;
  const going = details.data;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${plan.title}, ${plan.when}, ${plan.groupName}`}
    accessibilityHint="Opens the plan" onPress={onOpen}>
    <Card style={styles.upNextCard}>
      {imageUrl && !imageFailed
        ? <Image source={{ uri: imageUrl }} resizeMode="cover" style={styles.photo} accessibilityIgnoresInvertColors
          onError={() => setImageFailed(true)} />
        : <View style={[styles.photo, styles.photoFallback]}><Icon name="image" size={24} color={color.orangeInk} accessibilityElementsHidden /></View>}
      <View style={styles.upNextText}>
        <Tag label="Confirmed" variant="dark" />
        <Label accessibilityRole="header" style={type.title2}>{plan.title}</Label>
        <Label style={[type.callout, styles.secondary]}>{plan.when} · {plan.groupName}</Label>
      </View>
      {going && <View style={styles.going}>
        {going.going.length > 0 && <AvatarStack people={going.going} size="xs" />}
        <Label style={[type.caption, styles.secondary]}>{goingLabel(going.goingCount)}</Label>
      </View>}
    </Card>
  </Pressable>;
}

function NeedsRow({ item, divider, onPress }: { item: NeedsInputItem; divider: boolean; onPress: () => void }) {
  return <View style={[styles.needsRow, divider && styles.divider]}>
    <IconTile name={item.kind === 'vote' ? 'list-checks' : 'calendar'} />
    <View style={styles.rowText}>
      <Label style={type.bodyStrong}>{item.title}</Label>
      <Label style={[type.caption, styles.secondary]}>{item.detail}</Label>
    </View>
    <Button label={item.action} accessibilityLabel={`${item.action}: ${item.title}`}
      variant={item.kind === 'vote' ? 'primary' : 'secondary'} size="small" onPress={onPress} />
  </View>;
}

export default function HomeScreen({ userId }: { userId: string }) {
  const router = useRouter();
  const hub = usePlansHubQuery();
  const groups = useMyGroups(userId);
  const name = useDisplayName(userId);
  useHomeRealtime();
  const [refreshing, setRefreshing] = useState(false);
  // Home stays mounted behind the other tabs, so a group added somewhere else (another device, an admin seed)
  // showed up on Profile and Manage groups but not here. Look again whenever the tab comes back.
  const { refetch: refetchGroups } = groups;
  const { refetch: refetchHub } = hub;
  useFocusEffect(useCallback(() => { void refetchGroups(); void refetchHub(); }, [refetchGroups, refetchHub]));

  const now = new Date();
  const upNext = useMemo(() => (hub.data ? pickUpNext(hub.data.plans) : null), [hub.data]);
  // The dot follows Activity's New rows, like the tab badge (F19).
  const unread = useActivityUnread();
  const needs = [...roundNeedsInput(groups.data ?? [], userId), ...(hub.data ? needsInput(hub.data) : [])];

  async function refresh() {
    setRefreshing(true);
    try { await Promise.all([hub.refetch(), groups.refetch(), name.refetch()]); }
    finally { setRefreshing(false); }
  }
  const retryHub = async () => { await hub.refetch(); };
  const retryGroups = async () => { await groups.refetch(); };

  // The tab bar already sits above the home indicator, so the screen leaves out the bottom inset (F37's blank band).
  return <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
    <ScrollView testID="home-scroll" contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { void refresh(); }} tintColor={color.primary} />}>
      <View style={styles.heading}>
        <View style={styles.tight}>
          <Label style={[type.subhead, styles.secondary]}>{todayLine(now)}</Label>
          <Label accessibilityRole="header" style={type.title1}>{greeting(name.data)}</Label>
        </View>
        <Pressable accessibilityRole="button" onPress={() => router.navigate('/activity')} style={styles.iconButton}
          accessibilityLabel={unread ? `Activity, ${unread} new` : 'Activity'}>
          <Icon name="bell" size={24} color={color.text} />
          {unread > 0 && <View style={styles.dot} />}
        </Pressable>
      </View>

      <View style={styles.upNextSection}>
        <Label style={[type.overline, styles.secondary]}>UP NEXT</Label>
        {hub.isPending ? <Loading label="Loading your plans…" />
          : !hub.data ? <ErrorState message="Couldn’t load your plans." onRetry={retryHub} />
          : <>
            {hub.isError && <ErrorState message="Couldn’t refresh your plans. Your last results are still here." onRetry={retryHub} />}
            {upNext
              ? <UpNextCard plan={upNext} onOpen={() => router.push(`/plan/${upNext.id}`)} />
              : <Card>
                <Label accessibilityRole="header" style={type.title2}>No plan coming up</Label>
                <Label style={styles.secondary}>When your group confirms a plan you said Going to, it shows up here.</Label>
                <Button label="Find something to do" variant="secondary" size="small" onPress={() => router.navigate('/discover')} />
              </Card>}
          </>}
      </View>

      {(hub.data || !!needs.length) && <View style={styles.needsSection}>
        <Heading title="Needs your input" aside={<Label accessibilityLabel={`${needs.length} waiting`} style={[type.subhead, styles.secondary]}>{needs.length}</Label>} />
        <Card style={styles.needsCard}>
          {needs.length === 0 && groups.isPending ? <Loading label="Checking what needs your input…" />
            : needs.length === 0 && !groups.data ? <ErrorState message="Couldn’t check your group plans." onRetry={retryGroups} />
            : needs.length === 0
            ? <Label style={[type.callout, styles.secondary, styles.needsEmpty]}>You’re all caught up. Nothing is waiting on you.</Label>
            : needs.map((item, index) => <NeedsRow key={item.key} item={item} divider={index > 0}
              onPress={() => router.push(item.href as never)} />)}
        </Card>
      </View>}

      <Card style={styles.groupsCard}>
        <Heading title="Your groups" aside={!!groups.data?.length && <Pressable accessibilityRole="link" accessibilityLabel="See all groups"
          onPress={() => router.push('/groups')} style={styles.seeAll}>
          <Label style={[type.subhead, styles.secondary]}>See all</Label>
        </Pressable>} />
        {groups.isPending ? <Loading label="Loading your groups…" />
          : !groups.data ? <ErrorState message="Couldn’t load your groups." onRetry={retryGroups} />
          : <>
            {groups.isError && <ErrorState message="Couldn’t refresh your groups. Showing the last list we loaded." onRetry={retryGroups} />}
            {groups.data.length === 0
              ? <View style={styles.emptyGroups}>
                <View style={styles.tight}>
                  <Label accessibilityRole="header" style={type.bodyStrong}>No groups yet</Label>
                  <Label style={styles.secondary}>Create a group, or join one with a code from a friend.</Label>
                </View>
                <Button label="New group" size="small" onPress={() => router.push('/groups/new')} />
              </View>
              : groups.data.map(group => {
                const state = groupState(group, now.getTime(), userId);
                return <Pressable key={group.id} accessibilityRole="button" accessibilityLabel={`${group.name}, ${state}`}
                  onPress={() => router.push(`/groups/${group.id}`)} style={styles.groupRow}>
                  <IconTile name="users" tile={44} corner={radius.md} />
                  <View style={styles.rowText}>
                    <Label style={type.bodyStrong}>{group.name}</Label>
                    <Label style={[type.caption, styles.secondary]}>{state}</Label>
                  </View>
                  <Icon name="chevron-right" size={18} color={color.textSecondary} accessibilityElementsHidden />
                </Pressable>;
              })}
          </>}
      </Card>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg, experimental_backgroundImage: screenGradient },
  content: { paddingHorizontal: inset.screen, paddingTop: space.md, paddingBottom: space.xl, gap: space.lg, flexGrow: 1 },
  upNextSection: { gap: 10 },
  needsSection: { gap: 6 },
  tight: { gap: space.xxs },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  secondary: { color: color.textSecondary },
  // Up next card: padding 12/12/16, gap 12; the title block and the going row sit 4 pt in from the photo.
  upNextCard: { paddingTop: space.md, paddingHorizontal: space.md, paddingBottom: space.lg, gap: space.md },
  upNextText: { gap: space.xs, paddingHorizontal: space.xs, alignItems: 'flex-start' },
  photo: { width: '100%', height: 120, borderRadius: radius.md },
  photoFallback: { backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  going: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xs },
  needsCard: { paddingVertical: space.xs, paddingHorizontal: space.lg, gap: 0 },
  // The card's own padding is 4 pt top and bottom for its rows; the empty line gets the 12 pt a row would have.
  needsEmpty: { paddingVertical: space.md },
  needsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.md, minHeight: minTap, paddingVertical: space.md },
  // Your groups card: top 16, sides 16, bottom 6, gap 4. Rows have no dividers.
  groupsCard: { paddingTop: space.lg, paddingHorizontal: space.lg, paddingBottom: 6, gap: space.xs },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap, paddingVertical: 10 },
  emptyGroups: { gap: space.sm, paddingBottom: space.sm },
  seeAll: { minHeight: minTap, justifyContent: 'center', paddingLeft: space.sm },
  rowText: { flex: 1, minWidth: 120, gap: space.xxs },
  iconButton: { minWidth: minTap, minHeight: minTap, alignItems: 'center', justifyContent: 'center' },
  // Badge dot 9 pt with a 2 pt white ring, at the top right of the bell.
  dot: { position: 'absolute', top: 10, right: 9, width: 9, height: 9, borderRadius: radius.pill,
    backgroundColor: color.primary, borderWidth: 2, borderColor: color.bg },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  iconTile: { backgroundColor: color.tileFill, borderWidth: 1, borderColor: color.tileBorder,
    alignItems: 'center', justifyContent: 'center' },
});
