// Figma: 6.1 Activity · parity 4322:7889 (base 4223:6160; All), Activity → Invites 4198:3841, Activity → Reminders 4198:4042, Empty · Activity
// 4175:1518 (file 2kbelG2zUMSgjLrSy0YLUF). Rows open through routeFor, the same guarded destinations a push tap uses.
// Left out of the frames and added: "Mark all read", the no-longer-available sheet, and a Show more button for older items.
// TEC-173: Join and Decline are shown on pending group invitations (4263:7244).
import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, Button, Card, Empty, ErrorState, Label, Loading, RefreshNotice, Segmented, Sheet } from '@/ui';
import { color, screenGradient, inset, minTap, radius, size, space, type } from '@/ui/theme';
import { activityKey, answerGroupInvite, type ActivityFilter } from './api';
import { myGroupsKey } from '../groups/overview';
import { EMPTY_COPY, sections, toRow, type Row } from './model';
import { useActivity, useMarkRead } from './useActivity';
import { Icon } from '@/ui/Icon';

const SEGMENTS: { key: ActivityFilter; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'invites', label: 'Invites' }, { key: 'reminders', label: 'Reminders' },
];

function Lead({ row }: { row: Row }) {
  if (row.person) return <Avatar name={row.person} size="md" />;
  return <View style={styles.iconTile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Icon name={row.icon} size={20} color={color.text} />
  </View>;
}

function FeedRow({ row, onOpen, onAction, onAnswer }: {
  row: Row; onOpen: (row: Row) => void; onAction: (href: string) => void; onAnswer: (id: string, accept: boolean) => Promise<void>;
}) {
  const [answering, setAnswering] = useState(false);
  const id = row.pendingInviteId;
  async function answer(accept: boolean) {
    if (!id || answering) return;
    setAnswering(true);
    try { await onAnswer(id, accept); } finally { setAnswering(false); }
  }
  const status = row.unread ? 'New. ' : '';
  return <View style={styles.row}>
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
          <Icon name="settings" size={size.tabIcon} color={color.text} />
        </Pressable>
      </View>
      <Segmented options={SEGMENTS} value={filter} onChange={setFilter} />

      {feed.isPending ? <Loading label="Loading your activity…" />
        : !feed.data ? <ErrorState title="Couldn’t load activity" message="Check your connection and try again."
          onRetry={async () => { await refetch(); }} />
        : <>
          {feed.isError && <RefreshNotice title="Couldn’t refresh activity" message="Showing what was here before."
            onRetry={async () => { await refetch(); }} />}
          {groups.length === 0
            ? <Empty icon="bell" title={EMPTY_COPY[filter].title} description={EMPTY_COPY[filter].description} />
            : groups.map(group => <Card key={group.title} style={styles.feedCard}>
              <View style={styles.cardHeading}>
                <Label style={[type.overline, styles.secondary]}>{group.title}</Label>
                {group.title === 'New' && unread > 0 && <Button label="Mark all read" variant="text" size="small"
                  onPress={async () => { await markAll(); }} />}
              </View>
              {group.rows.map(row => <FeedRow key={row.id} row={row} onOpen={open}
                onAction={href => router.push(href as never)} onAnswer={answer} />)}
            </Card>)}
          {feed.hasNextPage && <View style={styles.more}>
            <Button label="Show more" variant="secondary" size="small" errorMessage="Couldn’t load more. Try again."
              onPress={async () => { const result = await feed.fetchNextPage(); if (result.isError) throw result.error; }} />
          </View>}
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
  // Content is 12 / 20 / 24 / 20 with 14 between blocks; each card is 14 / 14 / 6 / 14 (4322:7889).
  content: { paddingHorizontal: inset.screen, paddingTop: space.md, paddingBottom: space.xl, gap: 14, flexGrow: 1 },
  feedCard: { paddingTop: 14, paddingHorizontal: 14, paddingBottom: 6, gap: 0 },
  more: { alignItems: 'center' },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  iconButton: { minWidth: minTap, minHeight: minTap, alignItems: 'center', justifyContent: 'center' },
  secondary: { color: color.textSecondary },
  cardHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 36 },
  // Rows are 10 pt top and bottom (4322:7898).
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap', minHeight: minTap, paddingVertical: 10 },
  rowMain: { flexDirection: 'row', alignItems: 'center', gap: space.md, flex: 1, minWidth: 200, minHeight: minTap },
  rowText: { flex: 1, gap: space.xxs },
  iconTile: { width: size.avatar.md, height: size.avatar.md, borderRadius: radius.sm, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
});
