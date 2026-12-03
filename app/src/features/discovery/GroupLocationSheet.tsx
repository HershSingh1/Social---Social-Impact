// Figma: 4196:4148 Map → group picker, 4171:472 Location sharing opt-in (file 2kbelG2zUMSgjLrSy0YLUF).
// Visual fidelity unverified: built from node IDs and the Save sheet pattern while the Figma MCP was rate-limited.
import Feather from '@expo/vector-icons/Feather';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Empty, ErrorState, Label, Loading, Sheet } from '../../ui';
import { color, minTap, radius, size, space, type } from '../../ui/theme';
import { formatTime } from '../../lib/format';
import { groupLocationKey, locationShareMessage, myLocationSharesKey, setGroupLocation, type LocationShare } from '../groups/api';
import { useMyGroups } from '../groups/useMyGroups';
import { currentFix, useGroupLocation, useMyLocationShares } from './groupLocation';

type Props = { visible: boolean; onClose: () => void; userId: string };
type Notice = { groupId: string; text: string };

export const LOCATION_DENIED = 'Location is off for Sidequest, so nothing was shared. You can turn it on in Settings, or keep browsing without it.';

function Row({ name, share, busy, onToggle, onRefresh }: {
  name: string; share?: LocationShare; busy: boolean; onToggle: () => void; onRefresh: () => void;
}) {
  const status = busy ? 'Updating…' : share ? `Sharing until ${formatTime(share.expiresAt, { style: 'full' })}` : 'Not sharing';
  return <View style={styles.rowBlock}>
    <Pressable accessibilityRole="switch" accessibilityLabel={`Share my approximate location with ${name}`}
      accessibilityValue={{ text: status }} accessibilityState={{ checked: Boolean(share), busy, disabled: busy }}
      disabled={busy} onPress={onToggle} style={styles.row}>
      <View style={styles.flex}>
        <Label style={type.bodyStrong}>{name}</Label>
        <Label style={styles.caption}>{status}</Label>
      </View>
      <View style={[styles.pill, share && styles.pillOn]}>
        <Label style={[type.subhead, { color: share ? color.onPrimary : color.text }]}>{share ? 'On' : 'Off'}</Label>
      </View>
    </Pressable>
    {share && !busy && <Button label="Update my spot" accessibilityLabel={`Update my spot for ${name}`} variant="text" size="small" onPress={onRefresh} />}
  </View>;
}

/** Turns sharing with one group on or off. On asks the phone for location at that moment and sends one approximate
 * spot to that group only; Off removes it. Denied leaves it Off and says why. A second tap while busy does nothing. */
export function useShareChange(userId: string) {
  const queryClient = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const locked = useRef(false);

  /** Resolves true when the change was saved. */
  async function change(groupId: string, on: boolean): Promise<boolean> {
    if (locked.current) return false;
    locked.current = true;
    setBusyId(groupId);
    setNotice(null);
    try {
      let point: { latitude: number; longitude: number } | null = null;
      if (on) {
        const fix = await currentFix();
        if (fix.status !== 'granted') {
          setNotice({ groupId, text: fix.status === 'denied' ? LOCATION_DENIED : 'Couldn’t read your location, so nothing was shared. Try again.' });
          return false;
        }
        point = fix.point;
      }
      await setGroupLocation(groupId, point);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: myLocationSharesKey }),
        queryClient.invalidateQueries({ queryKey: groupLocationKey(userId, groupId) }),
      ]);
      return true;
    } catch (error) {
      setNotice({ groupId, text: locationShareMessage(error) });
      return false;
    } finally {
      locked.current = false;
      setBusyId(null);
    }
  }
  return { busyId, notice, change };
}

// Group picker (D3). Everything starts Off; each group is turned on separately.
export function GroupLocationSheet({ visible, onClose, userId }: Props) {
  const groups = useMyGroups(userId);
  const shares = useMyLocationShares(userId);
  const { busyId, notice, change } = useShareChange(userId);

  const sharing = new Map((shares.data ?? []).map(share => [share.groupId, share]));
  const list = groups.data ?? [];
  return <Sheet title="Share my location" visible={visible} onClose={onClose}>
    <Label style={styles.caption}>Sharing is off until you turn it on for a group. Friends in that group see a spot about a kilometre wide, never your exact position, and it disappears after 24 hours or when you turn it off or leave the group. You see friends’ spots only while you share too and at least 3 people in the group do.</Label>
    {groups.isPending || shares.isPending ? <Loading label="Loading your groups…" />
      : !groups.data || !shares.data
        ? <ErrorState message="Couldn’t load your groups and sharing settings." onRetry={async () => { await Promise.all([groups.refetch(), shares.refetch()]); }} />
        : list.length === 0
          ? <Empty title="No groups yet" description="Join or create a group to share where you are with friends." />
          : <View style={styles.list}>
            {list.map(group => <View key={group.id}>
              <Row name={group.name} share={sharing.get(group.id)} busy={busyId === group.id}
                onToggle={() => { void change(group.id, !sharing.has(group.id)); }} onRefresh={() => { void change(group.id, true); }} />
              {notice?.groupId === group.id && <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.notice}>{notice.text}</Label>}
            </View>)}
          </View>}
    <Label style={styles.caption}>Your phone’s location permission is separate. Allowing it does not share anything with a group.</Label>
    <Button label="Done" variant="secondary" onPress={onClose} />
  </Sheet>;
}

// Groups already asked about this session. "Not now" or a decision is not asked again until the app restarts.
const asked = new Set<string>();

/** 4171:472 Location sharing opt-in: asked the first time the Map shows a group the viewer isn't sharing with. Sharing
 * stays off until they agree. */
export function LocationOptIn({ userId, groupId, groupName }: { userId?: string; groupId?: string; groupName: string }) {
  const location = useGroupLocation(userId, groupId);
  const { notice, change } = useShareChange(userId ?? '');
  const [, setDecided] = useState(0);
  const ask = Boolean(userId && groupId) && location.data?.state === 'not_sharing' && !asked.has(groupId!);
  function close() {
    asked.add(groupId!);
    setDecided(n => n + 1);
  }
  return <Sheet title={`Share your location with ${groupName}?`} visible={ask} onClose={close} showClose={false}
    leading={<View style={styles.optInIcon}><Feather name="map-pin" size={size.mapIcon} color={color.orangeInk} /></View>}>
    <Label style={styles.caption}>They’ll see an approximate spot on this map. You can turn it off anytime.</Label>
    {notice && <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.notice}>{notice.text}</Label>}
    <Button label="Share approximate location"
      onPress={async () => { if (await change(groupId!, true)) close(); }} />
    <Button label="Not now" variant="text" onPress={close} />
  </Sheet>;
}

const styles = StyleSheet.create({
  optInIcon: { width: minTap, height: minTap, borderRadius: radius.sm, backgroundColor: color.orangeSoft, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  list: { gap: space.xs },
  caption: { ...type.caption, color: color.textSecondary },
  notice: { ...type.bodyStrong, color: color.text },
  rowBlock: { gap: space.xxs },
  row: { minHeight: minTap, flexDirection: 'row', alignItems: 'center', gap: space.md },
  pill: { minWidth: 64, alignItems: 'center', paddingVertical: space.xs, paddingHorizontal: space.md, borderRadius: radius.lg,
    borderWidth: 1, borderColor: color.line, backgroundColor: color.bg },
  pillOn: { backgroundColor: color.primary, borderColor: color.primary },
});
