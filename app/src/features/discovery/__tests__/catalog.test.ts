import { expect, test } from '@jest/globals';
import { applyFilters, DEFAULT_FILTERS } from '../filters';
import { cardMeta, cardPrice, catalogView, DEFAULT_CITY, distanceMiles, type Origin, UNKNOWN } from '../catalog';
import type { Experience } from '../useExperiences';

const AUSTIN: Origin = { kind: 'city', city: DEFAULT_CITY };
// Nov 10 2026, noon in Austin.
const NOW = Date.UTC(2026, 10, 10, 18);
const row = (id: string, extra: Partial<Experience> = {}): Experience => ({
  id, name: `Item ${id}`, category: 'Outdoors', area: 'Zilker', description: '', lat: 30.2672, lng: -97.7431, image_url: null,
  timing_kind: 'flexible', hours_text: 'Daily', booking_required: false, price_kind: 'exact', price_min: 18, price_max: 18, ...extra,
});

test('place meta is price · distance · category with a Place overline', () => {
  expect(cardMeta(row('a'), AUSTIN, NOW)).toEqual({ kind: 'place', overline: 'Place', meta: '$18 · 0.0 mi · Outdoors' });
});

test('event meta keeps the same order under a date overline from the next session', () => {
  const event = row('e', {
    timing_kind: 'fixed', price_kind: 'free', price_min: 0, price_max: 0, lat: 30.29, category: 'Music and film',
    sessions: [{ start_local: '2026-11-01T18:00' }, { start_local: '2026-11-15T18:00' }, { start_local: '2026-11-21T20:00' }],
  });
  expect(cardMeta(event, AUSTIN, NOW)).toEqual({ kind: 'event', overline: 'Sun, Nov 15 · 6 PM', meta: 'Free · 1.6 mi · Music and film' });
});

test('unknown price, distance and date are written out, never zero or dropped', () => {
  const unknown = row('u', { price_kind: 'unknown', price_min: null, price_max: null, lat: null, lng: null, timing_kind: 'fixed', sessions: [] });
  expect(cardMeta(unknown, AUSTIN, NOW)).toEqual({
    kind: 'event', overline: UNKNOWN.date, meta: `${UNKNOWN.price} · ${UNKNOWN.distance} · Outdoors`,
  });
  expect(cardPrice(row('x', { price_kind: 'exact', price_min: null, price_max: null }))).toBe(UNKNOWN.price);
  expect(cardPrice(row('y', { price_kind: 'estimated', price_min: 5, price_max: 10 }))).toBe('About $5–10');
});

test('distance is measured from the person when they shared location', () => {
  const here: Origin = { kind: 'here', city: DEFAULT_CITY, point: { latitude: 30.2672, longitude: -97.7431 } };
  expect(cardMeta(row('a', { lat: 30.4 }), here, NOW).meta).toBe('$18 · 9.2 mi · Outdoors');
  expect(distanceMiles({ lat: null, lng: 1 }, here.point)).toBeNull();
});

test('list and map show the same items for the same filters; only unmappable items are left off the map', () => {
  const catalog = [
    row('a'), row('b', { category: 'Active' }), row('c', { lat: null, lng: null }),
    row('d', { price_kind: 'unknown', price_min: null, price_max: null }), row('e', { name: 'Pool day' }),
  ];
  for (const filters of [DEFAULT_FILTERS, { ...DEFAULT_FILTERS, activity: 'Outdoors' as const }, { ...DEFAULT_FILTERS, price: 'under25' as const, includeUnknownPrices: false }]) {
    for (const search of ['', 'item', 'pool']) {
      const view = catalogView(applyFilters(catalog, filters), { allowed: null, search });
      expect(view.pins.map(i => i.id)).toEqual(view.items.filter(i => i.lat !== null).map(i => i.id));
      expect(view.offMap).toBe(view.items.length - view.pins.length);
    }
  }
  const all = catalogView(catalog, { allowed: new Set(['a', 'c']), search: '' });
  expect(all.items.map(i => i.id)).toEqual(['a', 'c']);
  expect(all.pins.map(i => i.id)).toEqual(['a']);
  expect(all.offMap).toBe(1);
});
