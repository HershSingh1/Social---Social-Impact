// Figma: 4199:4471 Bucket list add (fidelity unverified: built from the node ID and existing sheet patterns).
// One free-text idea with at most one optional detail. Errors sit under their field and never clear what was typed.
import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Chip, Empty, ErrorState, Label, Loading, Sheet, TextField } from '../../ui';
import { chicagoToday } from '../discovery/dates';
import { DayPicker } from '../discovery/FilterBar';
import { matchesSearch } from '../discovery/search';
import { useExperiences, type Experience } from '../discovery/useExperiences';
import { color, space, type } from '../../ui/theme';
import {
  addIdea, checkIdeaForm, editIdea, emptyIdeaForm, ideaErrorMessage, ideaFormFor, TITLE_MAX, type BucketIdea, type IdeaForm, type IdeaScope,
} from './ideas';

const DETAILS: { kind: IdeaForm['detail']; label: string }[] = [
  { kind: 'none', label: 'No detail' }, { kind: 'cost', label: 'Cost' },
  { kind: 'progress', label: 'Progress' }, { kind: 'end_date', label: 'End date' },
];

type Props = { visible: boolean; onClose: () => void; scope: IdeaScope; listName: string; existing?: BucketIdea; onAdded: (idea: BucketIdea) => void | Promise<void> };

export function AddIdeaSheet({ visible, onClose, scope, listName, existing, onAdded }: Props) {
  const [form, setForm] = useState<IdeaForm>(() => ideaFormFor(existing));
  const [chooseCatalog, setChooseCatalog] = useState(false);
  const [experienceId, setExperienceId] = useState<string>();
  const [datePicker, setDatePicker] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; detail?: string; form?: string }>({});
  // One key per distinct request: a retry of the same form resends the same key, an edited form gets a new one.
  const sent = useRef<{ fingerprint: string; key: string } | null>(null);
  const edit = (change: Partial<IdeaForm>) => { setErrors({}); setForm(f => ({ ...f, ...change })); };

  async function submit() {
    const checked = checkIdeaForm(form);
    if ('errors' in checked) { setErrors(checked.errors); return; }
    const fingerprint = JSON.stringify([scope, checked.title, checked.detail, experienceId]);
    if (sent.current?.fingerprint !== fingerprint) sent.current = { fingerprint, key: randomUUID() };
    try {
      const { key } = sent.current;
      const idea = existing ? await editIdea(existing, key, checked.title, checked.detail)
        : await addIdea({ clientKey: key, scope, title: checked.title, detail: checked.detail, experienceId });
      sent.current = null;
      setForm(emptyIdeaForm()); setExperienceId(undefined); setDatePicker(false); setErrors({});
      await onAdded(idea);
      onClose();
    } catch (error) {
      setErrors({ form: ideaErrorMessage(error) });
    }
  }

  return <Sheet title={existing ? 'Edit idea' : 'Add to bucket list'} visible={visible} onClose={onClose}>
    <Label style={styles.caption}>{listName}</Label>
    <TextField label="What do you want to do?" value={form.title} maxLength={TITLE_MAX + 20} onChangeText={title => edit({ title })}
      placeholder="Kayak Lady Bird Lake" error={errors.title} />
    {!existing && <Button label={chooseCatalog ? 'Hide catalog' : 'Find in Discover'} variant="text" size="small" onPress={() => setChooseCatalog(open => !open)} />}
    {chooseCatalog && <CatalogIdeas onChoose={item => {
      setExperienceId(item.id); edit({ title: item.name.slice(0, TITLE_MAX) }); setChooseCatalog(false);
    }} />}
    {experienceId && <Button label="Remove Discover link" variant="text" size="small" onPress={() => setExperienceId(undefined)} />}
    <Label style={type.bodyStrong}>Add one detail (optional)</Label>
    <View style={styles.chips} accessibilityRole="radiogroup">
      {DETAILS.map(d => <Chip key={d.kind} label={d.label} selected={form.detail === d.kind} onPress={() => edit({ detail: d.kind })} />)}
    </View>
    {form.detail === 'cost' && <TextField label="Cost in dollars" value={form.cost} keyboardType="decimal-pad" placeholder="25"
      onChangeText={cost => edit({ cost })} error={errors.detail} />}
    {form.detail === 'progress' && <View style={styles.pair}>
      <View style={styles.half}><TextField label="Done so far" value={form.done} keyboardType="number-pad" placeholder="0" onChangeText={done => edit({ done })} /></View>
      <View style={styles.half}><TextField label="In all" value={form.total} keyboardType="number-pad" placeholder="4" onChangeText={total => edit({ total })} /></View>
    </View>}
    {form.detail === 'progress' && errors.detail && <Label accessibilityRole="alert" accessibilityLiveRegion="polite">{errors.detail}</Label>}
    {form.detail === 'end_date' && <><TextField label="Last day (YYYY-MM-DD)" value={form.endsOn} keyboardType="numbers-and-punctuation"
      placeholder="2026-12-24" autoCapitalize="none" onChangeText={endsOn => edit({ endsOn })} error={errors.detail} />
      <Button label={datePicker ? 'Hide calendar' : 'Choose end date'} variant="text" size="small" onPress={() => setDatePicker(open => !open)} />
      {datePicker && <DayPicker day={form.endsOn || chicagoToday()} label="End date" onChange={endsOn => edit({ endsOn })} />}
    </>}
    {errors.form && <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={type.bodyStrong}>{errors.form}</Label>}
    <Button label={existing ? 'Save changes' : 'Add idea'} accessibilityLabel={existing ? 'Save changes' : `Add idea to ${listName}`} onPress={submit} />
  </Sheet>;
}

function CatalogIdeas({ onChoose }: { onChoose: (item: Experience) => void }) {
  const catalog = useExperiences();
  const [search, setSearch] = useState('');
  const matches = (catalog.data ?? []).filter(item => matchesSearch(item, search.trim())).slice(0, 6);
  return <>
    <TextField label="Search Discover" value={search} onChangeText={setSearch} />
    {catalog.isPending && <Loading label="Loading Discover…" />}
    {catalog.isError && <ErrorState message="Couldn’t load Discover." onRetry={async () => { await catalog.refetch(); }} />}
    {catalog.data && matches.length === 0 && <Empty title="No matching activities" description="Try a different name or place." />}
    {matches.map(item => <Button key={item.id} label={item.name} variant="secondary" size="small" onPress={() => onChoose(item)} />)}
  </>;
}

const styles = StyleSheet.create({
  caption: { ...type.caption, color: color.textSecondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pair: { flexDirection: 'row', gap: space.md },
  half: { flex: 1 },
});
