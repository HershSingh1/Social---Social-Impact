// Figma: Overlay/Sheet · Action menu (4192:2032), used for Group photo (4192:2269) and the group menu (4170:167,
// 4170:352): a title, rows with a 36 pt icon tile, and Cancel under them.
// Choosing a row closes the menu and runs the row's action once the menu is gone, so a confirmation sheet or a system
// picker that the action opens isn't dropped by iOS (F13, F14).
import { useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Label, Sheet } from '../../ui';
import { Icon, type IconName } from '@/ui/Icon';
import { color, opacity, space, type } from '../../ui/theme';

export type MenuAction = { key: string; icon: IconName; label: string; onPress: () => void };

export function ActionMenu({ title, visible, onClose, actions }: {
  title: string; visible: boolean; onClose: () => void; actions: MenuAction[];
}) {
  const chosen = useRef<(() => void) | null>(null);
  const runChosen = () => { const run = chosen.current; chosen.current = null; run?.(); };
  return <Sheet title={title} visible={visible} onClose={onClose} onClosed={runChosen} closePlacement="bottom">
    <View>
      {actions.map(action => <Pressable key={action.key} accessibilityRole="button" accessibilityLabel={action.label}
        onPress={() => { chosen.current = action.onPress; onClose(); }} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <View style={styles.tile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Icon name={action.icon} size={18} color={color.orangeInk} />
        </View>
        <Label style={type.bodyStrong}>{action.label}</Label>
      </Pressable>)}
    </View>
  </Sheet>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48, paddingVertical: 6 },
  pressed: { opacity: opacity.pressed },
  tile: { width: 36, height: 36, borderRadius: 9, borderWidth: 1, borderColor: color.tileBorder, backgroundColor: color.tileFill,
    alignItems: 'center', justifyContent: 'center' },
});
