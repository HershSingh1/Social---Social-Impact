// Figma: 4192:3524 Group hub → Memories (file 2kbelG2zUMSgjLrSy0YLUF): "Past plans" and one card of rows, each a camera tile,
// the plan's name, its date and a chevron to the album.
// The frame's "42 photos" is not shown: `group_history` returns no photo count. Cancelled plans have no album and are left out.
import { useQuery } from '@tanstack/react-query';
import { Pressable, StyleSheet, View } from 'react-native';
import { Card, Empty, ErrorState, Label, Loading } from '../../ui';
import { Icon } from '@/ui/Icon';
import { formatDay } from '../../lib/time';
import { color, opacity, space, type } from '../../ui/theme';
import { fetchGroupHistory, groupHistoryKey } from '../outings/outings';

export function MemoriesList({ groupId, onOpenAlbum }: { groupId: string; onOpenAlbum: (planId: string) => void }) {
  const history = useQuery({ queryKey: groupHistoryKey(groupId), queryFn: () => fetchGroupHistory(groupId) });
  if (history.isPending) return <Loading label="Loading past plans…" />;
  if (!history.data) return <ErrorState message="Couldn’t load past plans." onRetry={async () => { await history.refetch(); }} />;
  const rows = history.data.filter(outing => !outing.cancelled);
  return <View style={styles.wrap}>
    <Label accessibilityRole="header" style={styles.overline}>Past plans</Label>
    {history.isError && <ErrorState message="Couldn’t refresh past plans. Showing what we loaded last." onRetry={async () => { await history.refetch(); }} />}
    {rows.length === 0
      ? <Empty title="No past plans yet" description="Plans that have ended show up here with their album." />
      : <Card style={styles.card}>
        {rows.map((row, index) => {
          const when = formatDay(row.startAt).replace(/^\w+, /, '');
          return <Pressable key={row.planId} accessibilityRole="button" accessibilityLabel={`${row.name}, ${when}. Open album`}
            onPress={() => onOpenAlbum(row.planId)} style={({ pressed }) => [styles.row, index > 0 && styles.divider, pressed && styles.pressed]}>
            <View style={styles.tile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Icon name="camera" size={18} color={color.orangeInk} />
            </View>
            <View style={styles.text}>
              <Label style={type.subhead} numberOfLines={1}>{row.name}</Label>
              <Label style={styles.caption}>{when}</Label>
            </View>
            <Icon name="chevron-right" size={18} color={color.textTertiary} />
          </Pressable>;
        })}
      </Card>}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  overline: { ...type.overline, color: color.textTertiary },
  card: { paddingVertical: space.xs, paddingHorizontal: 16, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: 10 },
  divider: { borderTopWidth: 1, borderTopColor: color.line },
  pressed: { opacity: opacity.pressed },
  tile: { width: 36, height: 36, borderRadius: 9, borderWidth: 1, borderColor: color.tileBorder, backgroundColor: color.tileFill,
    alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: space.xxs },
  caption: { ...type.caption, color: color.textSecondary },
});
