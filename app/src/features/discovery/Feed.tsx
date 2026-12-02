// Figma: 4208:5127 4.1 Discover · revised (file 2kbelG2zUMSgjLrSy0YLUF). The header, search row, seasonal card and
// rows of the Events & places feed. The Map (4.3) and Community keep their own layouts in MapListScreen.
import Feather from '@expo/vector-icons/Feather';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Label, Tag } from '../../ui';
import { color, minTap, radius, shadow, size, space, type } from '../../ui/theme';
import { LocalSpotTags } from './localSpots';
import { cardMeta, type Origin } from './catalog';
import type { Experience } from './useExperiences';

const THUMB = 88;
const SEASON_THUMB = 64;
const ICON_BUTTON = 40;

function IconButton({ icon, label, onPress }: { icon: keyof typeof Feather.glyphMap; label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.iconButton}>
    <Feather name={icon} size={size.tabBarIcon} color={color.text} />
  </Pressable>;
}

/** "Discover", the city it is showing, and the map and + buttons (4208:5130). */
export function FeedHeader({ cityLabel, onChooseCity, onMap, onAdd, addLabel }: {
  cityLabel: string; onChooseCity: () => void; onMap: () => void; onAdd?: () => void; addLabel: string;
}) {
  return <View style={styles.headerRow}>
    <View style={styles.flex}>
      <Label accessibilityRole="header" style={type.title1}>Discover</Label>
      <Pressable accessibilityRole="button" accessibilityLabel={`Location: ${cityLabel}. Change`} onPress={onChooseCity}
        style={styles.city} hitSlop={{ top: 13, bottom: 13 }}>
        <Feather name="map-pin" color={color.textSecondary} size={14} />
        <Label style={styles.cityText}>{cityLabel}</Label>
        <Feather name="chevron-down" color={color.textSecondary} size={14} />
      </Pressable>
    </View>
    <View style={styles.headerButtons}>
      <IconButton icon="map" label="Show map" onPress={onMap} />
      {onAdd && <IconButton icon="plus" label={addLabel} onPress={onAdd} />}
    </View>
  </View>;
}

/** The search field and the filter tile beside it (4208:5142). */
export function SearchRow({ value, onChange, activeFilters, onFilters }: {
  value: string; onChange: (text: string) => void; activeFilters: number; onFilters: () => void;
}) {
  const [focused, setFocused] = useState(false);
  return <View style={styles.searchRow}>
    <View style={[styles.search, focused && styles.searchFocused]}>
      <Feather name="search" size={size.menuIcon} color={color.textTertiary} />
      <TextInput accessibilityLabel="Search" value={value} onChangeText={onChange} style={styles.input}
        placeholder="Events, places, interests" placeholderTextColor={color.textTertiary} autoCorrect={false}
        returnKeyType="search" clearButtonMode="while-editing" onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} />
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={activeFilters ? `Filters, ${activeFilters} applied` : 'Filters'}
      onPress={onFilters} style={styles.filterTile}>
      <Feather name="sliders" size={size.tabIcon} color={color.text} />
      {activeFilters > 0 && <View style={styles.filterBadge} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Label style={styles.filterBadgeText}>{activeFilters}</Label>
      </View>}
    </Pressable>
  </View>;
}

/** The seasonal card above the feed (4208:5154); it opens the seasonal page. */
export function SeasonalCard({ name, count, imageUrl, onPress }: { name: string; count: number; imageUrl?: string | null; onPress: () => void }) {
  const title = `${name}: ${count} ${count === 1 ? 'pick' : 'picks'}`;
  return <Pressable accessibilityRole="button" accessibilityLabel={`Seasonal, ${title}`} onPress={onPress} style={styles.seasonal}>
    <View style={styles.seasonalText}>
      <Label style={styles.overline}>Seasonal</Label>
      <Label style={type.headline} numberOfLines={2}>{title}</Label>
    </View>
    {imageUrl ? <Image source={{ uri: imageUrl }} style={styles.seasonalImage} accessible={false} />
      : <View style={[styles.seasonalImage, styles.placeholder]}><Feather name="sun" size={size.tabIcon} color={color.text} /></View>}
  </Pressable>;
}

/** One feed row (4208:5164): photo, overline, two-line title, one-line meta and a bookmark. */
export function FeedRow({ item, origin, saved, selected, onOpen, onSave }: {
  item: Experience; origin: Origin; saved: boolean; selected: boolean; onOpen: () => void; onSave?: () => void;
}) {
  const { overline, meta } = cardMeta(item, origin);
  return <View style={[styles.row, selected && styles.rowSelected]}>
    <Pressable accessibilityRole="button" onPress={onOpen} style={styles.rowMain}
      accessibilityLabel={`${item.name}${selected ? ', selected' : ''}`}>
      {item.image_url ? <Image source={{ uri: item.image_url }} style={styles.thumb} accessible={false} />
        : <View style={[styles.thumb, styles.placeholder]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Feather name="image" size={size.tabIcon} color={color.textSecondary} />
        </View>}
      <View style={styles.rowText}>
        <Label style={styles.rowOverline} numberOfLines={1}>{overline}</Label>
        <Label style={type.headline} numberOfLines={2}>{item.name}</Label>
        <Label style={styles.meta} numberOfLines={1}>{meta}</Label>
        <LocalSpotTags item={item} />
        {item.matchesInterests && <Tag label="Matches your interests" variant="dark" />}
        {item.booking_required && <Tag label="Booking required" variant="outline" />}
      </View>
    </Pressable>
    {onSave && <Pressable accessibilityRole="button" onPress={onSave} style={styles.bookmark}
      accessibilityLabel={saved ? `Saved. Change where ${item.name} is saved` : `Save ${item.name}`}>
      <Feather name="bookmark" size={20} color={saved ? color.primary : color.text} />
      {saved && <View style={styles.savedDot} />}
    </Pressable>}
  </View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  headerButtons: { flexDirection: 'row', gap: space.xs },
  iconButton: { width: minTap, height: minTap, alignItems: 'center', justifyContent: 'center', marginHorizontal: (ICON_BUTTON - minTap) / 2 },
  city: { flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start' },
  cityText: { ...type.subhead, color: color.textSecondary },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  // Search (4225:9127): 44 pt, 10 pt corners, 12 pt sides.
  search: { flex: 1, minHeight: minTap, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md,
    backgroundColor: color.bg, borderWidth: 1, borderColor: color.searchBorder, borderRadius: radius.sm,
    boxShadow: [{ offsetX: 0, offsetY: 4, blurRadius: 12, spreadDistance: -2, color: 'rgba(66,28,46,0.07)' },
      { offsetX: 0, offsetY: 1, blurRadius: 2, color: 'rgba(66,28,46,0.06)' }] },
  searchFocused: { borderColor: color.primary },
  input: { ...type.body, flex: 1, color: color.text, paddingVertical: space.sm },
  filterTile: { width: minTap, height: minTap, borderRadius: radius.sm, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  filterBadge: { position: 'absolute', top: -space.xs, right: -space.xs, minWidth: 18, height: 18, borderRadius: radius.pill,
    paddingHorizontal: space.xs, backgroundColor: color.primary, alignItems: 'center', justifyContent: 'center' },
  filterBadgeText: { ...type.tab, color: color.onPrimary },
  seasonal: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md,
    backgroundColor: color.bg, borderRadius: radius.lg, boxShadow: [...shadow.card] },
  seasonalText: { flex: 1, gap: space.xxs },
  seasonalImage: { width: SEASON_THUMB, height: SEASON_THUMB, borderRadius: radius.sm },
  overline: { ...type.overline, color: color.textTertiary },
  placeholder: { backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 6, borderRadius: radius.md },
  rowSelected: { backgroundColor: color.muted },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: space.lg },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.md },
  rowText: { flex: 1, gap: space.xs },
  rowOverline: { ...type.captionStrong, color: color.textSecondary, textTransform: 'uppercase' },
  meta: { ...type.caption, color: color.textSecondary },
  bookmark: { width: minTap, height: minTap, alignItems: 'flex-end', justifyContent: 'flex-start', marginRight: -space.xs },
  savedDot: { position: 'absolute', top: 6, right: 4, width: 6, height: 6, borderRadius: 3, backgroundColor: color.primary },
});
