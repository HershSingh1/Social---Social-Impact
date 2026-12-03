import Feather from '@expo/vector-icons/Feather';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect, useState, type ComponentProps } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Marker } from 'react-native-maps';
import { Label } from '../../ui';
import { color, minTap, radius, shadow, size, space, type } from '../../ui/theme';
import { useFilters } from './FiltersContext';
import { QUICK_LABEL, type QuickFilter } from './quick';
import { cardPrice, isEvent, nextSession } from './catalog';
import { formatCardDateLine, joinMeta } from '../../lib/format';
import type { Experience } from './useExperiences';

// Figma: 4223:5823 4.3 Map (file 2kbelG2zUMSgjLrSy0YLUF); first built from 28:4763 in MkYNxuYFuktTR0yGExJnK7.
type IconName = ComponentProps<typeof Feather>['name'];

/** A 40 pt white circle with an icon. The pressable around it is 44 x 44 pt. */
export function RoundButton({ icon, label, selected, onPress }: {
  icon: IconName; label: string; selected?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }}
    onPress={onPress} style={styles.hitArea}>
    <View style={[styles.round, selected && styles.roundSelected]}>
      <Feather name={icon} size={size.mapIcon} color={selected ? color.onPrimary : color.text} />
    </View>
  </Pressable>;
}

type QuickIcon = { feather: IconName } | { mci: ComponentProps<typeof MaterialCommunityIcons>['name'] };
type QuickItem = { label: string; icon: QuickIcon; on: boolean; toggle: () => void };

/** The 4.3 quick filters under the chips: Top picks, Events, Friends, Tonight, Free, Outdoors, Saved. Each one is a
 * toggle and they combine. Free and Outdoors are the Filters sheet's price and activity, so the sheet shows them too.
 * Friends and Saved need an account. */
export function QuickFilterRow({ on, onToggle, signedIn }: { on: ReadonlySet<QuickFilter>; onToggle: (filter: QuickFilter) => void; signedIn: boolean }) {
  const { filters, setPrice, setActivity } = useFilters();
  const quick = (filter: QuickFilter, icon: QuickIcon): QuickItem =>
    ({ label: QUICK_LABEL[filter], icon, on: on.has(filter), toggle: () => onToggle(filter) });
  const free = filters.price === 'free';
  const outdoors = filters.activity === 'Outdoors';
  const items: QuickItem[] = [
    quick('top-picks', { mci: 'star-four-points-outline' }),
    quick('events', { mci: 'ticket-outline' }),
    ...(signedIn ? [quick('friends', { feather: 'users' })] : []),
    quick('tonight', { feather: 'clock' }),
    { label: 'Free', icon: { feather: 'dollar-sign' }, on: free, toggle: () => setPrice(free ? 'any' : 'free') },
    { label: 'Outdoors', icon: { feather: 'compass' }, on: outdoors, toggle: () => setActivity(outdoors ? 'all' : 'Outdoors') },
    ...(signedIn ? [quick('saved', { feather: 'bookmark' })] : []),
  ];
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoryScroll} contentContainerStyle={styles.categories}
    accessibilityLabel="Quick filters">
    {items.map(item => {
      const tint = item.on ? color.onPrimary : color.text;
      return <Pressable key={item.label} accessibilityRole="checkbox" accessibilityLabel={item.label}
        accessibilityState={{ checked: item.on }} onPress={item.toggle} style={styles.category}>
        <View style={[styles.circle, item.on && styles.circleSelected]}>
          {'feather' in item.icon
            ? <Feather name={item.icon.feather} size={size.mapIcon} color={tint} />
            : <MaterialCommunityIcons name={item.icon.mci} size={size.mapIcon} color={tint} />}
        </View>
        <Label style={styles.categoryLabel} numberOfLines={2}>{item.label}</Label>
      </Pressable>;
    })}
  </ScrollView>;
}

// Every labelled pin has the same width, so the photo's centre can sit on the coordinate.
const LABEL_WIDTH = 112;
const PIN_PADDING = space.xs;
const PIN_WIDTH = PIN_PADDING * 2 + size.mapPinSelected + space.sm + LABEL_WIDTH;
const LABEL_HEIGHT = type.captionStrong.lineHeight + type.caption.lineHeight;
const PHOTO_WIDTH = PIN_PADDING * 2 + size.mapPinSelected;

/** The pins whose name and price fit on screen without touching another label or photo, as in 4.3. `points` are the
 * pins' screen positions from the map. The selected pin goes first, then the rest in list order; a pin whose label
 * would collide keeps only its photo. */
export function labelledPins(points: { id: string; x: number; y: number }[], selectedId?: string): Set<string> {
  const ordered = [...points.filter(p => p.id === selectedId), ...points.filter(p => p.id !== selectedId)];
  const labels: { x: number; y: number }[] = [];
  const shown = new Set<string>();
  const radius = size.mapPin / 2;
  for (const pin of ordered) {
    // The two text lines sit right of the photo, centred on it. Another photo touching them, or another label in the
    // same band, hides this one.
    const left = pin.x + radius + space.sm;
    const right = pin.x - radius - PIN_PADDING + PIN_WIDTH;
    const blockedByPhoto = points.some(p => p.id !== pin.id && Math.abs(p.y - pin.y) < LABEL_HEIGHT / 2 + radius
      && p.x + radius > left && p.x - radius < right);
    const blockedByLabel = labels.some(l => Math.abs(l.x - pin.x) < PIN_WIDTH && Math.abs(l.y - pin.y) < LABEL_HEIGHT);
    if (blockedByPhoto || blockedByLabel) continue;
    labels.push(pin);
    shown.add(pin.id);
  }
  return shown;
}

function PinLabel({ item }: { item: Experience }) {
  // Map pin = price · day/time (Text formats 4212:5070).
  const next = isEvent(item) ? nextSession(item) : null;
  const when = next ? formatCardDateLine(next) : item.timing_kind === 'flexible' ? item.hours_text : null;
  return <View style={styles.pinText}>
    <Label style={styles.pinName} numberOfLines={1}>{item.name}</Label>
    <Label style={styles.pinCaption} numberOfLines={1}>{joinMeta([cardPrice(item), when])}</Label>
  </View>;
}

/** A round photo with the name and "price · when" beside it. The selected one has a larger photo with a dark ring (Figma puts it on a white card, but a background on a pin paints over its photo and text in the map's snapshot). */
export function PlaceMarker({ item, selected, showLabel = true, onPress }: {
  item: Experience; selected: boolean; showLabel?: boolean; onPress: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [settledLook, setSettledLook] = useState<string>();
  const look = `${selected}-${loaded}-${showLabel}`;
  // The map draws a custom pin once, so keep it redrawing until the photo is in and the selected look has settled.
  useEffect(() => {
    const timer = setTimeout(() => setSettledLook(look), 600);
    return () => clearTimeout(timer);
  }, [look]);
  const photo = selected ? size.mapPinSelected : size.mapPin;
  const centerX = PIN_PADDING + photo / 2;
  const width = showLabel ? PIN_WIDTH : PHOTO_WIDTH;
  return <Marker identifier={item.id} accessibilityLabel={item.name} coordinate={{ latitude: item.lat!, longitude: item.lng! }}
    anchor={{ x: centerX / width, y: 0.5 }}
    tracksViewChanges={settledLook !== look || selected} onPress={event => { event.stopPropagation(); onPress(); }}>
    <View style={[styles.pin, { width }]}>
      {item.image_url
        ? <Image source={{ uri: item.image_url }} onLoadEnd={() => setLoaded(true)} accessible={false}
          style={[styles.photo, selected && styles.photoSelected, { width: photo, height: photo, borderRadius: photo / 2 }]} />
        : <View style={[styles.photo, selected && styles.photoSelected, styles.noPhoto, { width: photo, height: photo, borderRadius: photo / 2 }]} />}
      {showLabel && <PinLabel item={item} />}
    </View>
  </Marker>;
}

const styles = StyleSheet.create({
  hitArea: { width: minTap, height: minTap, alignItems: 'center', justifyContent: 'center' },
  round: { width: size.mapButton, height: size.mapButton, borderRadius: radius.pill, backgroundColor: color.bg,
    alignItems: 'center', justifyContent: 'center', boxShadow: [...shadow.card] },
  roundSelected: { backgroundColor: color.primary },
  categoryScroll: { backgroundColor: color.bg, flexGrow: 0 },
  categories: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  category: { width: 64, minHeight: minTap, alignItems: 'center', gap: space.xs },
  circle: { width: size.categoryCircle, height: size.categoryCircle, borderRadius: radius.pill, backgroundColor: color.orangeSoft,
    borderWidth: 1.5, borderColor: color.orange, alignItems: 'center', justifyContent: 'center' },
  circleSelected: { backgroundColor: color.primary, borderColor: color.primary },
  categoryLabel: { ...type.caption, color: color.text, textAlign: 'center' },
  pin: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: PIN_PADDING },
  // A border, not the card shadow: the map snapshots a pin once, and a boxShadow layer comes out blank in the snapshot.
  photo: { borderWidth: 2, borderColor: color.bg },
  photoSelected: { borderWidth: 3, borderColor: color.primary },
  noPhoto: { backgroundColor: color.orange },
  pinText: { width: LABEL_WIDTH },
  pinName: { ...type.captionStrong, color: color.text },
  pinCaption: { ...type.caption, color: color.textSecondary },
});
