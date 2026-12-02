// Where a round listing is, in words: miles from the device when location is already allowed, else its area.
// Shared by 3.5 Suggestions and the 3.6 Vote cards. Round screens never ask for location (rule 6): Discover asks on
// Locate, and once the person has allowed it there, these screens use it too.
import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { formatDistance } from '@/lib/format';
import { distanceMiles, type Point } from '../discovery/catalog';

/** The city every listing is in today, for a listing with no area. */
export const DEFAULT_PLACE = 'Austin';

/** The device's position if location permission is already granted, else null. Never shows the permission prompt. */
export function usePosition(): Point | null {
  const [position, setPosition] = useState<Point | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const { status } = await Location.getForegroundPermissionsAsync();
      if (status !== 'granted') return;
      const fix = await Location.getLastKnownPositionAsync() ?? await Location.getCurrentPositionAsync({});
      if (live && fix) setPosition({ latitude: fix.coords.latitude, longitude: fix.coords.longitude });
    })().catch(() => { /* No position: the cards show the area. */ });
    return () => { live = false; };
  }, []);
  return position;
}

/** "2.4 mi" from `position`, or the area ("East Austin"), or "Austin". */
export function placeText(item: { lat: number | null; lng: number | null; area: string | null }, position: Point | null): string {
  const miles = position ? formatDistance(distanceMiles(item, position)) : null;
  return miles ?? item.area ?? DEFAULT_PLACE;
}
