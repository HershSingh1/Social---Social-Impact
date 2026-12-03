// Figma: Nav Bar in 2.3 Group lobby (4169:193) and Lobby → Remind Sam (4192:3149): 52 pt high, 8 pt side padding,
// 84 pt left and right slots, 40 pt icon buttons with 24 pt icons, a centered title with an optional subtitle.
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { color, opacity, space, type } from './theme';

const BAR_HEIGHT = 52;
const SLOT_WIDTH = 84;
const BUTTON = 40;

/** The 40 pt button for a 24 pt icon. `hitSlop` brings the tap area to 44 pt. */
export function NavIconButton({ icon, label, onPress }: { icon: ReactNode; label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={2}
    style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
    {icon}
  </Pressable>;
}

export function NavBar({ title, subtitle, left, right }: {
  title: string; subtitle?: string; left?: ReactNode; right?: ReactNode;
}) {
  return <View style={styles.bar}>
    <View style={[styles.slot, styles.slotStart]}>{left}</View>
    <View style={styles.title}>
      <Text accessibilityRole="header" style={[type.headline, styles.titleText]} numberOfLines={1}>{title}</Text>
      {subtitle ? <Text style={[type.caption, styles.subtitle]} numberOfLines={1}>{subtitle}</Text> : null}
    </View>
    <View style={[styles.slot, styles.slotEnd]}>{right}</View>
  </View>;
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: BAR_HEIGHT, paddingHorizontal: space.sm, gap: space.xs },
  slot: { width: SLOT_WIDTH, flexDirection: 'row', alignItems: 'center' },
  slotStart: { justifyContent: 'flex-start' },
  slotEnd: { justifyContent: 'flex-end' },
  title: { flex: 1, alignItems: 'center' },
  titleText: { color: color.text, textAlign: 'center' },
  subtitle: { color: color.textSecondary, textAlign: 'center' },
  button: { width: BUTTON, height: BUTTON, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: opacity.pressed },
});
