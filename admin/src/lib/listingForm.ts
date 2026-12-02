import type { Experience, ListingPayload, PriceKind, Session, TimingKind } from '../api';

/** Every field is a string so inputs stay controlled and nothing the person typed gets coerced away. Keys match the server's field names. */
export type ListingForm = {
  name: string; category: string; description: string;
  area: string; address: string; lat: string; lng: string;
  image_url: string; provider_name: string; meeting_point: string;
  price_kind: PriceKind; price_min: string; price_max: string;
  timing_kind: TimingKind; sessions: Session[]; hours_text: string; duration_min: string;
  booking_required: 'unknown' | 'yes' | 'no'; booking_url: string;
  source: string; checked_on: string;
};

export const CATEGORIES = ['Art and walks', 'Make something', 'Outdoors', 'Food and drink', 'Games and trivia', 'Music and film', 'Active'] as const;

export const EMPTY_FORM: ListingForm = {
  name: '', category: '', description: '', area: '', address: '', lat: '', lng: '', image_url: '', provider_name: '', meeting_point: '',
  price_kind: 'unknown', price_min: '', price_max: '', timing_kind: 'flexible', sessions: [], hours_text: '', duration_min: '',
  booking_required: 'unknown', booking_url: '', source: '', checked_on: '',
};

const str = (v: string | number | null | undefined) => (v == null ? '' : String(v));

export function formFromExperience(e: Experience): ListingForm {
  return {
    name: e.name, category: e.category, description: e.description, area: str(e.area), address: str(e.address),
    lat: str(e.lat), lng: str(e.lng), image_url: str(e.image_url), provider_name: str(e.provider_name), meeting_point: str(e.meeting_point),
    price_kind: e.price_kind, price_min: str(e.price_min), price_max: str(e.price_max),
    timing_kind: e.timing_kind, sessions: (e.sessions ?? []).map(s => ({ start_local: s.start_local.slice(0, 16), end_local: s.end_local.slice(0, 16) })),
    hours_text: str(e.hours_text), duration_min: str(e.duration_min),
    booking_required: e.booking_required == null ? 'unknown' : e.booking_required ? 'yes' : 'no', booking_url: str(e.booking_url),
    source: e.source, checked_on: str(e.checked_on),
  };
}

const text = (v: string): string | null => { const t = v.trim(); return t === '' ? null : t; };
const num = (v: string): number | null => { const t = v.trim(); return t === '' ? null : Number(t); };

/**
 * Form state → the payload for admin_save_experience. Trims text and turns empty into null. Fields that
 * don't apply to the chosen kind are sent as null (not omitted) so switching free → exact → free can't
 * leave a stale price behind on the server.
 */
export function buildPayload(f: ListingForm): ListingPayload {
  const priced = f.price_kind === 'exact' || f.price_kind === 'estimated';
  const sessions = f.sessions
    .map(s => ({ start_local: s.start_local.trim(), end_local: s.end_local.trim() }))
    .filter(s => s.start_local !== '' || s.end_local !== '');
  return {
    name: f.name.trim(), category: f.category.trim(), description: f.description.trim(),
    lat: num(f.lat), lng: num(f.lng), area: text(f.area), image_url: text(f.image_url),
    address: text(f.address), provider_name: text(f.provider_name),
    price_kind: f.price_kind, price_min: priced ? num(f.price_min) : null, price_max: priced ? num(f.price_max) : null,
    timing_kind: f.timing_kind,
    sessions: f.timing_kind === 'fixed' ? sessions : null,
    hours_text: f.timing_kind === 'flexible' ? text(f.hours_text) : null,
    duration_min: num(f.duration_min), meeting_point: text(f.meeting_point),
    booking_required: f.booking_required === 'unknown' ? null : f.booking_required === 'yes',
    booking_url: text(f.booking_url), source: f.source.trim(), checked_on: text(f.checked_on),
  };
}

/** Quick checks so obvious mistakes never cost a round trip. The server stays the authority. */
export function validateForm(f: ListingForm): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!f.name.trim()) errors.name = 'Enter a name.';
  if (!f.category.trim()) errors.category = 'Choose a category.';
  const src = f.source.trim();
  if (!src) errors.source = 'Enter a source. Use PLACEHOLDER: for rows that still need checking.';
  else if (!/^PLACEHOLDER:/.test(src) && !/^https?:\/\/\S+$/.test(src)) errors.source = 'Use a full http(s) link, or start with PLACEHOLDER:.';
  if (f.description.trim().length < 20) errors.description = 'Write at least 20 characters.';
  if (f.image_url.trim() && !/^https:\/\/\S+$/.test(f.image_url.trim())) errors.image_url = 'Use a full https:// link.';
  if (f.booking_url.trim() && !/^https?:\/\/\S+$/.test(f.booking_url.trim())) errors.booking_url = 'Use a full http(s) link.';
  // The server accepts a street address, a meeting point or a map position.
  if (!f.address.trim() && !f.meeting_point.trim() && !f.lat.trim()) errors.address = 'Enter an address, a meeting point or coordinates.';
  if ((f.lat.trim() === '') !== (f.lng.trim() === '')) errors.lat = 'Enter both latitude and longitude.';
  for (const k of ['lat', 'lng', 'price_min', 'price_max', 'duration_min'] as const) {
    if (f[k].trim() !== '' && !Number.isFinite(Number(f[k]))) errors[k] = 'Enter a number.';
  }
  if (f.duration_min.trim() && !errors.duration_min && (!Number.isInteger(Number(f.duration_min)) || Number(f.duration_min) < 1 || Number(f.duration_min) > 1440)) {
    errors.duration_min = 'Enter 1 to 1,440 whole minutes.';
  }
  if ((f.price_kind === 'exact' || f.price_kind === 'estimated') && !f.price_min.trim()) errors.price_min = 'Enter a minimum price.';
  if (f.timing_kind === 'flexible' && !f.hours_text.trim()) errors.hours_text = 'Enter the opening hours.';
  if (f.timing_kind === 'unknown') errors.timing_kind = 'Choose fixed sessions or flexible hours.';
  if (f.timing_kind === 'fixed') {
    const rows = f.sessions.filter(s => s.start_local || s.end_local);
    if (rows.length === 0) errors.sessions = 'Add at least one session.';
    else if (rows.some(s => !s.start_local || !s.end_local || s.end_local <= s.start_local)) errors.sessions = 'Each session needs a start and a later end.';
  }
  return errors;
}
