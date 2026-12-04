// Figma: 4192:3722 Group hub → stop repeating (file 2kbelG2zUMSgjLrSy0YLUF). A row per repeating plan or round under
// Upcoming, with an on switch for the organizer. Turning it off asks first; the plan and its past outings stay.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { Button, Card, ErrorState, Label, Loading, Sheet } from '../../ui';
import { color, minTap, radius, size, space, type } from '../../ui/theme';
import { fetchRepeats, repeatDetail, repeatsKey, repeatTitle, stopFailed, stopRepeat, type RepeatRow } from './hub';
import { Icon } from '@/ui/Icon';

export function RepeatingPlans({ groupId, userId }: { groupId: string; userId: string }) {
  const client = useQueryClient();
  const query = useQuery({ queryKey: repeatsKey(userId, groupId), queryFn: () => fetchRepeats(groupId) });
  const [confirming, setConfirming] = useState<RepeatRow | null>(null);

  if (query.isPending) return <Loading label="Loading repeating plans…" />;
  if (!query.data) return <ErrorState message="Couldn’t load repeating plans." onRetry={async () => { await query.refetch(); }} />;
  // Empty: nothing repeats, so the hub shows no row (the frame has none either).
  if (query.data.length === 0) return null;

  const close = () => setConfirming(null);
  const title = confirming ? repeatTitle(confirming) : '';
  return <>
    {query.isError && <ErrorState message="Couldn’t refresh repeating plans. Showing what we loaded last."
      onRetry={async () => { await query.refetch(); }} />}
    {query.data.map(row => <Card key={`${row.kind}:${row.id}`} variant="dense">
      <View style={styles.row}>
        <View style={styles.tile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Icon name="repeat" size={20} color={color.orangeInk} />
        </View>
        <View style={styles.flex}>
          <Label style={type.bodyStrong}>{repeatTitle(row)}</Label>
          <Label style={styles.caption}>{repeatDetail(row)}</Label>
        </View>
        {row.can_stop
          ? <Switch accessibilityLabel={`${repeatTitle(row)}, ${row.title}, repeating. Turn off to stop repeating`}
            value onValueChange={on => { if (!on) setConfirming(row); }} trackColor={{ true: color.primary }} style={styles.switch} />
          : <Label style={styles.caption}>On</Label>}
      </View>
    </Card>)}
    <Sheet title="Stop repeating?" visible={confirming !== null} onClose={close}>
      <Label style={styles.secondary}>No more “{title}” plans will be created.</Label>
      <Button label="Stop repeating" errorMessage={stopFailed} onPress={async () => {
        if (!confirming) return;
        try {
          await stopRepeat(confirming);
          close();
        } finally {
          await client.invalidateQueries({ queryKey: repeatsKey(userId, groupId) });
        }
      }} />
      <Button label="Cancel" variant="text" onPress={close} />
    </Sheet>
  </>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap },
  flex: { flex: 1 },
  tile: { width: size.avatar.md, height: size.avatar.md, borderRadius: radius.sm, backgroundColor: color.tileFill,
    borderWidth: 1, borderColor: color.tileBorder, alignItems: 'center', justifyContent: 'center' },
  switch: { minHeight: minTap, minWidth: minTap },
  caption: { ...type.caption, color: color.textSecondary },
  secondary: { color: color.textSecondary },
});
