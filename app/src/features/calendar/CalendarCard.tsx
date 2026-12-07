// The Connected calendars card on Calendar & notifications (4169:491). Only Apple Calendar for now: Google Calendar
// connections are out of this release. Tapping the row asks for access the first time; once connected it opens a
// sheet to choose which calendars count and which groups see Free or Busy. Permission is asked only on that tap.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Pressable, StyleSheet, View } from 'react-native';
import { Button, Empty, ErrorState, Label, Loading, Sheet, Tag, Toggle } from '../../ui';
import { Icon } from '../../ui/Icon';
import { color, minTap, radius, size, space, type } from '../../ui/theme';
import { useMyGroups } from '../groups/useMyGroups';
import { askAccess, getAccess, listCalendars, loadCounted, saveCounted } from './device';
import { fetchShares, setShare, sharesKey } from './sharing';

export const calendarAccessKey = ['calendar-access'] as const;
const calendarsKey = ['calendar-list'] as const;
const countedKey = (userId: string) => ['calendar-counted', userId] as const;

export function CalendarCard({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const access = useQuery({ queryKey: calendarAccessKey, queryFn: getAccess, staleTime: 0 });
  const calendars = useQuery({ queryKey: calendarsKey, queryFn: listCalendars, enabled: access.data === 'granted', staleTime: 0 });
  const shares = useQuery({ queryKey: sharesKey, queryFn: fetchShares });
  const [open, setOpen] = useState(false);
  const [askFailed, setAskFailed] = useState(false);

  // Coming back from iPhone Settings: the permission may have changed.
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void queryClient.invalidateQueries({ queryKey: calendarAccessKey }); });
    return () => sub.remove();
  }, [queryClient]);

  // Revoked in iPhone Settings: the calendar answers are cleared, once per visit.
  const cleared = useRef(false);
  const denied = access.data === 'denied';
  const shared = shares.data;
  useEffect(() => {
    if (!denied || !shared || shared.size === 0 || cleared.current) return;
    cleared.current = true;
    void Promise.all([...shared].map(id => setShare(id, false))).then(() => queryClient.invalidateQueries({ queryKey: sharesKey })).catch(() => { cleared.current = false; });
  }, [denied, shared, queryClient]);

  async function tap() {
    if (access.data === 'granted') { setOpen(true); return; }
    if (denied) { await Linking.openSettings(); return; }
    setAskFailed(false);
    try {
      const result = await askAccess();
      await queryClient.invalidateQueries({ queryKey: calendarAccessKey });
      if (result === 'granted') setOpen(true);
    } catch { setAskFailed(true); }
  }

  if (access.isPending) return <Loading label="Loading your calendars…" />;
  if (access.data === undefined) return <ErrorState message="Couldn’t check calendar access." onRetry={async () => { await access.refetch(); }} />;
  const count = calendars.data?.length;
  const detail = access.data === 'granted' ? `This iPhone${count === undefined ? '' : ` · ${count} ${count === 1 ? 'calendar' : 'calendars'}`}`
    : denied ? 'Off in iPhone Settings' : 'This iPhone';
  const status = access.data === 'granted' ? 'Connected' : denied ? 'Open Settings' : 'Connect';

  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={`Apple Calendar, ${detail}, ${status}`} onPress={() => { void tap(); }} style={styles.row}>
      <View style={styles.tile} importantForAccessibility="no-hide-descendants"><Icon name="calendar" size={18} color={color.text} /></View>
      <View style={styles.flex}>
        <Label style={type.subhead}>Apple Calendar</Label>
        <Label style={styles.caption}>{detail}</Label>
      </View>
      <Tag label={status} variant={access.data === 'granted' ? 'dark' : 'outline'} />
    </Pressable>
    {askFailed && <Label accessibilityRole="alert" style={styles.caption}>Couldn’t ask for calendar access. Try again.</Label>}
    <Label style={styles.caption}>Busy times come from your phone. Only “is there an event then?” is checked; titles, people and notes stay on your phone.</Label>
    <Sheet title="Apple Calendar" visible={open} onClose={() => setOpen(false)}>
      <CalendarChoices userId={userId} shares={shares} />
    </Sheet>
  </>;
}

function CalendarChoices({ userId, shares }: { userId: string; shares: ReturnType<typeof useQuery<Set<string>>> }) {
  const queryClient = useQueryClient();
  const calendars = useQuery({ queryKey: calendarsKey, queryFn: listCalendars, staleTime: 0 });
  const counted = useQuery({ queryKey: countedKey(userId), queryFn: () => loadCounted(userId) });
  const groups = useMyGroups(userId);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ groupId: string; name: string; enabled: boolean } | null>(null);

  async function toggleGroup(groupId: string, name: string, enabled: boolean) {
    if (busy) return;
    setBusy(groupId); setFailed(null);
    try { await setShare(groupId, enabled); await queryClient.invalidateQueries({ queryKey: sharesKey }); }
    catch { setFailed({ groupId, name, enabled }); } finally { setBusy(null); }
  }
  async function toggleCalendar(id: string, on: boolean, all: string[]) {
    const current = counted.data ?? all;
    const next = on ? [...new Set([...current, id])] : current.filter(c => c !== id);
    await saveCounted(userId, next);
    await queryClient.invalidateQueries({ queryKey: countedKey(userId) });
  }

  return <>
    <Label style={styles.overline}>CALENDARS THAT COUNT</Label>
    {calendars.isPending || counted.isPending ? <Loading label="Loading your calendars…" />
      : !calendars.data ? <ErrorState message="Couldn’t load your calendars." onRetry={async () => { await calendars.refetch(); }} />
        : calendars.data.length === 0 ? <Empty title="No calendars on this phone" description="Add a calendar in iPhone Settings, then come back." />
          : calendars.data.map(c => <SwitchRow key={c.id} label={c.title} switchLabel={`${c.title} counts`}
            on={!counted.data || counted.data.includes(c.id)} onChange={next => toggleCalendar(c.id, next, calendars.data!.map(x => x.id))} />)}
    <Label style={styles.overline}>GROUPS THAT SEE FREE OR BUSY</Label>
    {groups.isPending || shares.isPending ? <Loading label="Loading your groups…" />
      : !groups.data || !shares.data ? <ErrorState message="Couldn’t load your groups." onRetry={async () => { await Promise.all([groups.refetch(), shares.refetch()]); }} />
        : groups.data.length === 0 ? <>
          <Empty title="You’re not in a group yet" description="Join a group to share Free or Busy with it." />
          <Button label="Join with code" variant="secondary" onPress={() => router.push('/join' as never)} />
        </>
          : groups.data.map(g => {
            const on = shares.data!.has(g.id);
            return <SwitchRow key={g.id} label={g.name} sub={busy === g.id ? 'Saving…' : on ? 'Sees Free or Busy' : 'Not shared'}
              switchLabel={`Share with ${g.name}`} on={on} busy={busy === g.id} onChange={next => toggleGroup(g.id, g.name, next)} />;
          })}
    {failed && <>
      <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={type.bodyStrong}>Couldn’t update {failed.name}. Try again.</Label>
      <Button label="Try again" size="small" variant="secondary" onPress={() => toggleGroup(failed.groupId, failed.name, failed.enabled)} />
    </>}
    <Label style={styles.caption}>Turning a group off removes your calendar answers from it. Plans stay as they are.</Label>
  </>;
}

function SwitchRow({ label, sub, switchLabel, on, busy = false, onChange }: {
  label: string; sub?: string; switchLabel: string; on: boolean; busy?: boolean; onChange: (next: boolean) => void | Promise<void>;
}) {
  return <View style={styles.row}>
    <View style={styles.flex}>
      <Label style={type.subhead}>{label}</Label>
      {sub && <Label style={styles.caption}>{sub}</Label>}
    </View>
    <Toggle accessibilityLabel={switchLabel} value={on} disabled={busy} onValueChange={next => { void onChange(next); }} />
  </View>;
}

const styles = StyleSheet.create({
  caption: { ...type.caption, color: color.textSecondary },
  overline: { ...type.overline, color: color.textSecondary },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap, paddingVertical: space.sm },
  tile: { width: size.iconTile, height: size.iconTile, borderRadius: radius.sm, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, gap: space.xxs },
});
