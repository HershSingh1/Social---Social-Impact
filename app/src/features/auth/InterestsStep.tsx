// Figma: 1.4 Interests & Budget 4223:5251 (file 2kbelG2zUMSgjLrSy0YLUF): no subtitle, chips in four categories with the
// selected style from 1.4, a Segmented spend control and a plain Continue.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Label, Overline, Segmented } from '../../ui';
import { color, space, type } from '../../ui/theme';
import { InterestChip } from '../profile/InterestChip';
import { INTEREST_GROUPS, MIN_INTERESTS, SPEND_OPTIONS, saveInterests } from './onboarding';
import { OnboardingFrame } from './OnboardingFrame';

export type Picks = { selected: string[]; spend: number | null };
type Props = { initial: Picks; onBack: () => void; onSkip: () => Promise<void>; onSaved: (saved: Picks) => Promise<void> };

const SPEND = SPEND_OPTIONS.map(option => ({ key: String(option.cap), label: option.label }));

export function InterestsStep({ initial, onBack, onSkip, onSaved }: Props) {
  const [picks, setPicks] = useState(initial);
  const count = picks.selected.length;
  const toggle = (id: string) => setPicks(current => ({
    ...current, selected: current.selected.includes(id) ? current.selected.filter(other => other !== id) : [...current.selected, id],
  }));

  async function submit() {
    await saveInterests(picks.selected, picks.spend);
    await onSaved(picks);
  }

  // The frame has no subtitle, so the minimum is spoken on the disabled button instead.
  const short = count < MIN_INTERESTS;
  return <OnboardingFrame step={2} title="What are you into?" onBack={onBack} onSkip={onSkip} gap={35}
    footer={<Button label="Continue" accessibilityLabel={short ? `Continue. Pick at least ${MIN_INTERESTS} interests first` : 'Continue'}
      disabled={short} onPress={submit} errorMessage="Couldn’t save your answers. Check your connection and try again." />}>
    {INTEREST_GROUPS.map(group => <View key={group.title} style={styles.group}>
      <Overline accessibilityRole="header">{group.title}</Overline>
      <View style={styles.chips}>
        {group.items.map(([id, label]) => <InterestChip key={id} label={label} selected={picks.selected.includes(id)} onPress={() => toggle(id)} />)}
      </View>
    </View>)}
    <View style={styles.group}>
      <Overline accessibilityRole="header">Typical spend per outing</Overline>
      <Segmented options={SPEND} value={picks.spend === null ? '' : String(picks.spend)}
        onChange={key => setPicks(current => ({ ...current, spend: Number(key) }))} />
      <Label style={styles.caption}>Private — only used to keep group suggestions affordable for you.</Label>
    </View>
  </OnboardingFrame>;
}

// Chips sit 10 pt apart across and 16 pt apart down; each pressable is 44 pt tall around the 34 pt chip.
const styles = StyleSheet.create({
  group: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 6 },
  caption: { ...type.caption, color: color.textSecondary },
});
