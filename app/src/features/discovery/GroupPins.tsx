// Figma: 4223:5823 4.3 Map, 4196:3726 Map → pin preview (group-scoped approximate positions). Visual fidelity unverified.
// Pins are the server's approximate spots with an initial only; the midpoint is drawn only when the server sends one.
import { StyleSheet, View } from 'react-native';
import { Marker } from 'react-native-maps';
import { Button, Label } from '../../ui';
import { color, radius, space, type } from '../../ui/theme';
import { useGroupLocation, locationSummary } from './groupLocation';

/** Drawn inside the MapView. Nothing renders while loading, on error with nothing cached, or for no group. */
export function GroupPinMarkers({ userId, groupId }: { userId?: string; groupId?: string }) {
  const view = useGroupLocation(userId, groupId).data;
  if (!groupId || !view) return null;
  return <>
    {view.pins.map((pin, index) => <Marker key={`${index}-${pin.latitude}-${pin.longitude}`} tracksViewChanges={false} coordinate={pin}
      accessibilityLabel={`${pin.mine ? 'Your' : 'Friend'} approximate location, ${pin.initial}`}>
      <View style={[styles.pin, pin.mine && styles.mine]}><Label style={[styles.initial, !pin.mine && styles.initialOnOrange]}>{pin.initial}</Label></View>
    </Marker>)}
    {view.midpoint && <Marker tracksViewChanges={false} coordinate={view.midpoint} accessibilityLabel="Group midpoint">
      <View style={styles.midpoint}><Label style={styles.initial}>Midpoint</Label></View>
    </Marker>}
  </>;
}

/** The status line over the map: Loading, Error (Try again keeps the pins), Empty and Ready in words. `onShare` opens
 * the sharing sheet, to start sharing after "Not now" or to stop; 4.3 has no header button for it. */
export function GroupPinsStatus({ userId, groupId, groupName, onShare }: { userId?: string; groupId?: string; groupName: string; onShare?: () => void }) {
  const query = useGroupLocation(userId, groupId);
  if (!groupId) return null;
  if (query.gone) return <View style={styles.note}>
    <Label accessibilityLiveRegion="polite" style={type.bodyStrong}>No shared locations</Label>
    <Label>You are no longer in {groupName}, so there is nothing to show.</Label>
  </View>;
  if (query.isPending) return <Label accessibilityLiveRegion="polite" style={styles.note}>Loading shared locations…</Label>;
  if (!query.data) return <View style={styles.note}>
    <Label accessibilityRole="alert">Couldn’t load shared locations.</Label>
    <Button label="Try again" size="small" variant="secondary" onPress={async () => { await query.refetch(); }} />
  </View>;
  return <View style={styles.note}>
    {query.isError && <Label accessibilityRole="alert">Couldn’t refresh. Showing what was here before.</Label>}
    <Label accessibilityLiveRegion="polite">{locationSummary(groupName, query.data)}</Label>
    {onShare && <Button label={query.data.state === 'not_sharing' ? 'Share my location' : 'Sharing settings'} size="small" variant="secondary" onPress={onShare} />}
    {query.isError && <Button label="Try again" size="small" variant="secondary" onPress={async () => { await query.refetch(); }} />}
  </View>;
}

const styles = StyleSheet.create({
  note: { ...type.callout, backgroundColor: color.bg, padding: space.sm, borderRadius: radius.sm, gap: space.xs },
  // A border, not a shadow: the map snapshots a marker once.
  pin: { minWidth: 32, height: 32, borderRadius: radius.pill, backgroundColor: color.orange, borderWidth: 2, borderColor: color.bg, alignItems: 'center', justifyContent: 'center' },
  mine: { backgroundColor: color.primary },
  midpoint: { paddingHorizontal: space.sm, height: 32, borderRadius: radius.pill, backgroundColor: color.primary, borderWidth: 2, borderColor: color.bg, alignItems: 'center', justifyContent: 'center' },
  initial: { ...type.captionStrong, color: color.onPrimary },
  initialOnOrange: { color: color.text },
});
