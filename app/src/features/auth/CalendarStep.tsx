// Figma: 1.5 Calendar · revised 4208:4707 (file 2kbelG2zUMSgjLrSy0YLUF; older 28:3178 in MkYNxuYFuktTR0yGExJnK7). Two
// calendar tiles side by side, a Permissions card with three toggles, and one Continue that leads to the optional join.
import { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Button, Card, Label, Overline, Tag, Toggle } from '../../ui';
import { color, radius, shadow, space, type } from '../../ui/theme';
import { hasDeviceAccess, requestDeviceAccess, type DeviceAccess } from './deviceAccess';
import { requestCalendarAccess } from './onboarding';
import { OnboardingFrame } from './OnboardingFrame';
import { Icon, type IconName } from '@/ui/Icon';

type Props = { onBack: () => void; onFinish: () => Promise<void> };
type Source = 'google' | 'apple';

function IconTile({ name, warm = false }: { name: IconName; warm?: boolean }) {
  return <View style={[styles.tile, warm && styles.tileWarm]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Icon name={name} size={20} color={color.text} />
  </View>;
}

function CalendarTile({ title, detail, connected, onConnect }: {
  title: string; detail: string; connected: boolean; onConnect: () => Promise<void>;
}) {
  return <View style={[styles.calendar, connected && styles.calendarConnected]}>
    <IconTile name="calendar" />
    <Label style={type.headline}>{title}</Label>
    <Label style={styles.secondary}>{detail}</Label>
    {connected ? <Tag label="Connected" variant="dark" />
      : <Button label="Connect" accessibilityLabel={`Connect ${title}`} variant="secondary" size="small" onPress={onConnect}
        errorMessage="Calendar access wasn’t allowed. You can still continue." />}
  </View>;
}

// Turning a row on asks iOS right then. If iOS says no (or asked before and was refused), the row stays off and
// says where to change it. Turning it off can't take back what iOS granted, so it only records the choice here.
function PermissionRow({ kind, icon, title, detail }: { kind: DeviceAccess; icon: IconName; title: string; detail: string }) {
  const [on, setOn] = useState(false);
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    let live = true;
    void hasDeviceAccess(kind).then(granted => { if (live && granted) setOn(true); });
    return () => { live = false; };
  }, [kind]);

  async function change(next: boolean) {
    if (!next) { setOn(false); return; }
    // Stays off until iOS actually grants it; a refusal leaves it off.
    const granted = await requestDeviceAccess(kind);
    setOn(granted);
    setRefused(!granted);
  }

  return <View style={styles.row}>
    <IconTile name={icon} warm />
    <View style={styles.text}>
      <Label style={type.bodyStrong}>{title}</Label>
      <Label style={styles.secondary}>{detail}</Label>
      {refused && <Label accessibilityRole="link" accessibilityLiveRegion="polite" style={styles.refused}
        onPress={() => { void Linking.openSettings(); }}>Not allowed. Turn it on in Settings.</Label>}
    </View>
    <Toggle value={on} onValueChange={next => { void change(next); }} accessibilityLabel={title} />
  </View>;
}

// Nothing here asks the system for anything until Connect is tapped (rule 6), and Continue works either way (F8).
// Both calendars read the phone's calendars, so a tap on either asks iOS. What a connected calendar is used for
// comes with P1-02. Turning on a Permissions toggle asks iOS for that one; the features that use them still ask
// again where they're used if it was refused.
export function CalendarStep({ onBack, onFinish }: Props) {
  const [connected, setConnected] = useState<Record<Source, boolean>>({ google: false, apple: false });

  const connect = (source: Source) => async () => {
    if (!(await requestCalendarAccess())) throw new Error('calendar_denied');
    setConnected(current => ({ ...current, [source]: true }));
  };

  return <OnboardingFrame step={3} title="Connect your calendar" onBack={onBack}
    footer={<Button label="Continue" onPress={onFinish} errorMessage="Couldn’t continue. Check your connection and try again." />}>
    <View style={styles.tiles}>
      <CalendarTile title="Google Calendar" detail="Identifies your available & busy time slots"
        connected={connected.google} onConnect={connect('google')} />
      <CalendarTile title="Apple Calendar" detail="Reads calendars on this device"
        connected={connected.apple} onConnect={connect('apple')} />
    </View>
    <Card>
      <Overline>Permissions</Overline>
      <PermissionRow kind="location" icon="map-pin" title="Location" detail="Show events and places near you" />
      <PermissionRow kind="notifications" icon="bell" title="Notifications" detail="Invites, RSVP reminders, plan confirmations" />
      <PermissionRow kind="contacts" icon="users" title="Contacts" detail="Find friends already on Figo" />
    </Card>
  </OnboardingFrame>;
}

// Tiles are 171 wide with 16 pt padding and a 1.5 pt border that is dark when connected (4208:4707); they wrap to two
// rows at large text sizes instead of squeezing.
const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  calendar: { flexGrow: 1, flexBasis: 150, alignItems: 'flex-start', gap: 10, padding: space.lg, borderRadius: radius.lg,
    borderWidth: 1.5, borderColor: 'transparent', backgroundColor: color.bg, boxShadow: [...shadow.card] },
  calendarConnected: { borderColor: color.primary },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  text: { flex: 1, gap: space.xxs },
  secondary: { ...type.caption, color: color.textSecondary },
  refused: { ...type.caption, color: color.orangeInk, textDecorationLine: 'underline' },
  tile: { width: 40, height: 40, borderRadius: radius.sm, borderWidth: 1, borderColor: color.orange, backgroundColor: color.orangeSoft,
    alignItems: 'center', justifyContent: 'center' },
  // The Permissions rows use the softer tile of the Home rows (tileFill, tileBorder).
  tileWarm: { borderColor: color.tileBorder, backgroundColor: color.tileFill },
});
