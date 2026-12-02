// Figma: 4208:5127 4.1 Discover · revised, 4196:3256 search results, 4196:3726 pin preview (file 2kbelG2zUMSgjLrSy0YLUF).
// What a Discover card says and which items the List and the Map draw (D1). Pure functions: the List rows, the map
// pins and the pin preview all read `catalogView` and `cardMeta`, so for the same city, search and filters they show
// the same items with the same words.
import { formatCardDateLine, formatDistance, formatMoney, joinMeta } from '../../lib/format';
import { fromChicagoLocal } from '../../lib/time';
import { filterToRegion } from './area';
import type { Region } from 'react-native-maps';
import { AUSTIN, matchesSearch } from './search';
import type { Experience } from './useExperiences';

export type Point = { latitude: number; longitude: number };
export type City = { id: string; label: string; title: string; center: Point };

/** The cities Discover can center on. The catalog only covers Austin today. */
export const CITIES: readonly City[] = [
  { id: 'austin', label: 'Austin, TX', title: 'Austin.', center: { latitude: AUSTIN.latitude, longitude: AUSTIN.longitude } },
];
export const DEFAULT_CITY = CITIES[0];

/** Where distances are measured from: a chosen city's center, or the person's position once they allowed it. */
export type Origin = { kind: 'city'; city: City } | { kind: 'here'; point: Point; city: City };

export function originPoint(origin: Origin): Point {
  return origin.kind === 'here' ? origin.point : origin.city.center;
}

/** Placeholders for facts we don't have. A card never shows a missing price or distance as zero or blank. */
export const UNKNOWN = { price: 'Price unknown', distance: 'Distance unknown', date: 'Date to be announced' } as const;

const EARTH_MILES = 3958.8;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Straight-line miles between an item and a point, or null when the item has no map position. */
export function distanceMiles(item: Pick<Experience, 'lat' | 'lng'>, from: Point): number | null {
  if (item.lat === null || item.lng === null) return null;
  const dLat = radians(item.lat - from.latitude);
  const dLng = radians(item.lng - from.longitude);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(from.latitude)) * Math.cos(radians(item.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_MILES * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** An event has set session times; everything else is a place you can go any time it's open. */
export function isEvent(item: Pick<Experience, 'timing_kind'>): boolean {
  return item.timing_kind === 'fixed';
}

/** The next session that hasn't started, from `sessions[].start_local` in Austin time. */
export function nextSession(item: Pick<Experience, 'sessions'>, now: number = Date.now()): Date | null {
  const sessions = Array.isArray(item.sessions) ? item.sessions as { start_local?: unknown }[] : [];
  const starts = sessions
    .map(session => (typeof session.start_local === 'string' ? fromChicagoLocal(session.start_local.slice(0, 16)) : null))
    .filter((start): start is Date => start !== null && start.getTime() >= now)
    .sort((a, b) => a.getTime() - b.getTime());
  return starts[0] ?? null;
}

/** "Free", "$18", "$5–10", "About $5–9" for an estimate, or "Price unknown". */
export function cardPrice(item: Pick<Experience, 'price_kind' | 'price_min' | 'price_max'>): string {
  if (item.price_kind === 'free') return 'Free';
  const money = item.price_kind === 'unknown' ? null : formatMoney({ min: item.price_min, max: item.price_max });
  if (!money) return UNKNOWN.price;
  return item.price_kind === 'estimated' ? `About ${money}` : money;
}

export type CardMeta = { kind: 'event' | 'place'; overline: string; meta: string };

/**
 * Text formats 4212:5070. Event: date overline, then price · distance · category. Place: "Place" overline, then
 * price · distance · category. The catalog has no price level or rating yet, so a place shows its price instead
 * of "$$ · 4.5★". Unknown values are written out, never dropped.
 */
export function cardMeta(item: Experience, origin: Origin, now: number = Date.now()): CardMeta {
  const distance = formatDistance(distanceMiles(item, originPoint(origin))) ?? UNKNOWN.distance;
  const meta = joinMeta([cardPrice(item), distance, item.category]);
  if (!isEvent(item)) return { kind: 'place', overline: 'Place', meta };
  const next = nextSession(item, now);
  return { kind: 'event', overline: next ? formatCardDateLine(next, { now }) : UNKNOWN.date, meta };
}

export type CatalogQuery = { allowed: Set<string> | null; search: string; area?: Region };
/** `items` is the List. `pins` is the Map: the same items, minus any without a map position (`offMap` counts them). */
export type CatalogView<T> = { items: T[]; pins: T[]; offMap: number };

export function catalogView<T extends Experience>(results: readonly T[], { allowed, search, area }: CatalogQuery): CatalogView<T> {
  const inContext = allowed ? results.filter(item => allowed.has(item.id)) : [...results];
  const items = filterToRegion(search ? inContext.filter(item => matchesSearch(item, search)) : inContext, area);
  const pins = items.filter(item => item.lat !== null && item.lng !== null);
  return { items, pins, offMap: items.length - pins.length };
}
