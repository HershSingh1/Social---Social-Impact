// Event detail (4169:333) for a personal event: who posted it, linking to their organizer page (4197:3750).
import Feather from '@expo/vector-icons/Feather';
import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Button, Label } from '../../ui';
import { color, minTap, radius, size, space, type } from '../../ui/theme';
import { loadOrganizer, organizerKey } from './organizer';

export function HostRow({ hostId }: { hostId: string }) {
  const organizer = useQuery({ queryKey: organizerKey(hostId), queryFn: () => loadOrganizer(hostId) });
  const name = organizer.data?.display_name?.trim();
  return <View style={styles.row}>
    <View style={styles.tile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Feather name="user" size={size.mapIcon} color={color.text} />
    </View>
    <View style={styles.text}>
      <Label style={type.subhead}>{name ? `Hosted by ${name}` : 'Hosted by a Sidequest member'}</Label>
      <Label style={type.caption}>Personal event</Label>
    </View>
    <Button label="See events" accessibilityLabel={name ? `See events by ${name}` : 'See the host’s events'} variant="text" size="compact"
      onPress={() => router.push(`/organizer/${hostId}` as Href)} />
  </View>;
}

const styles = StyleSheet.create({
  row: { minHeight: minTap, flexDirection: 'row', alignItems: 'center', gap: space.md },
  tile: { width: size.iconTile, height: size.iconTile, borderRadius: radius.sm, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: space.xxs },
});
