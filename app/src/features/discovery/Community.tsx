// Figma: 4174:1178 Discover · Community, 4174:1761 Premium information.
import Feather from '@expo/vector-icons/Feather';
import { Image, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Avatar, Button, Card, Label, Sheet } from '@/ui';
import { color, inset, minTap, radius, size, space, type } from '@/ui/theme';
import { cardMeta, type Origin } from './catalog';
import { useAuthorName } from './localSpots';
import type { Experience } from './useExperiences';

export function DiscoverSegments({ community, onChoose, onPremium }: {
  community: boolean; onChoose: (community: boolean) => void; onPremium: () => void;
}) {
  return <View style={styles.segments}>
    <Segment label="Events & places" selected={!community} onPress={() => onChoose(false)} />
    <View style={[styles.communitySegment, community && styles.selected]}>
      <Segment label="Community" selected={community} onPress={() => onChoose(true)} />
      <Pressable accessibilityRole="button" accessibilityLabel="About Premium" onPress={onPremium} style={styles.iconButton}>
        <Label style={styles.premiumBadge}>✦</Label>
      </Pressable>
    </View>
  </View>;
}

function Segment({ label, selected, onPress, role = 'checkbox' }: {
  label: string; selected: boolean; onPress: () => void; role?: 'checkbox' | 'button';
}) {
  return <Pressable accessibilityRole={role} accessibilityLabel={label} accessibilityState={{ checked: selected, selected }}
    onPress={onPress} style={[styles.segment, selected && styles.selected]}>
    <Label style={type.captionStrong}>{label === 'Show list' ? 'List' : label === 'Show map' ? 'Map' : label}</Label>
  </Pressable>;
}

export function CommunityControls({ mode, typed, onSearch, onMode, onShare }: {
  mode: 'map' | 'list'; typed: string; onSearch: (text: string) => void; onMode: (mode: 'map' | 'list') => void; onShare?: () => void;
}) {
  return <>
    <View style={styles.controls}>
      <View style={styles.search}>
        <Feather name="search" size={size.mapIcon} color={color.textSecondary} />
        <TextInput accessibilityLabel="Search" value={typed} onChangeText={onSearch} style={styles.input}
          placeholder="Find local experiences" placeholderTextColor={color.textMuted} autoCorrect={false} clearButtonMode="while-editing" />
      </View>
      <View style={[styles.segments, styles.mode]}>
        <Segment label="Show list" selected={mode === 'list'} role="button" onPress={() => onMode('list')} />
        <Segment label="Show map" selected={mode === 'map'} role="button" onPress={() => onMode('map')} />
      </View>
    </View>
    {onShare && <Pressable accessibilityRole="button" accessibilityLabel="Share an experience" onPress={onShare}>
      <Card variant="dense">
        <View style={styles.row}>
          <View style={styles.accentIcon}><Feather name="plus" size={size.mapIcon} color={color.text} /></View>
          <Label style={[type.subhead, styles.flex]}>Share an experience</Label>
          <Feather name="chevron-right" size={size.mapIcon} color={color.text} />
        </View>
      </Card>
    </Pressable>}
  </>;
}

export function CommunityCard({ item, origin, onOpen }: { item: Experience; origin: Origin; onOpen: () => void }) {
  const author = useAuthorName(item.added_by);
  const { meta } = cardMeta(item, origin);
  return <Card variant="dense">
    {item.image_url && <Image source={{ uri: item.image_url }} style={styles.photo} accessible={false} />}
    <Label style={type.headline}>{item.name}</Label>
    <View style={styles.row}>
      {author && <Avatar name={author} size="sm" />}
      <View style={styles.cardText}>
        {author && <Label style={type.subhead}>Posted by {author}</Label>}
        <Label style={styles.meta}>{meta}</Label>
      </View>
      <Button label="View experience" accessibilityLabel={item.name} size="small" onPress={onOpen} />
    </View>
  </Card>;
}

export function PremiumInformation({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return <Sheet title="Plan with your city" visible={visible} onClose={onClose} showClose={false}
    leading={<View style={styles.premiumIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Label style={type.title2}>✦</Label>
    </View>}>
    <Label style={styles.meta}>Community is included with Figo. Find and share ideas from people in your city.</Label>
    {[
      'Ideas for local experiences and activities',
      'Timing, cost and tips from the people who shared them',
      'Suggestions tailored to your interests',
    ].map(line => <View key={line} style={styles.row}>
      <Feather name="check" size={size.mapIcon} color={color.text} accessible={false} />
      <Label style={[type.subhead, styles.flex]}>{line}</Label>
    </View>)}
    <Button label="Got it" onPress={onClose} />
    <Label style={styles.sheetFoot}>Events and places stay free.</Label>
  </Sheet>;
}

const styles = StyleSheet.create({
  segments: { flexDirection: 'row', backgroundColor: color.muted, borderRadius: radius.sm, padding: space.xs },
  segment: { flex: 1, minHeight: minTap, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  selected: { backgroundColor: color.bg },
  communitySegment: { flex: 1, flexDirection: 'row', alignItems: 'center', borderRadius: radius.sm },
  iconButton: { minWidth: minTap, minHeight: minTap, alignItems: 'center', justifyContent: 'center' },
  premiumBadge: {
    ...type.subhead, paddingHorizontal: space.xs, borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.orange, borderRadius: radius.pill, color: color.orangeInk, backgroundColor: color.orangeSoft,
  },
  controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  search: {
    flex: 1, minWidth: size.homePhoto, flexDirection: 'row', alignItems: 'center', minHeight: minTap,
    paddingHorizontal: inset.field, gap: space.sm, borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.lineStrong, borderRadius: radius.sm, backgroundColor: color.bg,
  },
  input: { ...type.body, flex: 1, color: color.text, paddingVertical: space.sm },
  mode: { minWidth: size.homePhoto, flexGrow: 0 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  cardText: { flex: 1, flexBasis: size.thumb, gap: space.xxs },
  meta: { ...type.callout, color: color.textSecondary },
  accentIcon: {
    width: size.iconTile, height: size.iconTile, alignItems: 'center', justifyContent: 'center',
    borderColor: color.orange, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm, backgroundColor: color.orangeSoft,
  },
  premiumIcon: {
    width: size.field, height: size.field, alignItems: 'center', justifyContent: 'center',
    borderColor: color.orange, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, backgroundColor: color.orangeSoft,
  },
  sheetFoot: { ...type.caption, color: color.textSecondary, textAlign: 'center' },
  photo: { width: '100%', aspectRatio: 326 / 96, borderRadius: radius.md, backgroundColor: color.surface },
});
