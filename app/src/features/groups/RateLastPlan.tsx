// Figma: 4223:5367 Rate your last plan (on 2.4 Group Hub 4223:5309, file 2kbelG2zUMSgjLrSy0YLUF). The newest past plan
// the viewer went to, with five stars.
// TODO: the stars only open the album today. Star ratings are written by `publish_review` (public, needs consent, one
// per outing) and there is no read of "my rating for this plan", so the card can't show a saved rating or take a tap on
// a star. Private feedback has three answers, not stars. Needs a decision before stars can be tappable here.
import { useQuery } from '@tanstack/react-query';
import { Star } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { Label } from '../../ui';
import { Icon } from '@/ui/Icon';
import { formatDay } from '../../lib/time';
import { color, opacity, radius, size, space, type } from '../../ui/theme';
import { fetchGroupHistory, groupHistoryKey } from '../outings/outings';

export function RateLastPlan({ groupId, onOpenAlbum }: { groupId: string; onOpenAlbum: (planId: string) => void }) {
  const history = useQuery({ queryKey: groupHistoryKey(groupId), queryFn: () => fetchGroupHistory(groupId) });
  // Quiet while loading or failing: this card is an extra on the hub and never blocks it.
  const last = history.data?.find(outing => !outing.cancelled && outing.youWent);
  if (!last) return null;
  const when = formatDay(last.startAt).replace(/^\w+, /, '');
  return <View style={styles.wrap}>
    <Label accessibilityRole="header" style={styles.overline}>Rate your last plan</Label>
    <Pressable accessibilityRole="button" accessibilityLabel={`Rate ${last.name}, ${when}. Opens the album`}
      onPress={() => onOpenAlbum(last.planId)} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.thumb} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Icon name="image" size={size.mapIcon} color={color.orangeInk} />
      </View>
      <View style={styles.text}>
        <Label style={type.bodyStrong} numberOfLines={1}>{`${last.name} · ${when}`}</Label>
        <View style={styles.stars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {[1, 2, 3, 4, 5].map(n => <Star key={n} size={16} color={color.textTertiary} strokeWidth={2} />)}
        </View>
      </View>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  overline: { ...type.overline, color: color.textTertiary },
  card: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: 12, minHeight: 72, backgroundColor: color.bg,
    borderRadius: radius.lg, boxShadow: [{ offsetX: 0, offsetY: 1, blurRadius: 3, color: 'rgba(66,28,46,0.05)' },
      { offsetX: 0, offsetY: 8, blurRadius: 24, spreadDistance: -4, color: 'rgba(66,28,46,0.09)' }] },
  pressed: { opacity: opacity.pressed },
  thumb: { width: 48, height: 48, borderRadius: radius.sm, backgroundColor: color.tileFill, borderWidth: 1, borderColor: color.tileBorder,
    alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: space.xs },
  stars: { flexDirection: 'row', gap: 2 },
});
