// Figma: 4223:5512 3.3 Mark Availability
// Edits stay in a local draft on top of your saved answers. Save sends the whole draft in one put_round_availability
// call (all or nothing); on any failure the draft stays on screen. A save keeps one mutation_id until the draft changes,
// so retrying after a lost reply never applies the same edits twice.
import { randomUUID } from 'expo-crypto';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatCount } from '@/lib/format';
import { Button, Card, Empty, ErrorState, Loading, RefreshNotice } from '@/ui';
import { color, radius, size, space, type } from '@/ui/theme';
import type { AvailabilityStatus, Id } from '../contract';
import { roundSubtitle, RoundCommandError, useOwnAnswers, useRoundMeta, useRoundSlots, useSaveAvailability } from './api';
import { useClock } from '../useClock';
import { AvailabilityGrid } from './AvailabilityGrid';
import { MineGroupSwitch, RoundFrame } from './RoundFrame';
import { Icon } from '@/ui/Icon';

export function saveErrorMessage(error: unknown): string {
  const code = error instanceof RoundCommandError ? error.command.code : 'unknown';
  switch (code) {
    case 'stale_answer': return 'Your availability changed on another device. Check the grid and save again.';
    case 'not_collecting':
    case 'collection_closed': return 'Availability is closed for this round. Your changes weren’t saved.';
    case 'slot_not_in_round': return 'This round’s times changed. Your changes weren’t saved.';
    case 'calendar_off_for_round': return 'This plan doesn’t use calendars. Mark your times by hand.';
    default: return 'Couldn’t save. Your changes are still here. Try again.';
  }
}

export function MarkAvailabilityScreen({ viewerId, roundId, onBack, onShowGroup, onSaved }: {
  viewerId: Id; roundId: Id; onBack: () => void; onShowGroup: () => void; onSaved?: () => void;
}) {
  const meta = useRoundMeta(viewerId, roundId);
  const slots = useRoundSlots(viewerId, roundId);
  const mine = useOwnAnswers(viewerId, roundId);
  const save = useSaveAvailability(viewerId, roundId);
  const [draft, setDraft] = useState<Record<Id, AvailabilityStatus>>({});
  const [mutationId, setMutationId] = useState(randomUUID);
  const [dragging, setDragging] = useState(false);
  const [saved, setSaved] = useState(false);

  const answers = useMemo(() => mine.data?.answers ?? {}, [mine.data]);
  const changes = useMemo(() => Object.entries(draft)
    .filter(([id, status]) => answers[id]?.status !== status || answers[id]?.source !== 'manual')
    .map(([slot_id, status]) => ({ slot_id, status, source: 'manual' as const })), [draft, answers]);
  // A round that skips calendars (decision PL5) never shows the calendar legend or the synced line.
  const syncedFromCalendar = meta.data?.use_calendars !== false && Object.values(answers).some(a => a.source === 'calendar');

  function paint(ids: Id[], status: AvailabilityStatus) {
    setDraft(current => ({ ...current, ...Object.fromEntries(ids.map(id => [id, status])) }));
    setMutationId(randomUUID());
    setSaved(false);
  }

  const now = useClock();
  const futureSlots = slots.data?.filter(slot => Date.parse(slot.start_at) > now);

  async function submit() {
    if (!mine.data) return;
    try {
      await save.mutateAsync({ changes: changes.filter(change => slots.data?.some(slot => slot.id === change.slot_id && Date.parse(slot.start_at) > Date.now())), expectedVersion: mine.data.answerVersion, mutationId });
    } catch (error) {
      // The draft is untouched. A stale version is refetched so the next tap sends the current one.
      if (error instanceof RoundCommandError && error.command.code === 'stale_answer') await mine.refetch();
      throw error;
    }
    setDraft({});
    setMutationId(randomUUID());
    setSaved(true);
    onSaved?.();
  }

  const subtitle = meta.data ? roundSubtitle(meta.data) : undefined;
  const ready = meta.data && slots.data && mine.data;
  const firstSave = mine.data?.answerVersion === 0;

  let body;
  if (!ready) {
    const failed = meta.error ?? slots.error ?? mine.error;
    body = failed
      ? <ErrorState title="Couldn’t load your times" message="Check your connection and try again."
        onRetry={async () => { await Promise.all([meta.refetch(), slots.refetch(), mine.refetch()]); }} />
      : <Loading label="Loading your times…" />;
  } else if (!futureSlots?.length) {
    body = <Empty title="No times to mark" description="This round has no hours to choose from." />;
  } else {
    body = <>
      {(meta.isRefetchError || slots.isRefetchError || mine.isRefetchError) &&
        <RefreshNotice onRetry={async () => { await Promise.all([meta.refetch(), slots.refetch(), mine.refetch()]); }} />}
      <View style={styles.legend} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <LegendSwatch style={styles.swatchFree} label="Free" />
        <LegendSwatch style={styles.swatchBusy} label={syncedFromCalendar ? 'Busy (calendar)' : 'Busy'} />
        <LegendSwatch style={styles.swatchUnset} label="Not set" />
      </View>
      <AvailabilityGrid mode="edit" cells={futureSlots} timeZone={meta.data.time_zone} onDragActive={setDragging}
        statusOf={id => draft[id] ?? answers[id]?.status ?? null} onPaint={paint} />
      <Card>
        <View style={styles.noteRow}>
          <Icon name="calendar" size={size.mapIcon + 2} color={color.text} accessible={false} />
          <View style={styles.noteText}>
            {meta.data.use_calendars !== false && <Text style={type.subhead}>
              {syncedFromCalendar ? 'Busy times synced from your calendar' : 'Calendar sync'}
            </Text>}
            <Text style={styles.secondary}>Tap or drag to mark when you’re free</Text>
          </View>
        </View>
      </Card>
      <Text accessibilityLiveRegion="polite" style={styles.secondary}>
        {changes.length ? `${formatCount(changes.length, 'unsaved change')}` : saved ? 'Availability saved' : ''}
      </Text>
    </>;
  }

  return <RoundFrame title="When are you free?" subtitle={subtitle} onBack={onBack} scrollEnabled={!dragging}
    footer={ready && futureSlots?.length ? <Button label="Save availability" loading={save.isPending} revised
      disabled={!changes.length && !firstSave} errorMessage={saveErrorMessage} onPress={submit} /> : undefined}>
    <MineGroupSwitch value="mine" onChange={onShowGroup} />
    {body}
  </RoundFrame>;
}

function LegendSwatch({ style, label }: { style: object; label: string }) {
  return <View style={styles.legendItem}>
    <View style={[styles.swatch, style]} />
    <Text style={styles.secondary}>{label}</Text>
  </View>;
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md + 2 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2 },
  swatch: { width: space.md, height: space.md, borderRadius: radius.xs / 2 },
  swatchFree: { backgroundColor: color.heat[2] },
  swatchBusy: { backgroundColor: color.muted },
  swatchUnset: { backgroundColor: color.bg, borderWidth: 1, borderStyle: 'dashed', borderColor: color.lineStrong },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  noteText: { flex: 1, gap: space.xxs },
  secondary: { ...type.caption, color: color.textSecondary },
});
