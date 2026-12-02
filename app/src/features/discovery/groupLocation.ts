// Hooks and the one place the phone's position is read for group sharing (D3, TEC-176).
// Rule 6: location permission is asked only when a person turns sharing on, and denial leaves sharing off.
import { useQuery } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { fetchGroupLocation, fetchMyLocationShares, groupLocationKey, myLocationSharesKey } from '../groups/api';

export type Fix = { status: 'granted'; point: { latitude: number; longitude: number } } | { status: 'denied' } | { status: 'unavailable' };

/** Asks for foreground access at the moment of use, then reads one position. The fix is passed on, never stored or logged. */
export async function currentFix(): Promise<Fix> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return { status: 'denied' };
    const here = await Location.getCurrentPositionAsync({});
    return { status: 'granted', point: { latitude: here.coords.latitude, longitude: here.coords.longitude } };
  } catch {
    return { status: 'unavailable' };
  }
}

/** The viewer's own on/off state per group. Off is the absence of a row. */
export function useMyLocationShares(userId: string | undefined) {
  return useQuery({ queryKey: [...myLocationSharesKey, userId], enabled: Boolean(userId), queryFn: fetchMyLocationShares });
}

/** Pins and midpoint for one group. Each group has its own cache entry, so switching groups never shows the last group's pins. */
export function useGroupLocation(groupId: string | undefined) {
  return useQuery({
    queryKey: groupLocationKey(groupId ?? ''), enabled: Boolean(groupId), queryFn: () => fetchGroupLocation(groupId!),
    refetchInterval: 60_000,
  });
}

/** One line for the map: what is on it and why a midpoint may be missing. */
export function locationSummary(groupName: string, view: { sharingCount: number; minSharers: number; midpoint: unknown }): string {
  if (view.sharingCount === 0) return `Nobody is sharing a location with ${groupName} yet.`;
  const people = view.sharingCount === 1 ? '1 person is sharing' : `${view.sharingCount} people are sharing`;
  return view.midpoint ? `${people}. Midpoint shown.` : `${people}. The midpoint shows once ${view.minSharers} people share.`;
}
