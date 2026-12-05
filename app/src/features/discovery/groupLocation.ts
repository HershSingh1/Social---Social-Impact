// Hooks and the one place the phone's position is read for group sharing (D3, TEC-176).
// Rule 6: location permission is asked only when a person turns sharing on, and denial leaves sharing off.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { fetchGroupLocation, fetchMyLocationShares, groupLocationKey, LocationShareError, myLocationSharesKey, type GroupLocationView } from '../groups/api';

export const FIX_TIMEOUT_MS = 10_000;
export const POLL_MS = 60_000;

export type Fix = { status: 'granted'; point: { latitude: number; longitude: number } } | { status: 'denied' } | { status: 'unavailable' };

/** Asks for foreground access at the moment of use, then reads one position. The fix is passed on, never stored or logged. */
export async function currentFix(): Promise<Fix> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return { status: 'denied' };
    // A phone that never answers must not leave the row on "Updating…" for good.
    const here = await Promise.race([
      Location.getCurrentPositionAsync({}),
      new Promise<never>((_, reject) => { setTimeout(() => reject(new Error('timeout')), FIX_TIMEOUT_MS); }),
    ]);
    return { status: 'granted', point: { latitude: here.coords.latitude, longitude: here.coords.longitude } };
  } catch {
    return { status: 'unavailable' };
  }
}

/** The viewer's own on/off state per group. Off is the absence of a row. */
export function useMyLocationShares(userId: string | undefined) {
  return useQuery({ queryKey: [...myLocationSharesKey, userId], enabled: Boolean(userId), queryFn: fetchMyLocationShares });
}

/** Pins and midpoint for one group, keyed by user and group so switching groups or accounts never shows another's pins.
 *  Polls only while the answer can change under the viewer's feet: a group the viewer has not opted into is read once
 *  (opting in invalidates it), and once the server says the viewer is out of the group the cached answer is dropped,
 *  polling stops and the map shows Empty. */
export function useGroupLocation(userId: string | undefined, groupId: string | undefined) {
  const queryClient = useQueryClient();
  const [goneGroup, setGoneGroup] = useState<string>();
  const gone = Boolean(groupId) && goneGroup === groupId;
  const query = useQuery({
    queryKey: groupLocationKey(userId ?? '', groupId ?? ''), enabled: Boolean(userId && groupId) && !gone, queryFn: () => fetchGroupLocation(groupId!),
    retry: (count, error) => !(error instanceof LocationShareError) && count < 3,
    refetchInterval: current => (current.state.data?.state === 'not_sharing' ? false : POLL_MS),
  });
  const notAMember = query.error instanceof LocationShareError && query.error.code === 'not_a_member';
  // Remember it (this render pass, so polling stops at once) and drop the cached pins for good.
  if (notAMember && groupId && goneGroup !== groupId) setGoneGroup(groupId);
  useEffect(() => {
    if (notAMember && groupId) queryClient.removeQueries({ queryKey: groupLocationKey(userId ?? '', groupId) });
  }, [notAMember, userId, groupId, queryClient]);
  return { ...query, data: gone ? undefined : query.data as GroupLocationView | undefined, gone: gone || notAMember };
}

/** One line for the map: what is on it and why a midpoint may be missing. */
export function locationSummary(groupName: string, view: { state: string; minSharers: number }): string {
  if (view.state === 'ready') return `Showing approximate spots of friends in ${groupName} who share. Midpoint shown.`;
  if (view.state === 'not_enough_sharers') return `Not enough people are sharing with ${groupName} yet. Friends’ spots show once ${view.minSharers} people, including you, share.`;
  return `You’re not sharing with ${groupName}. Turn sharing on for this group to see friends’ approximate spots.`;
}
