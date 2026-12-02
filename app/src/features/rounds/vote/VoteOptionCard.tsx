// Figma: 4207:4571 3.6 Vote (activity card) · 4171:1489 Vote closed · Confirmed (frozen card)
// One card for an open ballot and a closed result: `editable` shows the checkbox, a frozen card shows Picked on the
// winner. Both keep the aggregate bar and an explicit Details action; voters' names are never shown.
import Feather from '@expo/vector-icons/Feather';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatCount, joinMeta } from '@/lib/format';
import { Card, Overline, Tag } from '@/ui';
import { color, minTap, radius, size, space, type } from '@/ui/theme';
import { priceText } from '../suggestions/SuggestionsScreen';
import type { VoteActivity } from './api';

export function VoteOptionCard({ activity, when, approvals, eligible, editable, checked, picked, onToggle, onDetails }: {
  activity: VoteActivity; when: string | null; approvals: number; eligible: number; editable: boolean; checked: boolean;
  picked: boolean; onToggle: () => void; onDetails: () => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const meta = joinMeta([priceText(activity), activity.area, activity.category]);
  const votes = formatCount(approvals, 'vote');
  const share = eligible > 0 ? Math.min(1, approvals / eligible) : 0;
  const top = <View style={styles.top}>
    {activity.image_url && !imageFailed
      ? <Image source={{ uri: activity.image_url }} style={styles.thumb} accessible={false} onError={() => setImageFailed(true)} />
      : <View style={[styles.thumb, styles.placeholder]} />}
    <View style={styles.text}>
      {when && <Overline>{when}</Overline>}
      <Text style={type.title2} numberOfLines={2}>{activity.name}</Text>
      {meta ? <Text style={styles.caption} numberOfLines={1}>{meta}</Text> : null}
    </View>
    {editable
      ? <View style={[styles.box, checked && styles.boxOn]}>{checked && <Feather name="check" size={size.mapIcon} color={color.onPrimary} />}</View>
      : picked && <Tag label="Picked" variant="dark" />}
  </View>;
  return <Card variant="dense" style={styles.card}>
    {editable
      ? <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={onToggle}
        accessibilityLabel={`${activity.name}, ${joinMeta([when, meta])}, ${votes}`} style={styles.hit}>{top}</Pressable>
      : <View accessible accessibilityLabel={`${activity.name}${picked ? ', picked' : ''}, ${votes}`}>{top}</View>}
    <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.fill, { width: `${Math.round(share * 100)}%` }]} />
    </View>
    <View style={styles.bottom}>
      <Text style={styles.callout}>{votes}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`Details: ${activity.name}`} onPress={onDetails} style={styles.details}>
        <Text style={type.subhead}>Details</Text>
        <Feather name="chevron-right" size={size.mapIcon - 2} color={color.text} />
      </Pressable>
    </View>
  </Card>;
}

const BOX = 22;
const THUMB = 64;
const styles = StyleSheet.create({
  card: { gap: space.sm },
  hit: { minHeight: minTap },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.md, backgroundColor: color.muted },
  placeholder: { backgroundColor: color.orangeSoft },
  text: { flex: 1, gap: space.xxs },
  caption: { ...type.caption, color: color.textSecondary },
  callout: { ...type.callout, color: color.textSecondary },
  box: { width: BOX, height: BOX, borderRadius: radius.xs, borderWidth: 1.5, borderColor: color.lineStrong,
    alignItems: 'center', justifyContent: 'center', backgroundColor: color.bg },
  boxOn: { backgroundColor: color.primary, borderColor: color.primary },
  track: { height: space.xs + 2, borderRadius: radius.pill, backgroundColor: color.muted, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: color.primary },
  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  details: { minHeight: minTap, minWidth: minTap, flexDirection: 'row', alignItems: 'center', gap: space.xxs },
});
