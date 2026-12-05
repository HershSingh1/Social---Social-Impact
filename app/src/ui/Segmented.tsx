// Figma: segmented control on 2.4 Group Hub (4223:5309), 6.1 Activity (4223:6160) and 3.3 Mark availability
// (4223:5512): track #f2dde0, 10 pt corners, 3 pt padding, 2 pt gap; items 8 pt corners, 7 pt vertical padding.
// The selected item is white with a soft shadow. Items are 32 pt tall; `hitSlop` brings the tap area to 44 pt.
// The white pill is drawn once behind the items and slides to the selected one, as the iOS segmented control does.
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { useReducedMotion } from './motion';
import { color, opacity, radius, space, type } from './theme';

const PADDING = 3;
const GAP = space.xxs;

export function Segmented<K extends string>({ options, value, onChange }: {
  options: readonly { key: K; label: string }[]; value: K; onChange: (key: K) => void;
}) {
  const index = options.findIndex(option => option.key === value);
  const [trackWidth, setTrackWidth] = useState(0);
  const [position] = useState(() => new Animated.Value(Math.max(index, 0)));
  // The first placement, and a first pick on a control with nothing selected, jump; later changes slide.
  const placed = useRef(false);
  // Reduce Motion and unit tests move the pill straight to the selected item.
  const instant = useReducedMotion() || process.env.NODE_ENV === 'test';
  useEffect(() => {
    if (index < 0 || trackWidth === 0) return;
    if (instant || !placed.current) { position.setValue(index); placed.current = true; return; }
    const animation = Animated.timing(position, { toValue: index, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [index, trackWidth, instant, position]);
  const itemWidth = trackWidth > 0 ? (trackWidth - PADDING * 2 - GAP * (options.length - 1)) / options.length : 0;
  const translateX = position.interpolate({ inputRange: [0, 1], outputRange: [0, itemWidth + GAP] });
  return <View accessibilityRole="tablist" style={styles.track}
    onLayout={(event: LayoutChangeEvent) => setTrackWidth(event.nativeEvent.layout.width)}>
    {index >= 0 && itemWidth > 0 && <Animated.View pointerEvents="none"
      style={[styles.pill, { width: itemWidth, transform: [{ translateX }] }]} />}
    {options.map(option => {
      const selected = option.key === value;
      return <Pressable key={option.key} accessibilityRole="tab" accessibilityLabel={option.label}
        accessibilityState={{ selected }} hitSlop={{ top: 6, bottom: 6 }}
        onPress={() => { if (!selected) onChange(option.key); }}
        style={({ pressed }) => [styles.item, pressed && !selected && styles.pressed]}>
        <Text style={selected ? styles.labelSelected : styles.label} numberOfLines={1}>{option.label}</Text>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', gap: GAP, padding: PADDING, borderRadius: radius.sm, backgroundColor: color.segmentTrack },
  pill: { position: 'absolute', top: PADDING, bottom: PADDING, left: PADDING, borderRadius: radius.sm - 2, backgroundColor: color.bg,
    boxShadow: [{ offsetX: 0, offsetY: 1, blurRadius: 3, color: 'rgba(0,0,0,0.08)' }] },
  item: { flex: 1, paddingVertical: 7, paddingHorizontal: space.sm, borderRadius: radius.sm - 2, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: opacity.pressed },
  label: { ...type.subhead, color: color.textSecondary },
  labelSelected: { ...type.captionStrong, color: color.text },
});
