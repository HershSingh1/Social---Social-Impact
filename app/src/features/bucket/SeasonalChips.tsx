// Figma: 4223:6325 "Seasonal ideas" overline with a row of "+ name" chips (4223:6328). The names are activities in the
// seasonal collections that are in season today (the same ones Seasonal Discover lists). Tapping a chip adds it to this list
// through the normal add-idea RPC, with the Discover link attached. Quiet while loading or when nothing is in season.
import { router, type Href } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Chip, Label, Overline } from '../../ui';
import { color, space, type } from '../../ui/theme';
import { chicagoToday } from '../discovery/dates';
import { useExperiences } from '../discovery/useExperiences';
import { collectionState, seasonalIds, useCollections } from './collections';
import { addIdea, ideaErrorMessage, TITLE_MAX, type BucketIdea, type IdeaScope } from './ideas';

const MAX_CHIPS = 3;

export function SeasonalChips({ scope, items, onAdded }: { scope: IdeaScope; items: BucketIdea[]; onAdded: () => Promise<void> }) {
  const collections = useCollections();
  const catalog = useExperiences();
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // One key per activity, so a retry after a lost reply never makes a second idea.
  const keys = useRef(new Map<string, string>());

  if (!collections.data || !catalog.data) return null;
  const today = chicagoToday();
  const inSeason = new Set<string>();
  for (const c of collections.data) {
    if (collectionState(c, catalog.data, today) === 'valid') seasonalIds(c, catalog.data, today).forEach(id => inSeason.add(id));
  }
  const have = new Set(items.map(i => i.experienceId).filter(Boolean));
  const picks = catalog.data.filter(e => inSeason.has(e.id) && !have.has(e.id)).slice(0, MAX_CHIPS);
  if (picks.length === 0) return null;

  async function add(id: string, name: string) {
    if (busy) return;
    if (!keys.current.has(id)) keys.current.set(id, randomUUID());
    setBusy(id); setFailed(null);
    try {
      await addIdea({ clientKey: keys.current.get(id)!, scope, title: name.slice(0, TITLE_MAX), detail: { kind: 'none' }, experienceId: id });
      keys.current.delete(id);
      await onAdded();
    } catch (error) {
      setFailed(ideaErrorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  return <View style={styles.wrap}>
    <View style={styles.header}>
      <Overline accessibilityRole="header" style={styles.overline}>Seasonal ideas</Overline>
      <Button label="See all" accessibilityLabel="See all seasonal ideas" variant="text" size="compact" onPress={() => router.push('/seasonal' as Href)} />
    </View>
    <View style={styles.chips}>
      {picks.map(e => <Chip key={e.id} label={`+ ${e.name}`} disabled={busy !== null} onPress={() => { void add(e.id, e.name); }} />)}
    </View>
    {failed && <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.caption}>{failed}</Label>}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  overline: { color: color.textSecondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  caption: { ...type.caption, color: color.textSecondary },
});
