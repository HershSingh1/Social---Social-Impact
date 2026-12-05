// Figma: Overlay/Sheet · Action menu (4192:2032), used for Group photo (4192:2269) and the group menu (4170:167,
// 4170:352): a title, rows with a 36 pt icon tile, and Cancel under them.
import { Pressable, StyleSheet, View } from 'react-native';
import { Label, Sheet } from '../../ui';
import { Icon, type IconName } from '@/ui/Icon';
import { color, opacity, space, type } from '../../ui/theme';

export type MenuAction = { key: string; icon: IconName; label: string; onPress: () => void };

export function ActionMenu({ title, visible, onClose, actions }: {
  title: string; visible: boolean; onClose: () => void; actions: MenuAction[];
}) {
  return <Sheet title={title} visible={visible} onClose={onClose} closePlacement="bottom">
    <View>
      {actions.map(action => <Pressable key={action.key} accessibilityRole="button" accessibilityLabel={action.label}
        onPress={action.onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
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
