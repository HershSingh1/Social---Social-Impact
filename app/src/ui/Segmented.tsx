// Figma: segmented control on 2.4 Group Hub (4223:5309), 6.1 Activity (4223:6160) and 3.3 Mark availability
// (4223:5512): track #f2dde0, 10 pt corners, 3 pt padding, 2 pt gap; items 8 pt corners, 7 pt vertical padding.
// The selected item is white with a soft shadow. Items are 32 pt tall; `hitSlop` brings the tap area to 44 pt.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { color, opacity, radius, space, type } from './theme';

export function Segmented<K extends string>({ options, value, onChange }: {
  options: readonly { key: K; label: string }[]; value: K; onChange: (key: K) => void;
}) {
  return <View accessibilityRole="tablist" style={styles.track}>
    {options.map(option => {
      const selected = option.key === value;
      return <Pressable key={option.key} accessibilityRole="tab" accessibilityLabel={option.label}
        accessibilityState={{ selected }} hitSlop={{ top: 6, bottom: 6 }}
        onPress={() => { if (!selected) onChange(option.key); }}
        style={({ pressed }) => [styles.item, selected && styles.itemSelected, pressed && !selected && styles.pressed]}>
        <Text style={selected ? styles.labelSelected : styles.label} numberOfLines={1}>{option.label}</Text>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', gap: space.xxs, padding: 3, borderRadius: radius.sm, backgroundColor: color.segmentTrack },
  item: { flex: 1, paddingVertical: 7, paddingHorizontal: space.sm, borderRadius: radius.sm - 2, alignItems: 'center', justifyContent: 'center' },
  itemSelected: { backgroundColor: color.bg, boxShadow: [{ offsetX: 0, offsetY: 1, blurRadius: 3, color: 'rgba(0,0,0,0.08)' }] },
  pressed: { opacity: opacity.pressed },
  label: { ...type.subhead, color: color.textSecondary },
  labelSelected: { ...type.captionStrong, color: color.text },
});
