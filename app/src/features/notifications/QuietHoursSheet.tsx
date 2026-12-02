// Figma: Settings → quiet hours 4199:4775 (file 2kbelG2zUMSgjLrSy0YLUF). A switch, From and To rows that open the
// native time wheels, and Done, which saves. Saving failures stay under the button and keep the chosen times.
import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { Button, Label, Sheet } from '../../ui';
import { color, minTap, space, type } from '../../ui/theme';
import { DEFAULT_QUIET_HOURS, deviceZone, fromWheel, hourLabel, saveQuietHours, toWheel, type QuietHours } from './quietHours';

type Edge = 'start' | 'end';

export function QuietHoursSheet({ visible, saved, onClose, onSaved }: {
  visible: boolean; saved: QuietHours | null; onClose: () => void; onSaved: () => void | Promise<void>;
}) {
  const initial = saved ?? { ...DEFAULT_QUIET_HOURS };
  const [enabled, setEnabled] = useState(initial.enabled);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [editing, setEditing] = useState<Edge | null>(null);
  const empty = start === end;

  const times: Record<Edge, [string, (v: string) => void, string]> = {
    start: [start, setStart, 'From'], end: [end, setEnd, 'To'],
  };

  async function done() {
    await saveQuietHours({ enabled, start, end });
    await onSaved();
    onClose();
  }

  return <Sheet title="Quiet hours" visible={visible} onClose={onClose}>
    <Label style={styles.secondary}>No notifications in this window. Voting deadlines still arrive after it ends.</Label>
    <View style={styles.row}>
      <Label style={type.bodyStrong}>Quiet hours</Label>
      <Switch accessibilityLabel="Quiet hours" value={enabled} onValueChange={setEnabled} trackColor={{ true: color.primary }} />
    </View>
    {(['start', 'end'] as Edge[]).map(edge => {
      const [value, set, label] = times[edge];
      return <View key={edge}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${label} ${hourLabel(value)}`}
          accessibilityState={{ expanded: editing === edge }} onPress={() => setEditing(editing === edge ? null : edge)}
          style={[styles.row, styles.line]}>
          <Label style={type.body}>{label}</Label>
          <Label style={styles.secondary}>{hourLabel(value)}</Label>
        </Pressable>
        {editing === edge && <DateTimePicker value={toWheel(value)} mode="time" display="spinner" minuteInterval={5}
          accessibilityLabel={`${label} time`} onChange={(_, d) => { if (d) set(fromWheel(d)); }} />}
      </View>;
    })}
    <Label style={[type.caption, styles.secondary]}>Uses your phone’s time zone, {deviceZone()}.</Label>
    {empty && <Label accessibilityRole="alert" accessibilityLiveRegion="polite">From and To can’t be the same time.</Label>}
    <Button label="Done" disabled={empty} errorMessage="Couldn’t save your quiet hours. Try again." onPress={done} />
  </Sheet>;
}

const styles = StyleSheet.create({
  secondary: { color: color.textSecondary },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, minHeight: minTap },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
});
