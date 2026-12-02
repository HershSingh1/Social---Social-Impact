// Figma: 4223:5512 3.3 Mark Availability (edit mode) · 4207:4786 3.4 Best times hourly (select mode)
// · 4228:6695 best time selected · 4228:6862 alternate time selected
// One grid for both modes (handoff: screen ownership). Every cell is its own 44 pt button that says its state in words,
// so tapping is the accessible alternative to dragging. Long-press a cell, then drag, to edit or select several.
import Feather from '@expo/vector-icons/Feather';
import { useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent, type HostInstance, type LayoutChangeEvent } from 'react-native';
import { color, minTap, radius, size, space, type } from '@/ui/theme';
import type { AvailabilityStatus, Id, Instant, Interval, OverlapCell } from '../contract';
import { cellName, cellsIn, freeOf, heatStep, hitTest, layoutGrid, nextStatus, statusWord, windowFrom,
  type GridCell, type HitLayout } from './grid';

type Common = {
  cells: readonly GridCell[];
  timeZone: string;
  /** Called with true while a drag is painting, so a parent ScrollView can stop scrolling. */
  onDragActive?: (active: boolean) => void;
};
export type EditGridProps = Common & {
  mode: 'edit';
  statusOf: (slotId: Id) => AvailabilityStatus | null;
  onPaint: (slotIds: Id[], status: AvailabilityStatus) => void;
};
export type SelectGridProps = Common & {
  mode: 'select';
  counts: Record<Instant, OverlapCell>;
  eligible: number;
  selected: Interval | null;
  durationMin: number;
  onSelect: (window: Interval) => void;
};
export type AvailabilityGridProps = EditGridProps | SelectGridProps;

const LABEL_WIDTH = 48;
const CELL_HEIGHT = 40;
const GAP = space.xs;
const HEAT_FILL = [color.bg, color.heat[0], color.heat[1], color.heat[2], color.heat[3]] as const;

type Drag = { captured: boolean; column: number; anchorRow: number; status: AvailabilityStatus; painted: Set<Id>; originX: number; originY: number };

export function AvailabilityGrid(props: AvailabilityGridProps) {
  const { cells, timeZone, onDragActive } = props;
  const layout = useMemo(() => layoutGrid(cells, timeZone), [cells, timeZone]);
  const container = useRef<HostInstance>(null);
  const geometry = useRef<HitLayout>({ width: 0, labelWidth: LABEL_WIDTH, gap: GAP, rows: [], columns: 0 });
  const drag = useRef<Drag | null>(null);
  const selectedIds = useMemo(() => new Set(props.mode === 'select' && props.selected
    ? cellsIn(cells, props.selected.start_at, props.selected.end_at).map(c => c.id) : []),
  [props, cells]);

  function tap(cell: GridCell) {
    if (props.mode === 'edit') props.onPaint([cell.id], nextStatus(props.statusOf(cell.id)));
    else props.onSelect(windowFrom(cells, cell, props.durationMin, timeZone));
  }

  function startDrag(cell: GridCell, row: number, column: number) {
    const status = props.mode === 'edit' ? nextStatus(props.statusOf(cell.id)) : 'free';
    drag.current = { captured: false, column, anchorRow: row, status, painted: new Set(), originX: 0, originY: 0 };
    container.current?.measureInWindow((x, y) => { if (drag.current) { drag.current.originX = x; drag.current.originY = y; } });
    onDragActive?.(true);
    paintTo(row, column);
  }

  function paintTo(row: number, column: number) {
    const d = drag.current;
    if (!d) return;
    if (props.mode === 'edit') {
      const cell = layout.rows[row]?.cells[column];
      if (cell && !d.painted.has(cell.id)) { d.painted.add(cell.id); props.onPaint([cell.id], d.status); }
      return;
    }
    const [from, to] = row < d.anchorRow ? [row, d.anchorRow] : [d.anchorRow, row];
    const run = layout.rows.slice(from, to + 1).map(r => r.cells[d.column]).filter((c): c is GridCell => !!c);
    if (run.length) props.onSelect({ start_at: run[0].start_at, end_at: run[run.length - 1].end_at });
  }

  function move(e: GestureResponderEvent) {
    const d = drag.current;
    if (!d) return;
    const hit = hitTest({ ...geometry.current, columns: layout.days.length }, e.nativeEvent.pageX - d.originX, e.nativeEvent.pageY - d.originY);
    // A drag edits one day at a time in select mode; in edit mode it follows the finger across days.
    if (hit) paintTo(hit.row, props.mode === 'select' ? d.column : hit.column);
  }

  function endDrag() {
    if (!drag.current) return;
    drag.current = null;
    onDragActive?.(false);
  }

  return <View ref={container} style={styles.grid} testID="availability-grid"
    onLayout={(e: LayoutChangeEvent) => { geometry.current.width = e.nativeEvent.layout.width; }}
    onMoveShouldSetResponderCapture={() => {
      if (!drag.current) return false;
      drag.current.captured = true;
      return true;
    }}
    onResponderMove={move} onResponderRelease={endDrag} onResponderTerminate={endDrag}>
    <View style={styles.row} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.label} />
      {layout.days.map(d => <Text key={d.date} style={styles.dayLabel}>{d.label}</Text>)}
    </View>
    {layout.rows.map((row, r) => <View key={row.key} style={styles.row}
      onLayout={e => { geometry.current.rows[r] = { y: e.nativeEvent.layout.y, height: e.nativeEvent.layout.height }; }}>
      <Text style={[styles.label, styles.hourLabel]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {row.label}
      </Text>
      {row.cells.map((cell, c) => cell
        ? <GridCellButton key={cell.id} cell={cell} grid={props} timeZone={timeZone} selected={selectedIds.has(cell.id)}
          onPress={() => tap(cell)} onLongPress={() => startDrag(cell, r, c)}
          onPressOut={() => { if (drag.current && !drag.current.captured) endDrag(); }} />
        : <View key={`gap-${c}`} style={styles.cellSlot} />)}
    </View>)}
  </View>;
}

function GridCellButton({ cell, grid, timeZone, selected, onPress, onLongPress, onPressOut }: {
  cell: GridCell; grid: AvailabilityGridProps; timeZone: string; selected: boolean;
  onPress: () => void; onLongPress: () => void; onPressOut: () => void;
}) {
  const name = cellName(cell, timeZone);
  if (grid.mode === 'edit') {
    const status = grid.statusOf(cell.id);
    return <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${statusWord(status)}`}
      accessibilityHint={`Marks ${nextStatus(status)}`} onPress={onPress} onLongPress={onLongPress} onPressOut={onPressOut}
      delayLongPress={250}
      style={styles.cellSlot}>
      <View style={[styles.cell, status === 'free' ? styles.free : status === 'busy' ? styles.busy : styles.unset]}>
        {status === 'free' && <Feather name="check" size={size.mapIcon - 2} color={color.onPrimary} />}
        {status === 'busy' && <Text style={styles.busyText}>Busy</Text>}
      </View>
    </Pressable>;
  }
  const count = grid.counts[cell.start_at];
  const free = count?.free ?? 0;
  const step = heatStep(free, grid.eligible);
  const dark = step >= 3;
  return <Pressable accessibilityRole="button" onPress={onPress} onLongPress={onLongPress} onPressOut={onPressOut} delayLongPress={250}
    accessibilityLabel={`${name}, ${freeOf(free, grid.eligible)}${selected ? ', selected' : ''}`}
    accessibilityState={{ selected }} style={styles.cellSlot}>
    <View style={[styles.cell, { backgroundColor: HEAT_FILL[step] }, step === 0 && styles.outlined, selected && styles.selected]}>
      <Text style={[styles.count, { color: dark ? color.onPrimary : color.textSecondary }]}>{`${free}/${grid.eligible}`}</Text>
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  grid: { gap: GAP },
  row: { flexDirection: 'row', alignItems: 'center', gap: GAP },
  label: { width: LABEL_WIDTH },
  dayLabel: { ...type.captionStrong, color: color.textSecondary, flex: 1, textAlign: 'center' },
  // Figma sets hour labels in text/tertiary; secondary keeps the small text readable (theme note on tertiary).
  hourLabel: { ...type.caption, color: color.textSecondary },
  // The visible cell is 40 pt; the pressable is 44 pt tall so the tap target meets the rule.
  cellSlot: { flex: 1, minHeight: minTap, justifyContent: 'center' },
  cell: { height: CELL_HEIGHT, borderRadius: radius.xs, alignItems: 'center', justifyContent: 'center' },
  free: { backgroundColor: color.heat[2] },
  busy: { backgroundColor: color.muted },
  unset: { backgroundColor: color.bg, borderWidth: 1, borderStyle: 'dashed', borderColor: color.lineStrong },
  busyText: { ...type.caption, color: color.textSecondary },
  outlined: { borderWidth: 1, borderColor: color.line },
  selected: { borderWidth: 2, borderColor: color.text },
  count: { ...type.captionStrong },
});
