// Figma: selected chip on 1.4 Interests (4223:5251) and 6.3 Profile (4223:6224): #ffdfa6 fill, 1.5 pt #eda545 border and a
// warm shadow; unselected is white with a 1 pt border. Without `onPress` it is a plain label (the Profile tab).
// Screen readers get the state from `checked`; the frames carry no check mark.
import { Pressable, StyleSheet, View } from 'react-native';
import { Label } from '../../ui';
import { color, inset, minTap, radius, size, space, type } from '../../ui/theme';

export function InterestChip({ label, selected = true, onPress }: { label: string; selected?: boolean; onPress?: () => void }) {
  const chip = <View style={[styles.chip, selected ? styles.selected : styles.idle]}>
    <Label style={[type.subhead, { color: selected ? color.primary : color.text }]}>{label}</Label>
  </View>;
  if (!onPress) return chip;
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: selected }}
    onPress={onPress} style={styles.hit}>
    {chip}
  </Pressable>;
}

const styles = StyleSheet.create({
  hit: { minHeight: minTap, minWidth: minTap, justifyContent: 'center' },
  chip: { minHeight: size.chip, paddingHorizontal: inset.chip, paddingVertical: space.xs, borderRadius: radius.pill,
    alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: color.quickChip, borderWidth: 1.5, borderColor: color.quickChipBorder,
    boxShadow: [{ offsetX: 0, offsetY: 3, blurRadius: 8, spreadDistance: -1, color: 'rgba(201,130,42,0.22)' }] },
  idle: { backgroundColor: color.bg, borderWidth: 1, borderColor: color.lineStrong,
    boxShadow: [{ offsetX: 0, offsetY: 1, blurRadius: 3, color: 'rgba(67,29,45,0.06)' }] },
});
