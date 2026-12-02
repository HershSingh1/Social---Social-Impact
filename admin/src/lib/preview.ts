import type { ListingForm } from './listingForm';

// Mirrors how the mobile app words a listing (app/src/features/discovery/experience.ts, catalog.ts and
// ExperienceDetailScreen.tsx) so the editor can show what people will read. The admin can't import the app's
// React Native code, so the wording rules are copied here. If the app's wording changes, update this file.

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const plain = new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

// Downtown Austin stands in for the viewer, whose real position the admin doesn't have.
const DOWNTOWN = { lat: 30.2672, lng: -97.7431 };

const toNum = (v: string): number | null => { const t = v.trim(); if (t === '') return null; const n = Number(t); return Number.isFinite(n) ? n : null; };

function money(min: number | null, max: number | null): string | null {
  if (min == null) return null;
  if (max == null || max === min) return usd.format(min);
  return `${usd.format(min)}–${plain.format(max)}`;
}

export function previewPrice(f: Pick<ListingForm, 'price_kind' | 'price_min' | 'price_max'>) {
  const min = toNum(f.price_min); const max = toNum(f.price_max);
  if (f.price_kind === 'free') return { card: 'Free', tag: 'Free', row: 'Free' };
  const m = f.price_kind === 'unknown' ? null : money(min, max);
  if (!m) return { card: 'Price unknown', tag: 'Price unknown', row: f.price_kind === 'unknown' ? 'Price unknown. Check the source.' : 'Price unavailable. Check the source.' };
  if (f.price_kind === 'estimated') return { card: `About ${m}`, tag: 'Estimated', row: `About ${m} per person` };
  return { card: m, tag: m, row: `${m} per person` };
}

export function previewDuration(raw: string): string {
  const minutes = toNum(raw);
  if (minutes == null) return 'Duration varies';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60); const r = minutes % 60;
  return r ? `${h} hr ${r} min` : `${h} hr`;
}

function miles(lat: number, lng: number): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const a = Math.sin(rad(lat - DOWNTOWN.lat) / 2) ** 2 + Math.cos(rad(DOWNTOWN.lat)) * Math.cos(rad(lat)) * Math.sin(rad(lng - DOWNTOWN.lng) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(a)));
}

// A session's start_local is Austin wall time; format it without converting zones.
// With a date it reads like the Figma card overline ("SAT, NOV 15 · 6 PM", uppercased by the style).
function sessionLabel(start: string, withDate: boolean): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(start);
  if (!m) return null;
  const date = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!));
  if (!withDate) return new Intl.DateTimeFormat('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(date);
  const day = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(date);
  const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: date.getUTCMinutes() ? '2-digit' : undefined, timeZone: 'UTC' }).format(date);
  return `${day} · ${time}`;
}

export type Preview = {
  name: string; category: string; imageUrl: string | null;
  overline: string; meta: string; booking: boolean;
  priceTag: string; priceRow: string; durationLine: string;
  timingTitle: string; timingDetail: string; sessions: string[];
  locationTitle: string; locationDetail: string;
  about: string; provider: string; checked: string; bookingNote: string | null;
};

export function buildPreview(f: ListingForm): Preview {
  const price = previewPrice(f);
  const lat = toNum(f.lat); const lng = toNum(f.lng);
  const distance = lat != null && lng != null ? `${miles(lat, lng).toFixed(1)} mi` : 'Distance unknown';
  const sessions = f.sessions.flatMap(s => { const l = sessionLabel(s.start_local, false); return l ? [l] : []; });
  const first = f.sessions.map(s => sessionLabel(s.start_local, true)).find((l): l is string => l !== null);
  const isEvent = f.timing_kind === 'fixed';

  let timingTitle: string; let timingDetail: string;
  if (f.timing_kind === 'unknown') { timingTitle = 'Hours unknown'; timingDetail = 'Check the source before making a plan.'; }
  else if (f.timing_kind === 'flexible') { timingTitle = f.hours_text.trim() || 'Flexible hours — check the source'; timingDetail = 'Pick any time within these hours'; }
  else { timingTitle = sessions.length ? 'Fixed sessions' : f.hours_text.trim() || 'Session times being checked'; timingDetail = 'Pick any time for your plan'; }

  const checked = f.checked_on
    ? (() => { const [y, mo, d] = f.checked_on.split('-').map(Number); return `Checked on ${new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(Date.UTC(y!, mo! - 1, d)))}`; })()
    : 'Not yet checked';
  const url = f.booking_url.trim();
  return {
    name: f.name.trim() || 'Untitled listing', category: f.category || 'No category', imageUrl: f.image_url.trim() || null,
    overline: isEvent ? first ?? 'Date to be announced' : 'Place',
    meta: [price.card, distance, f.category || 'No category'].join(' · '),
    booking: f.booking_required === 'yes',
    priceTag: price.tag, priceRow: price.row, durationLine: `Duration: ${previewDuration(f.duration_min)}`,
    timingTitle, timingDetail, sessions,
    locationTitle: [f.area.trim(), f.address.trim()].filter(Boolean).join(' · ') || 'Location being checked',
    locationDetail: f.meeting_point.trim() || f.address.trim()
      ? `Meeting point: ${f.meeting_point.trim() || f.address.trim()}`
      : 'Directions open once the address is checked.',
    about: f.description.trim() || 'Description being checked.',
    provider: f.provider_name.trim() || 'Source listing', checked,
    bookingNote: f.booking_required === 'yes' ? (url ? `Booking required. Book at ${url}` : 'Booking required.') : f.booking_required === 'no' ? 'No booking needed.' : null,
  };
}
