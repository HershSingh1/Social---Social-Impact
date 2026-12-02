// Figma: Profile → levels 4199:4317 (file 2kbelG2zUMSgjLrSy0YLUF). The counts come from levels.ts.
import Feather from '@expo/vector-icons/Feather';
import { StyleSheet, View } from 'react-native';
import { Label, Sheet } from '../../ui';
import { color, radius, size, space, type } from '../../ui/theme';
import { LEVELS, plansText } from './levels';

export function LevelsSheet({ visible, level, onClose }: { visible: boolean; level: number; onClose: () => void }) {
  return <Sheet title="Levels" visible={visible} onClose={onClose}>
    <Label style={styles.secondary}>Finishing a plan using Figo increases your level</Label>
    <View style={styles.list}>
      {LEVELS.map(row => {
        const reached = row.level <= level;
        const here = row.level === level;
        const detail = `Level ${row.level} · ${plansText(row.minPlans)}${here ? ' · you’re here' : ''}`;
        // The check mark is drawn, so the words say the same thing for screen readers.
        return <View key={row.level} accessible accessibilityLabel={`${row.name}. ${detail}. ${reached ? 'Reached' : 'Not reached yet'}`} style={styles.row}>
          <View style={styles.tile} importantForAccessibility="no-hide-descendants"><Feather name="award" size={18} color={color.text} /></View>
          <View style={styles.text}>
            <Label style={type.subhead}>{row.name}</Label>
            <Label style={styles.caption}>{detail}</Label>
          </View>
          {reached && <Feather name="check" size={18} color={color.text} accessibilityElementsHidden />}
        </View>;
      })}
    </View>
  </Sheet>;
}

const styles = StyleSheet.create({
  secondary: { ...type.callout, color: color.textSecondary },
  list: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.xs },
  tile: { width: size.iconTile, height: size.iconTile, borderRadius: radius.sm, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: space.xxs },
  caption: { ...type.caption, color: color.textSecondary },
});
