// The local draft behind Post an event (Figma 4223:6111). Compose, Preview and Publish all read this one object, so
// what the preview shows is what Publish sends. The start time is an Austin wall-clock string, the same format the
// listing sessions use, and the server checks it again (rule 4).
import { randomUUID } from 'expo-crypto';
import { supabase } from '../../lib/supabase';
import { fromChicagoLocal, toChicagoLocal } from '../../lib/time';
import { listingFieldErrors, type Submission } from '../discovery/suggestions';

export const EVENT_DURATION_MIN = 120;

export type EventDraft = {
  name: string; description: string; category: string;
  /** Austin wall clock, "YYYY-MM-DDTHH:MM", or empty until a date and time are chosen. */
  startLocal: string;
  location: string; lat?: number; lng?: number;
  /** "Free" or an amount such as "12.50". */
  price: string;
  imageUrl: string; photoConfirmed: boolean;
};
export type EventErrors = Partial<Record<keyof EventDraft, string>>;

export const EMPTY_EVENT: EventDraft = { name: '', description: '', category: '', startLocal: '', location: '', price: 'Free', imageUrl: '', photoConfirmed: false };

export class EventSubmitError extends Error { constructor(public fields: EventErrors) { super('event_failed'); } }

/** "Free", "0" and "$0" mean free. A number, with or without "$", is the price per person. Anything else is null. */
export function parsePrice(text: string): { kind: 'free' } | { kind: 'exact'; amount: number } | null {
  const value = text.trim().replace(/^\$/, '').trim();
  if (/^free$/i.test(value)) return { kind: 'free' };
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const amount = Number(value);
  return amount === 0 ? { kind: 'free' } : { kind: 'exact', amount };
}

/** The instant of the draft's start, or null while unset or when that wall-clock time does not exist. */
export const startInstant = (draft: Pick<EventDraft, 'startLocal'>) => (draft.startLocal ? fromChicagoLocal(draft.startLocal) : null);

export function validateEvent(draft: EventDraft, now = new Date()): EventErrors {
  const errors: EventErrors = {};
  if (!draft.name.trim()) errors.name = 'Enter a name.';
  if (draft.description.trim().length < 20) errors.description = 'Write at least 20 characters.';
  if (!draft.category) errors.category = 'Choose a category.';
  if (!draft.startLocal) errors.startLocal = 'Choose a date and time.';
  else if (!startInstant(draft)) errors.startLocal = 'That time doesn’t exist on the clock that day. Pick another.';
  else if (startInstant(draft)!.getTime() <= now.getTime()) errors.startLocal = 'Pick a time in the future.';
  if (!draft.location.trim()) errors.location = 'Choose where it is.';
  if (!parsePrice(draft.price)) errors.price = 'Enter a price like 12.50, or Free.';
  if (draft.imageUrl && !draft.photoConfirmed) errors.photoConfirmed = 'Confirm you may share this photo.';
  return errors;
}

/** The submit_event payload. The end is the start plus the default length. A host is never part of it (D24). */
export function eventPayload(draft: EventDraft, submissionId?: string) {
  const start = startInstant(draft)!;
  const price = parsePrice(draft.price)!;
  return {
    name: draft.name.trim(), description: draft.description.trim(), category: draft.category, address: draft.location.trim(),
    ...(draft.lat != null && draft.lng != null ? { lat: draft.lat, lng: draft.lng } : {}),
    timing_kind: 'fixed', sessions: [{ start_local: draft.startLocal, end_local: toChicagoLocal(new Date(start.getTime() + EVENT_DURATION_MIN * 60_000)) }],
    duration_min: EVENT_DURATION_MIN, price_kind: price.kind === 'free' ? 'free' : 'exact',
    ...(price.kind === 'exact' ? { price_min: price.amount } : {}),
    ...(draft.imageUrl ? { image_url: draft.imageUrl, photo_confirmed: draft.photoConfirmed } : {}),
    ...(submissionId ? { submission_id: submissionId } : {}),
  };
}

const fieldOf: Record<string, keyof EventDraft> = { sessions: 'startLocal', image_url: 'imageUrl', photo_confirmed: 'photoConfirmed', address: 'location' };

/** Returns the submission id. A server refusal of the fields comes back as an EventSubmitError keyed by draft field. */
export async function submitEvent(draft: EventDraft, key: string, submissionId?: string) {
  const { data, error } = await supabase.rpc('submit_event', { client_key: key, payload: eventPayload(draft, submissionId) });
  if (!error) return data as string;
  const fields = listingFieldErrors(error);
  if (!fields) throw error;
  throw new EventSubmitError(Object.fromEntries(Object.entries(fields).map(([field, text]) => [fieldOf[field] ?? field, text])) as EventErrors);
}

export const newEventKey = randomUUID;

/** A needs_changes submission as a draft again. */
export function draftFromEvent(submission: Pick<Submission, 'payload'>): EventDraft {
  const p = submission.payload;
  const first = Array.isArray(p.sessions) ? (p.sessions[0] as { start_local?: string } | undefined) : undefined;
  const price = typeof p.price_min === 'number' && p.price_kind !== 'free' ? String(p.price_min) : 'Free';
  return { ...EMPTY_EVENT, name: String(p.name ?? ''), description: String(p.description ?? ''), category: String(p.category ?? ''),
    startLocal: first?.start_local ? first.start_local.replace(' ', 'T').slice(0, 16) : '', location: String(p.address ?? p.meeting_point ?? ''),
    lat: typeof p.lat === 'number' ? p.lat : undefined, lng: typeof p.lng === 'number' ? p.lng : undefined, price,
    imageUrl: String(p.image_url ?? ''), photoConfirmed: p.photo_confirmed === true };
}

/** Same key as the Your suggestions list, so a new submission shows there without a second fetch. */
export const submissionsKey = (userId: string) => ['listing-submissions', userId] as const;
