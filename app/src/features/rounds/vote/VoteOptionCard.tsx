// Figma: 4207:4571 3.6 Vote (activity card) · 4171:1489 Vote closed · Confirmed (frozen card)
// One card for an open ballot and a closed result: `editable` shows the checkbox, a frozen card shows Picked on the
// winner. Both keep the aggregate bar, the approvers' avatars (up to four, decision PL2) and an explicit Details action.
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatCount, joinMeta } from '@/lib/format';
import { Card, Overline, Tag } from '@/ui';
import { color, minTap, radius, size, space, type } from '@/ui/theme';
import { priceText } from '../suggestions/SuggestionsScreen';
import type { Voter, VoteActivity } from './api';
import { Icon } from '@/ui/Icon';

const MAX_FACES = 4;

export function VoteOptionCard({ activity, when, place, approvals, voters, eligible, editable, checked, picked, onToggle, onDetails }: {
  activity: VoteActivity; when: string | null; place: string; approvals: number; voters: Voter[]; eligible: number;
  editable: boolean; checked: boolean; picked: boolean; onToggle: () => void; onDetails: () => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const meta = joinMeta([priceText(activity), place, activity.category]);
  const votes = formatCount(approvals, 'vote');
  const share = eligible > 0 ? Math.min(1, approvals / eligible) : 0;
  const top = <View style={styles.top}>
    {activity.image_url && !imageFailed
      ? <Image source={{ uri: activity.image_url }} style={styles.thumb} accessible={false} onError={() => setImageFailed(true)} />
      : <View style={[styles.thumb, styles.placeholder]} />}
    <View style={styles.text}>
      {when && <Overline>{when}</Overline>}
      <Text style={styles.name} numberOfLines={2}>{activity.name}</Text>
      {meta ? <Text style={styles.caption} numberOfLines={1}>{meta}</Text> : null}
    </View>
    {editable
      ? <View style={[styles.box, checked && styles.boxOn]}>{checked && <Icon name="check" size={size.mapIcon} color={color.onPrimary} />}</View>
      : picked && <Tag label="Picked" variant="dark" />}
  </View>;
  const who = voters.length > 0 ? `, ${voters.map(v => v.name).join(', ')}` : '';
  return <Card variant="dense" style={[styles.card, styles.shadow]}>
    {editable
      ? <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={onToggle}
        accessibilityLabel={`${activity.name}, ${joinMeta([when, meta])}, ${votes}${who}`} style={styles.hit}>{top}</Pressable>
      : <View accessible accessibilityLabel={`${activity.name}${picked ? ', picked' : ''}, ${votes}${who}`}>{top}</View>}
    <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.fill, { width: `${Math.round(share * 100)}%` }]} />
    </View>
    <View style={styles.bottom}>
      {voters.length > 0 && <Faces people={voters.slice(0, MAX_FACES)} />}
      <Text style={[styles.caption, styles.flex]}>
        {voters.length > MAX_FACES ? `+${voters.length - MAX_FACES} · ${votes}` : votes}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`Details: ${activity.name}`} onPress={onDetails} style={styles.details}>
        <Text style={styles.detailsText}>Details</Text>
        <Icon name="chevron-right" size={14} color={color.text} />
      </Pressable>
    </View>
  </Card>;
}

// The voters' faces are 24 pt on the strong surface with secondary initials, overlapping 8 pt (4207:4571). They differ
// from the pink and amber avatars used elsewhere, so they are drawn here.
function Faces({ people }: { people: Voter[] }) {
  return <View style={styles.faces} accessible accessibilityLabel={people.map(p => p.name).join(', ')}>
    {people.map((person, index) => <View key={person.id} style={[styles.face, index > 0 && styles.faceOverlap]}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {person.uri ? <Image source={{ uri: person.uri }} style={styles.facePhoto} accessible={false} />
        : <Text maxFontSizeMultiplier={1} style={styles.initial}>{Array.from(person.name.trim())[0]?.toLocaleUpperCase() ?? '?'}</Text>}
    </View>)}
  </View>;
}

const BOX = 22;
const THUMB = 64;
const styles = StyleSheet.create({
  // Option card (4207:4571): px12 py10, gap 8, lighter shadow than a plain card: 0 8 24 rgba(66,28,46,.09) + 0 1 3 .05.
  card: { gap: space.sm, paddingVertical: 10 },
  shadow: { boxShadow: [
    { offsetX: 0, offsetY: 8, blurRadius: 24, color: 'rgba(66,28,46,0.09)' },
    { offsetX: 0, offsetY: 1, blurRadius: 3, color: 'rgba(66,28,46,0.05)' },
  ] },
  name: { ...type.headline, color: color.text },
  detailsText: { ...type.captionStrong, color: color.text },
  faces: { flexDirection: 'row', alignItems: 'center' },
  face: { width: size.avatar.xs, height: size.avatar.xs, borderRadius: size.avatar.xs / 2, backgroundColor: color.strong,
    borderWidth: 1.5, borderColor: color.bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  faceOverlap: { marginLeft: -space.sm },
  facePhoto: { width: '100%', height: '100%' },
  initial: { ...type.tab, letterSpacing: 0, color: color.textSecondary },
  hit: { minHeight: minTap },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.md, backgroundColor: color.muted },
  placeholder: { backgroundColor: color.orangeSoft },
  text: { flex: 1, gap: space.xxs },
  flex: { flex: 1 },
  caption: { ...type.caption, color: color.textSecondary },
  box: { width: BOX, height: BOX, borderRadius: radius.xs, borderWidth: 1.5, borderColor: color.lineStrong,
    alignItems: 'center', justifyContent: 'center', backgroundColor: color.bg },
  boxOn: { backgroundColor: color.primary, borderColor: color.primary },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: color.muted, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: color.primary },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  details: { minHeight: minTap, minWidth: minTap, flexDirection: 'row', alignItems: 'center', gap: space.xxs },
});
