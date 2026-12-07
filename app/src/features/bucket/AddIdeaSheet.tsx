// Figma: 4199:4471 Bucket list add: the idea, then an optional detail chosen from three rows (Cost, How many, Ends on).
// One free-text idea with at most one optional detail. Errors sit under their field and never clear what was typed.
import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, FieldError, Label, Overline, Sheet, TextField } from '../../ui';
import { Icon, type IconName } from '@/ui/Icon';
import { chicagoToday } from '../discovery/dates';
import { DayPicker } from '../discovery/FilterBar';
import { color, minTap, radius, size, space, type } from '../../ui/theme';
import {
  addIdea, checkIdeaForm, editIdea, ideaErrorMessage, ideaFormFor, emptyIdeaForm, TITLE_MAX, type BucketIdea, type IdeaForm, type IdeaScope,
} from './ideas';

const DETAILS: { kind: Exclude<IdeaForm['detail'], 'none'>; icon: IconName; label: string; hint: string }[] = [
  { kind: 'cost', icon: 'dollar-sign', label: 'Cost', hint: 'Free, $, $$ or $$$' },
  { kind: 'progress', icon: 'list-checks', label: 'How many', hint: 'For lists, like 9 food trucks' },
  { kind: 'end_date', icon: 'calendar', label: 'Ends on', hint: 'For things with a season' },
];

type Props = { visible: boolean; onClose: () => void; scope: IdeaScope; listName: string; existing?: BucketIdea; onAdded: (idea: BucketIdea) => void | Promise<void> };

export function AddIdeaSheet({ visible, onClose, scope, listName, existing, onAdded }: Props) {
  const [form, setForm] = useState<IdeaForm>(() => ideaFormFor(existing));
  const [errors, setErrors] = useState<{ title?: string; detail?: string; form?: string }>({});
  // One key per distinct request: a retry of the same form resends the same key, an edited form gets a new one.
  const sent = useRef<{ fingerprint: string; key: string } | null>(null);
  const edit = (change: Partial<IdeaForm>) => { setErrors({}); setForm(f => ({ ...f, ...change })); };

  async function submit() {
    const checked = checkIdeaForm(form);
    if ('errors' in checked) { setErrors(checked.errors); return; }
    const fingerprint = JSON.stringify([scope, checked.title, checked.detail]);
    if (sent.current?.fingerprint !== fingerprint) sent.current = { fingerprint, key: randomUUID() };
    try {
      const { key } = sent.current;
      const idea = existing ? await editIdea(existing, key, checked.title, checked.detail)
        : await addIdea({ clientKey: key, scope, title: checked.title, detail: checked.detail });
      sent.current = null;
      setForm(emptyIdeaForm()); setErrors({});
      await onAdded(idea);
      onClose();
    } catch (error) {
      setErrors({ form: ideaErrorMessage(error) });
    }
  }

  return <Sheet title={existing ? 'Edit idea' : 'Add to bucket list'} visible={visible} onClose={onClose}>
    <TextField label="What do you want to do?" value={form.title} maxLength={TITLE_MAX + 20} onChangeText={title => edit({ title })}
      placeholder="Kayak Lady Bird Lake" error={errors.title} />
    <Overline>Add a detail (optional)</Overline>
    <Card style={styles.rows}>
      {DETAILS.map((d, index) => <View key={d.kind}>
        {index > 0 && <View style={styles.divider} />}
        <Pressable accessibilityRole="radio" accessibilityLabel={d.label} accessibilityHint={d.hint}
          accessibilityState={{ checked: form.detail === d.kind }} style={styles.row}
          onPress={() => edit(form.detail === d.kind ? { detail: 'none' }
            : { detail: d.kind, ...(d.kind === 'end_date' && !form.endsOn ? { endsOn: chicagoToday() } : {}) })}>
          <View style={styles.tile} importantForAccessibility="no-hide-descendants"><Icon name={d.icon} size={18} color={color.text} /></View>
          <View style={styles.rowText}>
            <Label style={type.subhead}>{d.label}</Label>
            <Label style={styles.caption}>{d.hint}</Label>
          </View>
          <Icon name={form.detail === d.kind ? 'chevron-down' : 'chevron-right'} size={18} color={color.text} accessibilityElementsHidden />
        </Pressable>
      </View>)}
    </Card>
    {form.detail === 'cost' && <TextField label="Cost in dollars" value={form.cost} keyboardType="decimal-pad" placeholder="25"
      onChangeText={cost => edit({ cost })} error={errors.detail} />}
    {form.detail === 'progress' && <View style={styles.pair}>
      <View style={styles.half}><TextField label="Done so far" value={form.done} keyboardType="number-pad" placeholder="0" onChangeText={done => edit({ done })} /></View>
      <View style={styles.half}><TextField label="In all" value={form.total} keyboardType="number-pad" placeholder="4" onChangeText={total => edit({ total })} /></View>
    </View>}
    {form.detail === 'progress' && errors.detail && <FieldError>{errors.detail}</FieldError>}
    {form.detail === 'end_date' && <>
      <DayPicker day={form.endsOn || chicagoToday()} label="Ends on" onChange={endsOn => edit({ endsOn })} />
      {errors.detail && <FieldError>{errors.detail}</FieldError>}
    </>}
    {errors.form && <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={type.bodyStrong}>{errors.form}</Label>}
    <Button label={existing ? 'Save changes' : 'Add'} accessibilityLabel={existing ? 'Save changes' : `Add idea to ${listName}`} onPress={submit} />
  </Sheet>;
}

const styles = StyleSheet.create({
  caption: { ...type.caption, color: color.textSecondary },
  rows: { paddingVertical: space.xs, gap: 0 },
  row: { minHeight: minTap, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  rowText: { flex: 1, gap: space.xxs },
  tile: { width: size.iconTile, height: size.iconTile, borderRadius: radius.sm, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  divider: { height: 1, backgroundColor: color.line },
  pair: { flexDirection: 'row', gap: space.md },
  half: { flex: 1 },
});
