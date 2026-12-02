// Figma: 6.1 Activity 4223:6160 (All), Activity → Invites 4198:3841, Activity → Reminders 4198:4042, Empty · Activity
// 4175:1518 (file 2kbelG2zUMSgjLrSy0YLUF). Rows open through routeFor, the same guarded destinations a push tap uses.
// Left out of the frames and added: "Mark all read", the no-longer-available sheet, and a Show more button for older items.
// TEC-173: Join and Decline are shown on pending group invitations (4263:7244).
import Feather from '@expo/vector-icons/Feather';
import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, Button, Card, Empty, ErrorState, Label, Loading, RefreshNotice, Sheet } from '@/ui';
import { color, screenGradient, inset, minTap, radius, size, space, type } from '@/ui/theme';
import { activityKey, answerGroupInvite, type ActivityFilter } from './api';
import { myGroupsKey } from '../groups/overview';
import { EMPTY_COPY, sections, toRow, type Row } from './model';
import { useActivity, useMarkRead } from './useActivity';

const SEGMENTS: { filter: ActivityFilter; label: string }[] = [
  { filter: 'all', label: 'All' }, { filter: 'invites', label: 'Invites' }, { filter: 'reminders', label: 'Reminders' },
];

function Segmented({ value, onChange }: { value: ActivityFilter; onChange: (next: ActivityFilter) => void }) {
  return <View accessibilityRole="tablist" style={styles.segmented}>
    {SEGMENTS.map(({ filter, label }) => {
      const selected = filter === value;
      return <Pressable key={filter} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected }}
        onPress={() => onChange(filter)} style={[styles.segment, selected && styles.segmentOn]}>
        <Label style={[type.subhead, selected ? styles.segmentTextOn : styles.secondary]}>{label}</Label>
      </Pressable>;
    })}
  </View>;
}

function Lead({ row }: { row: Row }) {
  if (row.person) return <Avatar name={row.person} size="md" />;
  return <View style={styles.iconTile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Feather name={row.icon} size={size.mapIcon + 2} color={color.orangeInk} />
  </View>;
}

function FeedRow({ row, divider, onOpen, onAction, onAnswer }: {
  row: Row; divider: boolean; onOpen: (row: Row) => void; onAction: (href: string) => void; onAnswer: (id: string, accept: boolean) => Promise<void>;
}) {
  const [answering, setAnswering] = useState(false);
  const id = row.pendingInviteId;
  async function answer(accept: boolean) {
    if (!id || answering) return;
    setAnswering(true);
    try { await onAnswer(id, accept); } finally { setAnswering(false); }
  }
  const status = row.unread ? 'New. ' : '';
  return <View style={[styles.row, divider && styles.divider]}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${status}${row.title}. ${row.detail}. ${row.age}`}
      onPress={() => onOpen(row)} style={styles.rowMain}>
      <Lead row={row} />
      <View style={styles.rowText}>
        <Label style={type.subhead}>{row.title}</Label>
        <Label style={[type.caption, styles.secondary]}>{row.detail ? `${row.detail} · ${row.age}` : row.age}</Label>
      </View>
    </Pressable>
    {id && <View style={{ gap: space.xs }}>
      <Button label="Join" size="small" disabled={answering} errorMessage="Couldn’t join. Refresh the invitation and try again."
        onPress={() => answer(true)} />
      <Button label="Decline" size="small" variant="text" disabled={answering} errorMessage="Couldn’t decline. Try again."
        onPress={() => answer(false)} />
    </View>}
    {row.action && <Button label={row.action.label} accessibilityLabel={`${row.action.label}: ${row.title}`}
      variant={row.action.label === 'Vote' ? 'secondary' : 'primary'} size="small"
      onPress={() => onAction(row.action!.href)} />}
  </View>;
}

export default function ActivityScreen() {
  const router = useRouter();
  const client = useQueryClient();
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const [stale, setStale] = useState<Row | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const feed = useActivity(filter);
  const { markOne, markAll } = useMarkRead();
  const { refetch } = feed;

  // Coming back to the tab (after answering something elsewhere) shows the current state.
  useFocusEffect(useCallback(() => { void refetch(); }, [refetch]));

  // Ages are counted from when the feed last loaded; coming back to the tab or pulling down reloads it.
  const loadedAt = feed.dataUpdatedAt;
  const rows = useMemo(() => (feed.data?.pages ?? []).flatMap(page => page.items).map(item => toRow(item, loadedAt)), [feed.data, loadedAt]);
  const groups = sections(rows);
  const unread = feed.data?.pages[0]?.unread_count ?? 0;

  async function refresh() {
    setRefreshing(true);
    try { await refetch(); } finally { setRefreshing(false); }
  }

  async function answer(id: string, accept: boolean) {
    const groupId = await answerGroupInvite(id, accept);
    await Promise.all([activityKey, myGroupsKey].map(queryKey => client.invalidateQueries({ queryKey })));
    if (accept) router.push(`/groups/${groupId}` as never);
  }

  function open(row: Row) {
    if (row.pendingInviteId) return;
    if (row.unread) void markOne(row.id).catch(() => undefined);
    if (!row.available || !row.href) { setStale(row); return; }
    router.push(row.href as never);
  }

  return <SafeAreaView style={styles.screen}>
    <ScrollView testID="activity-scroll" contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { void refresh(); }} tintColor={color.primary} />}>
      <View style={styles.heading}>
        <Label accessibilityRole="header" style={type.title1}>Activity</Label>
        <Pressable accessibilityRole="button" accessibilityLabel="Notification settings" style={styles.iconButton}
          onPress={() => router.push('/notification-settings')}>
          <Feather name="settings" size={size.tabIcon} color={color.text} />
        </Pressable>
      </View>
      <Segmented value={filter} onChange={setFilter} />

      {feed.isPending ? <Loading label="Loading your activity…" />
        : !feed.data ? <ErrorState title="Couldn’t load activity" message="Check your connection and try again."
          onRetry={async () => { await refetch(); }} />
        : <>
          {feed.isError && <RefreshNotice title="Couldn’t refresh activity" message="Showing what was here before."
            onRetry={async () => { await refetch(); }} />}
          {groups.length === 0
            ? <Empty icon="bell" title={EMPTY_COPY[filter].title} description={EMPTY_COPY[filter].description} />
            : groups.map(group => <Card key={group.title}>
              <View style={styles.cardHeading}>
                <Label style={[type.overline, styles.secondary]}>{group.title}</Label>
                {group.title === 'New' && unread > 0 && <Button label="Mark all read" variant="text" size="small"
                  onPress={async () => { await markAll(); }} />}
              </View>
              {group.rows.map((row, index) => <FeedRow key={row.id} row={row} divider={index > 0} onOpen={open}
                onAction={href => router.push(href as never)} onAnswer={answer} />)}
            </Card>)}
          {feed.hasNextPage && <Button label="Show more" variant="secondary" size="small"
            errorMessage="Couldn’t load more. Try again."
            onPress={async () => { const result = await feed.fetchNextPage(); if (result.isError) throw result.error; }} />}
        </>}
    </ScrollView>

    <Sheet title="No longer available" visible={stale !== null} onClose={() => setStale(null)}>
      <Label style={styles.secondary}>You’re not in that group any more, or what this pointed to was removed. Nothing else about it is shown.</Label>
      <Button label="Back to Activity" variant="secondary" onPress={() => setStale(null)} />
    </Sheet>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg, experimental_backgroundImage: screenGradient },
  content: { paddingHorizontal: inset.screen, paddingVertical: space.lg, gap: space.md, flexGrow: 1 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  iconButton: { minWidth: minTap, minHeight: minTap, alignItems: 'center', justifyContent: 'center' },
  secondary: { color: color.textSecondary },
  segmented: { flexDirection: 'row', gap: 2, padding: 3, borderRadius: radius.sm, backgroundColor: color.muted },
  segment: { flex: 1, minHeight: minTap, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm - 2 },
  segmentOn: { backgroundColor: color.bg },
  segmentTextOn: { color: color.text },
  cardHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: space.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap', minHeight: minTap, paddingVertical: space.sm },
  rowMain: { flexDirection: 'row', alignItems: 'center', gap: space.md, flex: 1, minWidth: 200, minHeight: minTap },
  rowText: { flex: 1, gap: space.xxs },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  iconTile: { width: size.avatar.md, height: size.avatar.md, borderRadius: radius.sm, backgroundColor: color.orangeSoft,
    alignItems: 'center', justifyContent: 'center' },
});
