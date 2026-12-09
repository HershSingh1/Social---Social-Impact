import { logEvent } from '../../lib/analytics';
import { avatarUrl } from '../../lib/avatar';
import { supabase } from '../../lib/supabase';

export type RsvpStatus = 'going' | 'maybe' | 'awaiting' | 'cant_go' | 'needs_reconfirm';
export type Invitee = { userId: string; name: string; status: RsvpStatus; isOrganizer: boolean;
  avatar?: string;
  /** The revision this person last answered; older than current while they need to reconfirm. */
  answeredRevision: number };
export type Price = { kind: string; min: number | null; max: number | null; previous?: Omit<Price, 'previous'> };
export type Revision = { revision: number; startAt: string; endAt: string; meetingPoint: string; note: string | null;
  /** `previous` is set when the catalog changed the price after the plan was sent (TEC-93). */
  price: Price; bookingRequired: boolean | null };
export type Plan = {
  id: string; name: string; organizerId: string; state: 'sent' | 'cancelled' | 'draft'; cancelReason: string | null;
  /** For "Start a new plan from it". The experience is null once its listing is removed. */
  groupId: string | null; experienceId: string | null;
  /** Sent as an own idea at a set time (send_idea_plan): there was never a listing, price or booking. */
  ownIdea?: boolean;
  /** The pick whose vote led to this plan, or null when it was planned straight from the catalog. */
  pickId?: string | null;
  /** Set by the server on every edit, material or minor. */
  updatedAt: string;
  /** The organizer's repeat rule (P2-04), or null. */
  repeatRule?: 'weekly' | 'every_2_weeks' | 'monthly' | null;
  current: Revision; revisions: Revision[]; invitees: Invitee[];
};
export type Counts = Record<RsvpStatus, number>;

/** Status in words, never color alone (rule 7). */
export const statusLabel: Record<RsvpStatus, string> = {
  going: 'Going', maybe: 'Maybe', awaiting: 'Awaiting reply', cant_go: 'Can’t go', needs_reconfirm: 'Needs reconfirmation',
};

/** Every invitee is in exactly one bucket, so the four always add up to the invitee count (P0-13). */
export function countRsvps(invitees: Pick<Invitee, 'status'>[]): Counts {
  const counts: Counts = { going: 0, maybe: 0, awaiting: 0, cant_go: 0, needs_reconfirm: 0 };
  for (const i of invitees) counts[i.status] += 1;
  return counts;
}

export function priceText({ kind, min, max }: Pick<Price, 'kind' | 'min' | 'max'>): string {
  if (kind === 'free') return 'Free';
  if (kind === 'unknown' || min === null) return 'Price not confirmed';
  const range = max !== null && max !== min ? `$${min}–$${max}` : `$${min}`;
  return kind === 'estimated' ? `About ${range} per person` : `${range} per person`;
}

/** Booking in words. `null` means the listing doesn't say (G15), so it reads as unconfirmed, never "not needed". */
export function bookingText(required: boolean | null): string {
  if (required === null) return 'Booking not confirmed. Check with the provider before you go.';
  return required ? 'Booking required. Each person books their own spot.' : 'No booking needed.';
}

type RevisionRow = { revision: number; start_at: string; end_at: string; meeting_point: string; note: string | null;
  price_snapshot: { kind: string; min: number | null; max: number | null }; booking_required: boolean | null };
const toRevision = (r: RevisionRow): Revision => ({
  revision: r.revision, startAt: r.start_at, endAt: r.end_at, meetingPoint: r.meeting_point, note: r.note,
  price: r.price_snapshot, bookingRequired: r.booking_required,
});

export class PlanUnavailable extends Error { constructor() { super('plan_unavailable'); } }

/** `plans.experience_category` of a plan made by send_idea_plan. */
export const OWN_IDEA_CATEGORY = 'Own idea';

/** Reads only; RLS returns nothing for a plan the viewer isn't invited to. */
export async function fetchPlan(planId: string): Promise<Plan> {
  const plan = await supabase.from('plans').select('id, experience_name, organizer_id, state, cancel_reason, current_revision, group_id, experience_id, experience_category, updated_at, repeat_rule, pick_id')
    .eq('id', planId).maybeSingle();
  if (plan.error) throw plan.error;
  if (!plan.data) throw new PlanUnavailable();
  const p = plan.data as { id: string; experience_name: string; organizer_id: string; state: Plan['state']; cancel_reason: string | null; current_revision: number;
    group_id: string | null; experience_id: string | null; experience_category?: string; updated_at: string; repeat_rule?: Plan['repeatRule']; pick_id?: string | null };
  const [revisions, rsvps] = await Promise.all([
    supabase.from('plan_revisions').select('revision, start_at, end_at, meeting_point, note, price_snapshot, booking_required')
      .eq('plan_id', planId),
    supabase.from('rsvps').select('user_id, status, revision').eq('plan_id', planId).is('removed_at', null),
  ]);
  if (revisions.error) throw revisions.error;
  if (rsvps.error) throw rsvps.error;
  const revs = (revisions.data ?? []) as RevisionRow[];
  const current = revs.find(r => r.revision === p.current_revision);
  if (!current) throw new Error('missing_revision');
  const rows = (rsvps.data ?? []) as { user_id: string; status: RsvpStatus; revision: number }[];
  const cards = await supabase.rpc('get_profile_cards', { user_ids: rows.map(r => r.user_id) });
  if (cards.error) throw cards.error;
  type ProfileCard = { user_id: string; display_name: string; avatar_path: string | null };
  const cardOf = new Map(((cards.data ?? []) as ProfileCard[]).map(c => [c.user_id, c]));
  return {
    id: p.id, name: p.experience_name, organizerId: p.organizer_id, state: p.state, cancelReason: p.cancel_reason, groupId: p.group_id, experienceId: p.experience_id,
    ownIdea: p.experience_category === OWN_IDEA_CATEGORY, updatedAt: p.updated_at, repeatRule: p.repeat_rule ?? null, pickId: p.pick_id ?? null,
    current: toRevision(current), revisions: revs.map(toRevision),
    invitees: rows.map(r => ({ userId: r.user_id, name: cardOf.get(r.user_id)?.display_name ?? 'Member',
      avatar: avatarUrl(cardOf.get(r.user_id)?.avatar_path), status: r.status,
      isOrganizer: r.user_id === p.organizer_id, answeredRevision: r.revision }))
      // Organizer first, then by name.
      .sort((a, b) => Number(b.isOrganizer) - Number(a.isOrganizer) || a.name.localeCompare(b.name)),
  };
}

export const RESPOND_ERRORS: Record<string, string> = {
  stale_revision: 'This plan just changed. Check the new details and answer again.',
  answers_locked: 'This plan has started, so answers are closed.',
  plan_cancelled: 'This plan was cancelled.',
  not_invited: 'This plan isn’t available to you.',
  organizer_cannot_decline: 'You’re organizing, so you stay Going.',
};

export class RespondRefused extends Error {
  constructor(public readonly code: string) { super(RESPOND_ERRORS[code]); }
}

/** Answers against the revision the person is looking at; the server refuses a stale one. respond_v2 takes Maybe on
 * every plan (P3-1); the older respond RPC stays for clients that haven't updated. */
export async function respond(planId: string, revision: number, status: 'going' | 'maybe' | 'cant_go') {
  const { error } = await supabase.rpc('respond_v2', { plan_id: planId, revision, status });
  if (!error) {
    // The event log keeps status only for going and cant_go; Maybe goes in value, which it already accepts.
    logEvent('rsvp_saved', status === 'maybe' ? { plan_id: planId, value: 'maybe' } : { plan_id: planId, status });
    return;
  }
  const known = Object.keys(RESPOND_ERRORS).find(code => error.message.includes(code));
  throw known ? new RespondRefused(known) : error;
}

export const planKey = (planId: string) => ['plan', planId] as const;
