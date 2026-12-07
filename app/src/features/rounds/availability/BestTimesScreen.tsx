// Figma: 4207:4786 3.4 Best times hourly · 4228:6695 best time selected · 4228:6862 alternate time selected
// The group grid (10 AM to 10 PM, scrolling) with two summary rows under it: Best always first, the current selection
// always second, even when they name the same hours. A tap on Best or on the grid previews that range through
// get_round_overlap without committing; only Use selected time commits, through select_round_window.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatProgress } from '@/lib/format';
import { Button, Card, Empty, ErrorState, Loading, Overline, RefreshNotice, Tag, Toast } from '@/ui';
import { color, minTap, radius, space, type } from '@/ui/theme';
import type { Id, Interval, OverlapView, OverlapWindow } from '../contract';
import { RoundCommandError, useOverlap, useRoundMeta, useSelectWindow } from './api';
import { useClock } from '../useClock';
import { AvailabilityGrid } from './AvailabilityGrid';
import { freeOf, windowLabel, type GridCell } from './grid';
import { MineGroupSwitch, RoundFrame } from './RoundFrame';

type Preview = Interval & { from: 'best' | 'grid' };
const same = (a: Interval | null | undefined, b: Interval | null | undefined) =>
  !!a && !!b && a.start_at === b.start_at && a.end_at === b.end_at;

export function BestTimesScreen({ viewerId, roundId, onBack, onShowMine, onCommitted, notice }: {
  viewerId: Id; roundId: Id; onBack: () => void; onShowMine: () => void; onCommitted: (windowId: Id) => void; notice?: string | null;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [dragging, setDragging] = useState(false);
  const [changedNotice, setChangedNotice] = useState<string | null>(null);
  const meta = useRoundMeta(viewerId, roundId);
  const overlap = useOverlap(viewerId, roundId, preview && { start_at: preview.start_at, end_at: preview.end_at });
  const commit = useSelectWindow(viewerId, roundId);
  const view = overlap.data;
  const zone = meta.data?.time_zone;
  const now = useClock();
  const future = (time: Interval) => Date.parse(time.start_at) > now;
  const canCommit = (!meta.data?.organizer_id || meta.data.organizer_id === viewerId)
    && (meta.data?.stage === 'collecting' || meta.data?.stage === 'shortlisting');
  const previewValid = preview && future(preview)
    && Date.parse(preview.end_at) - Date.parse(preview.start_at) === (meta.data?.duration_min ?? 240) * 60_000;

  function choose(window: Interval, from: Preview['from']) {
    setChangedNotice(null);
    setPreview({ start_at: window.start_at, end_at: window.end_at, from });
  }

  async function useSelected() {
    if (!preview || Date.parse(preview.start_at) <= Date.now() || !previewValid || !canCommit || !meta.data) return;
    try {
      const result = await commit.mutateAsync({ window: preview, expectedVersion: meta.data.version });
      onCommitted(result.window_id);
    } catch (error) {
      if (!(error instanceof RoundCommandError) || error.command.code !== 'stale_round') throw error;
      // Someone changed their answers: show the new count and let the person confirm again.
      const [, fresh] = await Promise.all([meta.refetch(), overlap.refetch()]);
      const selected = fresh.data?.selected;
      setChangedNotice(selected
        ? `Answers changed while you were choosing. This time now has ${freeOf(selected.free, selected.eligible)}.`
        : 'Answers changed while you were choosing. Check the times and try again.');
    }
  }

  let body;
  if (!view || !zone) {
    const failed = meta.error ?? overlap.error;
    body = failed
      ? <ErrorState title="Couldn’t load best times" message="Check your connection and try again."
        onRetry={async () => { await Promise.all([meta.refetch(), overlap.refetch()]); }} />
      : <Loading label="Loading best times…" />;
  } else if (view.responded === 0) {
    body = <Empty icon="clock" title="No one has marked their times yet"
      description="Best times show up here once people mark when they’re free." action={{ label: 'Mark my times', onPress: onShowMine }} />;
  } else {
    const cells: GridCell[] = view.cells.filter(future).map(c => ({ id: c.start_at, start_at: c.start_at, end_at: c.end_at }));
    const counts = Object.fromEntries(view.cells.map(c => [c.start_at, c]));
    // While a new preview is counting, the previous answer is still on screen; its selection is for another range.
    const counted = overlap.isPlaceholderData ? null : view.selected;
    const shownSelection = preview ?? view.selected;
    body = <>
      {overlap.isRefetchError && <RefreshNotice onRetry={async () => { await overlap.refetch(); }} />}
      <AvailabilityGrid mode="select" cells={cells} timeZone={zone} counts={counts} eligible={view.eligible}
        selected={shownSelection} durationMin={meta.data?.duration_min ?? 240} onSelect={w => choose(w, 'grid')}
        onDragActive={setDragging} />
      <Card style={styles.summary}>
        <Overline style={styles.overline}>Top overlapping times</Overline>
        <BestRow best={view.best && future(view.best) ? view.best : null} zone={zone} checked={!!preview && preview.from === 'best'}
          onPress={() => { if (view.best) choose(view.best, 'best'); }} />
        <SelectedRow selection={shownSelection} counted={counted} zone={zone} committed={!preview && !!view.selected}
          fromGrid={preview?.from === 'grid'} checked={!!preview && preview.from === 'grid'} />
      </Card>
      {changedNotice && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.notice}>{changedNotice}</Text>}
    </>;
  }

  return <RoundFrame title="Best times" onBack={onBack} scrollEnabled={!dragging} gap={space.lg}
    subtitle={view ? formatProgress(view.responded, view.eligible, 'responded') : undefined}
    footer={canCommit && view && view.responded > 0 ? <Button label="Use selected time" revised disabled={!previewValid}
      loading={commit.isPending} errorMessage="Couldn’t use this time. Try again." onPress={useSelected} /> : undefined}>
    <Toast message={notice ?? null} />
    <MineGroupSwitch value="group" onChange={onShowMine} />
    {body}
  </RoundFrame>;
}

function BestRow({ best, zone, checked, onPress }: {
  best: OverlapView['best']; zone: string; checked: boolean; onPress: () => void;
}) {
  if (!best) return <SummaryRow checked={false} title="No shared time yet"
    detail="No one is free for a whole window. Pick another time or change yours." />;
  const title = windowLabel(best.start_at, best.end_at, zone);
  const detail = freeOf(best.free, best.eligible);
  return <Pressable accessibilityRole="radio" accessibilityState={{ checked }} onPress={onPress}
    accessibilityLabel={`Best time: ${title}, ${detail}`} style={styles.rowHit}>
    <SummaryRow checked={checked} title={title} detail={detail} best />
  </Pressable>;
}

function SelectedRow({ selection, counted, zone, committed, fromGrid, checked }: {
  selection: Interval | null; counted: OverlapWindow | null; zone: string; committed: boolean; fromGrid: boolean; checked: boolean;
}) {
  if (!selection) return <View accessible accessibilityLabel="No time selected. Tap Best or a range on the grid.">
    <SummaryRow checked={false} title="No time selected" detail="Tap Best or a range on the grid" />
  </View>;
  const title = windowLabel(selection.start_at, selection.end_at, zone);
  const count = same(counted, selection) && counted ? freeOf(counted.free, counted.eligible) : 'Counting…';
  const detail = `${committed ? 'Chosen' : fromGrid ? 'Selected on calendar' : 'Selected'} · ${count}`;
  return <View accessible accessibilityRole="radio" accessibilityState={{ checked }}
    accessibilityLabel={`Your selection: ${title}, ${detail}`}>
    <SummaryRow checked={checked} title={title} detail={detail} />
  </View>;
}

function SummaryRow({ checked, title, detail, best = false }: { checked: boolean; title: string; detail: string; best?: boolean }) {
  return <View style={styles.row}>
    <View style={[styles.radio, checked && styles.radioOn]} />
    <View style={styles.rowText}>
      <Text style={styles.rowTitle}>{title}</Text>
      <Text style={styles.rowDetail}>{detail}</Text>
    </View>
    {best && <View style={styles.bestTag}><Tag label="Best" variant="dark" /></View>}
  </View>;
}

const RADIO = 22;
const styles = StyleSheet.create({
  // Top times card (4207:4786): p16 16 12 16, gap 4.
  summary: { gap: space.xs, paddingTop: space.lg, paddingBottom: space.md },
  // The dark Best tag carries a soft shadow: 0 2 6 -1 rgba(67,29,45,.25).
  bestTag: { borderRadius: radius.xs, boxShadow: [{ offsetX: 0, offsetY: 2, blurRadius: 6, spreadDistance: -1, color: 'rgba(67,29,45,0.25)' }] },
  overline: { color: color.textSecondary },
  rowHit: { minHeight: minTap },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  radio: { width: RADIO, height: RADIO, borderRadius: RADIO / 2, borderWidth: 1.5, borderColor: color.lineStrong, backgroundColor: color.bg },
  radioOn: { borderWidth: 7, borderColor: color.primary },
  rowText: { flex: 1, gap: space.xxs },
  rowTitle: { ...type.bodyStrong, color: color.text },
  rowDetail: { ...type.caption, color: color.textSecondary },
  notice: { ...type.callout, color: color.orangeInk, backgroundColor: color.orangeSoft, padding: space.md, borderRadius: radius.md },
});
