// Figma: Profile → edit interests 4209:5305 (file 2kbelG2zUMSgjLrSy0YLUF). Save needs MIN_INTERESTS or more.
// The chips are the 17 categories set_interests accepts, not the sample chips drawn in the frame.
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Chip, Label, Sheet } from '../../ui';
import { color, space, type } from '../../ui/theme';
import { MIN_INTERESTS } from '../auth/onboarding';
import { interestsKey, type Answers } from '../quiz/quiz';
import { saveInterests } from './api';
import { INTEREST_OPTIONS, interestAnswers } from './interests';

type Props = { userId: string; old: Answers; chosen: string[]; onClose: () => void };

/** Mount it when it opens: it starts from what the person has now, and closing throws away unsaved taps. */
export function EditInterestsSheet({ userId, old, chosen, onClose }: Props) {
  const client = useQueryClient();
  const [selected, setSelected] = useState(chosen);
  const toggle = (id: string) => setSelected(now => now.includes(id) ? now.filter(other => other !== id) : [...now, id]);

  async function save() {
    await saveInterests(old, selected);
    client.setQueryData<Answers>(interestsKey(userId), interestAnswers(old, selected));
    onClose();
  }

  return <Sheet title="Interests" visible onClose={onClose}>
    <Label style={styles.secondary}>Pick at least three.</Label>
    <Label accessibilityLiveRegion="polite" style={styles.caption}>
      {selected.length < MIN_INTERESTS ? `${selected.length} selected. ${MIN_INTERESTS - selected.length} more to save.` : `${selected.length} selected.`}
    </Label>
    <View style={styles.chips}>
      {INTEREST_OPTIONS.map(option => <Chip key={option.id} variant="solid" label={option.label} selected={selected.includes(option.id)}
        onPress={() => toggle(option.id)} />)}
    </View>
    <Button label="Save" disabled={selected.length < MIN_INTERESTS} onPress={save}
      errorMessage="Couldn’t save your interests. Your picks are still here. Check your connection and try again." />
  </Sheet>;
}

const styles = StyleSheet.create({
  secondary: { ...type.callout, color: color.textSecondary },
  caption: { ...type.caption, color: color.textSecondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.sm },
});
