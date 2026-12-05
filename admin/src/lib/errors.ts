/** Server field errors arrive as a JSON string in error.details: {"field": "code"}. */
export type FieldCodes = Record<string, string>;

export function parseFieldErrors(details: unknown): FieldCodes {
  let raw: unknown = details;
  if (typeof details === 'string') {
    try { raw = JSON.parse(details); } catch { return {}; }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: FieldCodes = {};
  for (const [field, code] of Object.entries(raw)) if (typeof code === 'string') out[field] = code;
  return out;
}

const CODE_TEXT: Record<string, string> = {
  required: 'This field is required.',
  too_short: 'This is too short.',
  too_long: 'This is too long.',
  invalid: 'Check this value.',
  out_of_range: 'This value is out of range.',
};

export const codeText = (code: string) => CODE_TEXT[code] ?? 'Check this value.';

/** The server names a few fields differently from the form (`price` covers both amounts). */
const FIELD_ALIASES: Record<string, string> = { price: 'price_min', location: 'address' };
// Server keys (private.listing_errors / admin_experience_errors): name, description, category, location, sessions, hours_text,
// timing_kind, duration_min, price, source, image_url, area, provider_name, booking_required, booking_url, checked_on, status.

/** Field map → messages keyed by form field. */
export function fieldMessages(codes: FieldCodes): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [field, code] of Object.entries(codes)) out[FIELD_ALIASES[field] ?? field] = codeText(code);
  return out;
}
