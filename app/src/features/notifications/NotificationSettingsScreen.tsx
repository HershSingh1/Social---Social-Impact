// Frame: `TEC-150 · Settings: Notifications and Nudge (P1-04) · draft`, boards A and C (design artifact Y5tCN8ATC9EHfKB71G2MwH).
// One switch per kind. Denied in iPhone Settings: the switches are read-only and say how to turn it on. Nothing breaks.
// Quiet hours (Figma 4199:4775, file 2kbelG2zUMSgjLrSy0YLUF) opens a sheet from a row below the switches.
// Layout follows 6.5 Calendar & notifications (4169:491): Nav Bar with back (4169:493), the "Notify me about" card
// (4169:529) and the Quiet hours row (4169:556). The app keeps its own seven kinds, their keys and example lines.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { AppState, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, ErrorState, Label, Loading, NavBar, NavIconButton, Toggle } from '../../ui';
import { Icon } from '../../ui/Icon';
import { color, inset, radius, screenGradient, shadow, space, type } from '../../ui/theme';
import { askAccess, getAccess } from './device';
import { KINDS, type Kind } from './kinds';
import { fetchPrefs, prefsKey, setPref } from './prefs';
import { fetchQuietHours, quietHoursKey, windowLabel } from './quietHours';
import { QuietHoursSheet } from './QuietHoursSheet';
import { registerPhone } from './register';

const accessKey = ['notification-access'] as const;

export function NotificationSettingsScreen() {
  const queryClient = useQueryClient();
  const access = useQuery({ queryKey: accessKey, queryFn: getAccess, staleTime: 0 });
  const prefs = useQuery({ queryKey: prefsKey, queryFn: fetchPrefs });
  const [busy, setBusy] = useState<Kind | null>(null);
  const [failed, setFailed] = useState<Kind | null>(null);
  const quiet = useQuery({ queryKey: quietHoursKey, queryFn: fetchQuietHours });
  const [quietOpen, setQuietOpen] = useState(false);
  const [quietOpened, setQuietOpened] = useState(0);

  // Coming back from iPhone Settings: the permission may have changed.
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void queryClient.invalidateQueries({ queryKey: accessKey }); });
    return () => sub.remove();
  }, [queryClient]);

  async function toggle(kind: Kind, enabled: boolean) {
    if (busy) return;
    setBusy(kind); setFailed(null);
    try {
      await setPref(kind, enabled);
      await queryClient.invalidateQueries({ queryKey: prefsKey });
    } catch { setFailed(kind); }
    finally { setBusy(null); }
  }

  async function allow() {
    const result = await askAccess();
    await queryClient.invalidateQueries({ queryKey: accessKey });
    if (result === 'granted') await registerPhone();
  }

  const denied = access.data === 'denied';
  return <SafeAreaView style={styles.screen}>
    <NavBar title="Notifications"
      left={<NavIconButton label="Back" onPress={() => router.back()} icon={<Icon name="chevron-left" size={24} color={color.text} />} />} />
    <ScrollView contentContainerStyle={styles.content}>
    {denied && <>
      <Label accessibilityRole="alert" style={styles.warn}>Notifications are off for Sidequest. Turn them on in iPhone Settings to get these. Everything still shows in Activity.</Label>
      <Button label="Open iPhone Settings" onPress={async () => { await Linking.openSettings(); }} />
    </>}
    {access.data === 'undetermined' && <Card>
      <Label style={type.bodyStrong}>Notifications are off until you allow them.</Label>
      <Label style={styles.muted}>Your choices below are saved either way. Everything still shows in Activity.</Label>
      <Button label="Turn on notifications" errorMessage="Couldn’t ask for notifications. Try again." onPress={allow} />
    </Card>}
    {prefs.isPending ? <Loading label="Loading your notification choices…" />
      : !prefs.data ? <ErrorState message="Couldn’t load your notification choices." onRetry={async () => { await prefs.refetch(); }} />
      : <View style={styles.card}>
        <Label style={styles.section}>Notify me about</Label>
        <View style={denied && styles.dim}>
          {KINDS.map(({ kind, label, example }) => {
            const on = prefs.data[kind];
            return <View key={kind}>
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Label style={styles.title}>{label}</Label>
                  {!denied && <Label style={styles.sub}>{example}</Label>}
                </View>
                <Toggle accessibilityLabel={label} value={on} disabled={denied || busy !== null}
                  onValueChange={next => { void toggle(kind, next); }} />
              </View>
              {failed === kind && <>
                <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={type.bodyStrong}>Couldn’t save. Try again.</Label>
                <Button label="Try again" size="small" variant="secondary" onPress={() => toggle(kind, !on)} />
              </>}
            </View>;
          })}
        </View>
      </View>}
    {quiet.isPending ? <Loading label="Loading your quiet hours…" />
      : quiet.isError && quiet.data === undefined ? <ErrorState message="Couldn’t load your quiet hours." onRetry={async () => { await quiet.refetch(); }} />
      : <Pressable accessibilityRole="button" accessibilityLabel={`Quiet hours, ${windowLabel(quiet.data ?? null)}`}
        onPress={() => { setQuietOpened(n => n + 1); setQuietOpen(true); }} style={styles.quietRow}>
        <View style={styles.flex}>
          <Label style={styles.title}>Quiet hours</Label>
          <Label style={styles.sub}>No push in this window. Everything still shows in Activity.</Label>
        </View>
        <Label style={[styles.title, styles.muted]}>{windowLabel(quiet.data ?? null)}</Label>
        <Icon name="chevron-right" size={18} color={color.textSecondary} />
      </Pressable>}
    <QuietHoursSheet key={quietOpened} visible={quietOpen} saved={quiet.data ?? null} onClose={() => setQuietOpen(false)}
      onSaved={async () => { await queryClient.invalidateQueries({ queryKey: quietHoursKey }); }} />
    <Label style={styles.muted}>{denied ? 'Your choices are saved. They apply as soon as notifications are allowed.'
      : 'Turning one off stops only that kind. Everything still appears in Activity.'}</Label>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg, experimental_backgroundImage: screenGradient },
  // Content 4169:500: 20 pt sides, 12 pt between blocks.
  content: { paddingHorizontal: inset.screen, paddingTop: space.sm, paddingBottom: space.xl, gap: space.md },
  muted: { color: color.textSecondary },
  warn: { ...type.bodyStrong, color: color.orangeInk, backgroundColor: color.orangeSoft, padding: space.md, borderRadius: 8 },
  // Card 4169:529: 16 pt padding (6 below, the last row's own 8 makes up the rest), 16 pt corner.
  card: { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: 6, backgroundColor: color.bg, borderRadius: radius.lg,
    boxShadow: [...shadow.card] },
  section: { ...type.overline, color: color.textTertiary },
  // Row 4169:531: 12 pt gap, 8 pt above and below; text column 18 / 16 pt lines with 2 pt between.
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  title: { ...type.subhead, color: color.text },
  sub: { ...type.caption, color: color.textSecondary },
  flex: { flex: 1, gap: space.xxs },
  // Row 4169:556: its own card, 14 pt corner, 12 / 16 pt padding.
  quietRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg,
    backgroundColor: color.bg, borderRadius: 14, boxShadow: [...shadow.card] },
  dim: { opacity: 0.5 },
});
