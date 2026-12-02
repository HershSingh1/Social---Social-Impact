// Figma 4197:4333 Post an event, date and time. The wheel is the system picker. Closing the sheet keeps the draft as it
// was; only Done writes the choice. The picker names the scheduling city (D23) and runs on its clock, not the phone's.
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Button, Label, Sheet } from '../../ui';
import { color, space, type } from '../../ui/theme';
import { formatDate, formatTime } from '../../lib/format';
import { fromChicagoLocal, PLAN_TIME_ZONE, toChicagoLocal, zoneLabel } from '../../lib/time';

/** The opening value: the draft's start, else 7 PM tomorrow in Austin. */
function opening(startLocal: string, now = new Date()) {
  const draft = startLocal ? fromChicagoLocal(startLocal) : null;
  if (draft) return draft;
  return fromChicagoLocal(`${toChicagoLocal(new Date(now.getTime() + 24 * 3_600_000)).slice(0, 10)}T19:00`) ?? now;
}

export function DateTimeSheet({ visible, startLocal, onDone, onClose }: {
  visible: boolean; startLocal: string; onDone: (startLocal: string) => void; onClose: () => void;
}) {
  const [picked, setPicked] = useState(() => opening(startLocal));
  const [seen, setSeen] = useState(visible);
  // Each time the sheet opens it starts from the draft again, so a dismissed choice is forgotten.
  if (visible !== seen) { setSeen(visible); if (visible) setPicked(opening(startLocal)); }
  const options = { timeZone: PLAN_TIME_ZONE };
  const openAndroid = (mode: 'date' | 'time') => DateTimePickerAndroid.open({ value: picked, mode, timeZoneName: PLAN_TIME_ZONE,
    minimumDate: mode === 'date' ? new Date() : undefined,
    onChange: (event, date) => { if (event.type === 'set' && date) setPicked(date); } });

  return <Sheet title="Date and time" visible={visible} onClose={onClose}>
    <Label style={styles.zone}>{zoneLabel(picked)}</Label>
    {Platform.OS === 'ios'
      ? <View style={styles.wheels}>
        <DateTimePicker value={picked} mode="date" display="spinner" minimumDate={new Date()} timeZoneName={PLAN_TIME_ZONE}
          accessibilityLabel="Date" onChange={(_, date) => { if (date) setPicked(date); }} />
        <DateTimePicker value={picked} mode="time" display="spinner" minuteInterval={5} timeZoneName={PLAN_TIME_ZONE}
          accessibilityLabel="Time" onChange={(_, date) => { if (date) setPicked(date); }} />
      </View>
      : <View style={styles.wheels}>
        <Button label={formatDate(picked, options)} accessibilityLabel={`Date, ${formatDate(picked, options)}. Change`} variant="secondary" onPress={() => openAndroid('date')} />
        <Button label={formatTime(picked, { ...options, style: 'full' })} accessibilityLabel={`Time, ${formatTime(picked, { ...options, style: 'full' })}. Change`} variant="secondary" onPress={() => openAndroid('time')} />
      </View>}
    <Button label="Done" onPress={() => { onDone(toChicagoLocal(picked)); }} />
  </Sheet>;
}

const styles = StyleSheet.create({
  zone: { ...type.caption, color: color.textSecondary },
  wheels: { gap: space.sm },
});
