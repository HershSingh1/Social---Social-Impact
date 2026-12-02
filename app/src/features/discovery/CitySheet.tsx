// Figma: 4196:2990 Discover → location (file 2kbelG2zUMSgjLrSy0YLUF). "Search a city…" is left out: the catalog only
// covers Austin, so there is no other city to find yet.
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Label, Sheet } from '../../ui';
import { color, minTap, size, space, type } from '../../ui/theme';
import { CITIES, type City } from './catalog';

export type CityChoice = { kind: 'here' } | { kind: 'city'; city: City };

type Props = {
  visible: boolean; onClose: () => void;
  current: CityChoice; onDone: (choice: CityChoice) => void;
  /** Set when location was denied, so the person knows why "current location" isn't working. */
  locationNote?: string;
};

function Radio({ label, checked, onPress }: { label: string; checked: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked }} onPress={onPress} style={styles.row}>
    <Label style={[type.callout, styles.rowLabel]}>{label}</Label>
    <View style={[styles.ring, checked && styles.ringOn]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {checked && <View style={styles.dot} />}
    </View>
  </Pressable>;
}

export function CitySheet({ visible, onClose, current, onDone, locationNote }: Props) {
  // The choice in progress; null shows the current one, so reopening the sheet starts from what is applied.
  const [picked, setDraft] = useState<CityChoice | null>(null);
  const draft = picked ?? current;
  const isCity = (city: City) => draft.kind === 'city' && draft.city.id === city.id;

  return <Sheet title="Location" visible={visible} onClose={() => { setDraft(null); onClose(); }}>
    <View accessibilityRole="radiogroup" accessibilityLabel="Location">
      <Radio label="Use my current location" checked={draft.kind === 'here'} onPress={() => setDraft({ kind: 'here' })} />
      {CITIES.map(city => <Radio key={city.id} label={city.label} checked={isCity(city)} onPress={() => setDraft({ kind: 'city', city })} />)}
    </View>
    {locationNote && <Label accessibilityRole="alert" style={styles.note}>{locationNote}</Label>}
    <Button label="Done" onPress={() => { setDraft(null); onDone(draft); }} />
  </Sheet>;
}

const styles = StyleSheet.create({
  row: { minHeight: minTap, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, paddingVertical: space.xs },
  rowLabel: { flex: 1, color: color.text },
  ring: { width: size.mapIcon + space.xs, height: size.mapIcon + space.xs, borderRadius: size.mapIcon, borderWidth: 1.5, borderColor: color.lineStrong, alignItems: 'center', justifyContent: 'center' },
  ringOn: { borderColor: color.primary, backgroundColor: color.primary },
  dot: { width: space.sm, height: space.sm, borderRadius: space.xs, backgroundColor: color.onPrimary },
  note: { ...type.callout, color: color.textSecondary },
});
