// Figma 4145:25677, board D: Past outings on the group page. Totals and labels only (N7).
import { useQuery } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Empty, ErrorState, Label, Loading, Tag } from '../../ui';
import { color, space, type } from '../../ui/theme';
import { formatDay } from '../../lib/time';
import { SummaryLine } from '../feedback/OutingFeedback';
import { fetchGroupHistory, groupHistoryKey, outingBadges } from './outings';

/** `onOpenAlbum` opens one outing's album (6.2 Album 4208:5370); without it the rows are read-only. */
export function PastOutings({ groupId, onOpenAlbum }: { groupId: string; onOpenAlbum?: (planId: string) => void }) {
  const query = useQuery({ queryKey: groupHistoryKey(groupId), queryFn: () => fetchGroupHistory(groupId) });
  if (query.isPending) return <Card><Loading label="Loading past outings…" /></Card>;
  if (!query.data) return <Card><ErrorState message="Couldn’t load past outings." onRetry={() => { void query.refetch(); }} /></Card>;

  const rows = query.data;
  const happened = rows.filter(r => r.countsAsOuting).length;
  return <Card>
    <View style={styles.header}>
      <Label accessibilityRole="header" style={type.title2}>Past outings</Label>
      {rows.length > 0 && <Label style={styles.caption}>{happened} happened</Label>}
    </View>
    {query.isError && <ErrorState message="Couldn’t refresh past outings. Showing what we loaded last." onRetry={() => { void query.refetch(); }} />}
    {rows.length === 0
      ? <Empty title="No past outings yet" description="Plans that have ended show up here." />
      : rows.map(row => {
        const badges = outingBadges(row);
        return <View key={row.planId} style={styles.row}>
          <View accessible style={styles.info} accessibilityLabel={`${row.name}, ${formatDay(row.startAt)}. ${badges.map(b => b.label).join(', ')}`}>
            <Label style={type.bodyStrong}>{row.name}</Label>
            <Label style={styles.caption}>{formatDay(row.startAt)}</Label>
            <View style={styles.badges}>{badges.map(b => <Tag key={b.label} label={b.label} variant={b.variant} />)}</View>
          </View>
          {!row.cancelled && <SummaryLine planId={row.planId} />}
          {!row.cancelled && onOpenAlbum && <View style={styles.open}>
            <Button label="Open album" accessibilityLabel={`Open album for ${row.name}, ${formatDay(row.startAt)}`} variant="secondary" size="small"
              onPress={async () => onOpenAlbum(row.planId)} />
          </View>}
        </View>;
      })}
    {rows.some(r => !r.cancelled) && <Label style={styles.caption}>Only people who chose to share are counted. You never see who shared or why.</Label>}
  </Card>;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.md },
  caption: { ...type.caption, color: color.textSecondary },
  row: { gap: space.xxs, paddingVertical: space.sm },
  info: { gap: space.xxs },
  open: { alignSelf: 'flex-start' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xxs },
});
