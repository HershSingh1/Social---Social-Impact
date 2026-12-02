// Event detail (4169:333) for a personal event: who posted it, linking to their organizer page (4197:3750).
import Feather from '@expo/vector-icons/Feather';
import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Label } from '../../ui';
import { color, minTap, opacity, radius, size, space, type } from '../../ui/theme';
import { loadOrganizer, organizerKey } from './organizer';

export function HostRow({ hostId }: { hostId: string }) {
  const organizer = useQuery({ queryKey: organizerKey(hostId), queryFn: () => loadOrganizer(hostId) });
  const name = organizer.data?.display_name?.trim();
  // The whole row opens the organizer page, as the host line does in 4169:363.
  return <Pressable accessibilityRole="button" accessibilityLabel={name ? `See events by ${name}` : 'See the host’s events'}
    onPress={() => router.push(`/organizer/${hostId}` as Href)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
    <View style={styles.tile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Feather name="user" size={size.menuIcon} color={color.text} />
    </View>
    <View style={styles.text}>
      <Label style={type.subhead}>{name ? `Hosted by ${name}` : 'Hosted by a Sidequest member'}</Label>
      <Label style={styles.detail}>Personal event</Label>
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  row: { minHeight: minTap, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 6 },
  pressed: { opacity: opacity.pressed },
  detail: { ...type.caption, color: color.textSecondary },
  tile: { width: size.iconTile, height: size.iconTile, borderRadius: radius.sm, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: space.xxs },
});
