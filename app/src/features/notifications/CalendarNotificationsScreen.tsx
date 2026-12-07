// Figma 6.5 Calendar & notifications (4169:491) and quiet hours (4199:4775), file 2kbelG2zUMSgjLrSy0YLUF. One screen
// replaces the old Notifications and Calendar pages (F16). Left out for now: Google Calendar, Sync now and "Add confirmed
// plans to", which need a Google connection, and "Everyone's free" alerts, which aren't built. Location sharing is per
// group, so its row opens the group sheet rather than a single switch.
// Notifications denied in iPhone Settings: the switches are read-only and say how to turn them on. Nothing breaks.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Linking, Pressable, StyleSheet, View } from 'react-native';
import { Button, ErrorState, Label, Loading, NavBar, NavIconButton, Toggle } from '../../ui';
import { Icon } from '../../ui/Icon';
import { color, radius, shadow, space, type } from '../../ui/theme';
import { NavScreen } from '../auth/NavScreen';
import { CalendarCard } from '../calendar/CalendarCard';
import { GroupLocationSheet } from '../discovery/GroupLocationSheet';
import { useMyLocationShares } from '../discovery/groupLocation';
import { askAccess, getAccess } from './device';
import { ROWS } from './kinds';
import { fetchPrefs, prefsKey, setPref } from './prefs';
import { fetchQuietHours, quietHoursKey, windowLabel } from './quietHours';
import { QuietHoursSheet } from './QuietHoursSheet';
import { registerPhone } from './register';

export const notificationAccessKey = ['notification-access'] as const;

export function CalendarNotificationsScreen({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const access = useQuery({ queryKey: notificationAccessKey, queryFn: getAccess, staleTime: 0 });
  const prefs = useQuery({ queryKey: prefsKey, queryFn: fetchPrefs });
  const quiet = useQuery({ queryKey: quietHoursKey, queryFn: fetchQuietHours });
  const locations = useMyLocationShares(userId);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ label: string; next: boolean } | null>(null);
  const [quietOpen, setQuietOpen] = useState(false);
  const [quietOpened, setQuietOpened] = useState(0);
  const [locationOpen, setLocationOpen] = useState(false);

  // Coming back from iPhone Settings: the permission may have changed.
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void queryClient.invalidateQueries({ queryKey: notificationAccessKey }); });
    return () => sub.remove();
  }, [queryClient]);

  async function toggle(label: string, next: boolean) {
    const row = ROWS.find(r => r.label === label);
    if (busy || !row) return;
    setBusy(label); setFailed(null);
    try {
      for (const kind of row.kinds) await setPref(kind, next);
      await queryClient.invalidateQueries({ queryKey: prefsKey });
    } catch { setFailed({ label, next }); }
    finally { setBusy(null); }
  }

  async function allow() {
    const result = await askAccess();
    await queryClient.invalidateQueries({ queryKey: notificationAccessKey });
    if (result === 'granted') await registerPhone();
  }

  const denied = access.data === 'denied';
  const sharingWith = locations.data?.length ?? 0;
  const nav = <NavBar title="Calendar & notifications"
    left={<NavIconButton label="Back" onPress={() => router.back()} icon={<Icon name="chevron-left" size={24} color={color.text} />} />} />;
  return <NavScreen nav={nav} gap={space.md}>
    <View style={styles.card}>
      <Label style={styles.section}>Connected calendars</Label>
      <CalendarCard userId={userId} />
    </View>

    {denied && <View style={styles.card}>
      <Label accessibilityRole="alert" style={type.bodyStrong}>Notifications are off for Figo. Turn them on in iPhone Settings to get these. Everything still shows in Activity.</Label>
      <Button label="Open iPhone Settings" variant="secondary" onPress={async () => { await Linking.openSettings(); }} />
    </View>}
    {access.data === 'undetermined' && <View style={styles.card}>
      <Label style={type.bodyStrong}>Notifications are off until you allow them.</Label>
      <Button label="Turn on notifications" errorMessage="Couldn’t ask for notifications. Try again." onPress={allow} />
    </View>}

    {prefs.isPending ? <Loading label="Loading your notification choices…" />
      : !prefs.data ? <ErrorState message="Couldn’t load your notification choices." onRetry={async () => { await prefs.refetch(); }} />
      : <View style={styles.card}>
        <Label style={styles.section}>Notify me about</Label>
        <View style={denied && styles.dim}>
          {ROWS.map(({ label, kinds }) => {
            const on = kinds.every(k => prefs.data[k]);
            return <View key={label}>
              <View style={styles.row}>
                <Label style={[styles.title, styles.flex]}>{label}</Label>
                <Toggle accessibilityLabel={label} value={on} disabled={denied || busy !== null}
                  onValueChange={next => { void toggle(label, next); }} />
              </View>
              {failed?.label === label && <>
                <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={type.bodyStrong}>Couldn’t save. Try again.</Label>
                <Button label="Try again" size="small" variant="secondary" onPress={() => toggle(label, failed.next)} />
              </>}
            </View>;
          })}
        </View>
      </View>}

    <View style={styles.card}>
      <Label style={styles.section}>Location</Label>
      <Pressable accessibilityRole="button" accessibilityLabel={`Share my location, ${sharingWith ? `on for ${sharingWith}` : 'off'}`}
        onPress={() => setLocationOpen(true)} style={styles.row}>
        <View style={styles.flex}>
          <Label style={styles.title}>Share my location</Label>
          <Label style={styles.sub}>Approximate location on your groups’ map</Label>
        </View>
        <Label style={[styles.title, styles.muted]}>{sharingWith ? `${sharingWith} ${sharingWith === 1 ? 'group' : 'groups'}` : 'Off'}</Label>
        <Icon name="chevron-right" size={18} color={color.textSecondary} />
      </Pressable>
    </View>

    {quiet.isPending ? <Loading label="Loading your quiet hours…" />
      : quiet.isError && quiet.data === undefined ? <ErrorState message="Couldn’t load your quiet hours." onRetry={async () => { await quiet.refetch(); }} />
      : <Pressable accessibilityRole="button" accessibilityLabel={`Quiet hours, ${windowLabel(quiet.data ?? null)}`}
        onPress={() => { setQuietOpened(n => n + 1); setQuietOpen(true); }} style={styles.quietRow}>
        <Label style={[styles.title, styles.flex]}>Quiet hours</Label>
        <Label style={[styles.title, styles.muted]}>{windowLabel(quiet.data ?? null)}</Label>
        <Icon name="chevron-right" size={18} color={color.textSecondary} />
      </Pressable>}

    <QuietHoursSheet key={quietOpened} visible={quietOpen} saved={quiet.data ?? null} onClose={() => setQuietOpen(false)}
      onSaved={async () => { await queryClient.invalidateQueries({ queryKey: quietHoursKey }); }} />
    <GroupLocationSheet visible={locationOpen} onClose={() => setLocationOpen(false)} userId={userId} />
  </NavScreen>;
}

const styles = StyleSheet.create({
  muted: { color: color.textSecondary },
  // Cards 4169:529: 16 pt padding and corner.
  card: { padding: space.lg, gap: space.xs, backgroundColor: color.bg, borderRadius: radius.lg, boxShadow: [...shadow.card] },
  section: { ...type.overline, color: color.textTertiary },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, minHeight: 44 },
  title: { ...type.subhead, color: color.text },
  sub: { ...type.caption, color: color.textSecondary },
  flex: { flex: 1, gap: space.xxs },
  // Row 4169:556: its own card, 14 pt corner, 12 / 16 pt padding.
  quietRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg,
    backgroundColor: color.bg, borderRadius: 14, boxShadow: [...shadow.card], minHeight: 44 },
  dim: { opacity: 0.5 },
});
