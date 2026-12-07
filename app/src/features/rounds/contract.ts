// PLAN-1a (TEC-161): wire contract for v2 planning rounds. Shapes follow the handoff's "Shared application types";
// the request types mirror the SQL parameter names exactly, so `supabase.rpc(name, args)` takes them as they are.
// Existing modules keep their own Plan, PickDetail, RsvpStatus and AvailabilityAnswer; adapt at feature entry points.
// Never read a legacy `awaiting` as Maybe.

export const ROUND_CONTRACT_VERSION = 2;

export type Id = string;
/** RFC 3339 UTC instant, always written by the server as `YYYY-MM-DDTHH:MM:SSZ`. */
export type Instant = string;
/** ISO calendar date in the round's zone, `YYYY-MM-DD`. */
export type LocalDate = string;

export type Stage = 'collecting' | 'shortlisting' | 'voting' | 'confirmed' | 'no_votes' | 'cancelled';
/** Stages that hold the group's one active round. */
export const ACTIVE_STAGES: readonly Stage[] = ['collecting', 'shortlisting', 'voting'];

export type Interval = { start_at: Instant; end_at: Instant };
export type OverlapWindow = Interval & { free: number; eligible: number };
export type OverlapCell = Interval & { free: number; busy: number; unknown: number };
export type OverlapView = {
  /** Hourly half-open cells [start_at, end_at) in time order. free + busy + unknown = eligible in every cell. */
  cells: OverlapCell[];
  /** Most members free for the whole window, earliest start on ties. null when no window has anyone free for all of it;
   * tell "nobody answered" (responded = 0) from "no shared time" (responded > 0) with `responded`. */
  best: OverlapWindow | null;
  /** The previewed or committed selection, counted the same way. Independent of best; both can name one interval. */
  selected: OverlapWindow | null;
  eligible: number;
  responded: number;
  overlap_version: number;
};

export type RoundBallot = { activity_ids: Id[]; time_id: Id; ballot_version: number };
export type Reply = 'going' | 'maybe' | 'cant_go' | 'awaiting' | 'needs_reconfirm';
export type CountsV2 = Record<Reply, number>;
export type CloseResult =
  | { outcome: 'confirmed'; plan_id: Id; winner: { experience_id: Id; time_id: Id }; tie_reason: string }
  | { outcome: 'no_votes'; plan_id: null; winner: null; tie_reason: null };
export type CommandError = { code: RoundErrorCode | string; field?: string; retryable: boolean; current_version?: number };

/** `quiz`: Help us decide. `find_time`: own idea, the group marks availability. `fixed`: own idea at a set time; it
 * bypasses quiz and availability and is refused with mode_not_supported until confirmation (PLAN-6) exists. */
export type RoundMode = 'quiz' | 'find_time' | 'fixed';
export type RepeatRule = 'weekly' | 'every_2_weeks' | 'monthly';
export type QuizValue = 'yes' | 'maybe' | 'no';
export type AvailabilityStatus = 'free' | 'busy';
export type AvailabilitySource = 'manual' | 'calendar';

/** Named refusals raised by the round RPCs (PostgREST `message`). `current_version` arrives in `details`. */
export type RoundErrorCode =
  | 'v2_rounds_disabled' | 'client_key_required' | 'client_key_reused' | 'not_a_member' | 'group_archived'
  | 'active_round_exists' | 'invalid_mode' | 'mode_not_supported' | 'invalid_title' | 'invalid_description'
  | 'invalid_activities' | 'experience_not_found' | 'invalid_date_range' | 'invalid_time_zone' | 'invalid_duration'
  | 'invalid_day_hours' | 'invalid_deadline' | 'invalid_repeat_rule'
  | 'round_not_found' | 'not_collecting' | 'collection_closed' | 'stale_answer'
  | 'invalid_answers' | 'activity_not_in_round' | 'quiz_incomplete'
  | 'invalid_changes' | 'too_many_changes' | 'slot_not_in_round' | 'invalid_source' | 'calendar_share_off' | 'calendar_off_for_round'
  | 'invalid_window' | 'not_organizer' | 'selection_closed' | 'stale_round'
  | 'window_not_found' | 'invalid_filters' | 'invalid_cursor' | 'invalid_limit' | 'shortlist_closed' | 'invalid_shortlist'
  | 'not_compatible' | 'shortlist_full' | 'invalid_shortlist_size' | 'shortlist_incompatible' | 'vote_deadline_passed'
  | 'open_pick_exists'
  | 'mutation_id_required' | 'voting_closed' | 'invalid_ballot' | 'activity_not_in_vote' | 'time_not_in_vote'
  | 'incompatible_choice' | 'stale_ballot' | 'too_many_times' | 'not_voting' | 'round_ballot_required'
  | 'invalid_status' | 'not_invited' | 'plan_cancelled' | 'answers_locked' | 'stale_revision'
  | 'organizer_cannot_decline' | 'maybe_not_supported';

export const ROUND_LIMITS = {
  maxDays: 14,
  maxActivities: 10,
  maxQuizAnswers: 50,
  maxAvailabilityChanges: 400,
  minDurationMin: 60,
  maxDurationMin: 720,
  defaultDurationMin: 240,
  defaultDayStartHour: 10,
  defaultDayEndHour: 22,
  minShortlist: 2,
  maxShortlist: 5,
  defaultSuggestionPage: 20,
  maxSuggestionPage: 50,
  maxBallotActivities: 5,
  maxTimeCandidates: 10,
} as const;

/** rpc('start_round'). Same key and same request returns the original round; same key, different request fails. */
export type StartRoundArgs = {
  client_key: Id;
  group_id: Id;
  mode: RoundMode;
  title: string;
  description: string | null;
  experience_ids: Id[];
  start_date: LocalDate;
  end_date: LocalDate;
  duration_min: number;
  time_zone: string;
  collect_by: Instant;
  vote_by: Instant;
  repeat_rule: RepeatRule | null;
  /** Hours of each local day that get cells, [start, end). Default 10 and 22, the 10 AM to 10 PM grid. */
  day_start_hour?: number;
  day_end_hour?: number;
  /** Sent only as false: nobody's calendar is used for this round (decision PL5). Left out means true. */
  use_calendars?: boolean;
};
export type StartRoundResult = { round_id: Id; stage: Stage; version: number; contract_version: number };

/** rpc('put_round_quiz'). value null clears that answer. complete needs every activity answered. */
export type PutRoundQuizArgs = {
  round_id: Id;
  answers: { experience_id: Id; value: QuizValue | null }[];
  complete: boolean;
  expected_answer_version: number;
};
/** completed and eligible are group totals; submitted says whether the caller has finished. */
export type PutRoundQuizResult = { answer_version: number; completed: number; eligible: number; submitted: boolean };

/** rpc('put_round_availability'). All or nothing. status null clears; a calendar change never overwrites a manual one. */
export type PutRoundAvailabilityArgs = {
  round_id: Id;
  changes: { slot_id: Id; status: AvailabilityStatus | null; source: AvailabilitySource }[];
  expected_answer_version: number;
  /** Resending the same mutation_id after a lost reply returns the current versions without applying anything. */
  mutation_id: Id;
};
export type PutRoundAvailabilityResult = { answer_version: number; updated: number; overlap_version: number };

/** rpc('get_round_overlap'). A preview window counts a grid range without committing it. */
export type GetRoundOverlapArgs = { round_id: Id; preview_start?: Instant | null; preview_end?: Instant | null };
export type GetRoundOverlapResult = OverlapView;

/** Table rows readable through PostgREST (RLS decides). Private answers are visible to their owner only. */
export type PlanningRoundRow = {
  id: Id; group_id: Id; organizer_id: Id; contract_version: number; mode: RoundMode; title: string; description: string | null;
  start_date: LocalDate; end_date: LocalDate; time_zone: string; duration_min: number; day_start_hour: number; day_end_hour: number;
  collect_by: Instant; vote_by: Instant; repeat_rule: RepeatRule | null; stage: Stage; version: number; overlap_version: number;
  selected_start_at: Instant | null; selected_end_at: Instant | null; selected_window_id: Id | null; pick_id: Id | null; plan_id: Id | null; created_at: Instant;
  vote_client_key?: Id | null; vote_opened_at?: Instant | null; vote_rules_version?: number | null;
  totals_version?: number; closed_at?: Instant | null; close_result?: CloseRoundVoteResult | null;
  replaced_by?: Id | null; cancelled_at?: Instant | null;
  /** false when the round skips calendars (decision PL5). */
  use_calendars?: boolean;
};
/** rpc('select_round_window'). Organizer only, while collecting or shortlisting. The window must be duration_min long
 * and made of the round's own cells (invalid_window). expected_version is the round `version`; a mismatch fails with
 * stale_round and the current version in `details`. Re-committing the committed window returns it at any version.
 * Committing moves the round to shortlisting. Answer changes never move the committed window; they only change its count. */
export type SelectRoundWindowArgs = { round_id: Id; start_at: Instant; end_at: Instant; expected_version: number };
/** window_id is stable per interval: committing the same interval again returns the same id. selected is counted now. */
export type SelectRoundWindowResult = { window_id: Id; round_version: number; selected: OverlapWindow };

export type RoundWindowRow = { id: Id; round_id: Id; start_at: Instant; end_at: Instant; created_by: Id; created_at: Instant };
export type RoundSlotRow = { id: Id; round_id: Id; start_at: Instant; end_at: Instant };

/** The discovery filters, applied on the server. Omitted keys mean any; include_unknown_prices defaults to true. */
export type SuggestionFilters = {
  /** event: catalog listing with set sessions; place: catalog listing with open hours; experience: Community local spot. */
  kind?: 'all' | ListingKind;
  activity?: string;
  price?: 'any' | 'free' | 'under25' | 'under50';
  include_unknown_prices?: boolean;
};
/** rpc('list_round_suggestions'). Any active round member. window_id is one of this round's committed windows. Only
 * listings that fit the window come back: a fixed listing with a session wholly inside it, or a flexible one open on
 * every local day it touches and no longer than it. Unknown timing never fits. The group budget floor (N5) applies.
 * Order: the round's own activities, then match_pct (null last), then name (decision PL1). */
export type ListRoundSuggestionsArgs = {
  round_id: Id;
  window_id: Id;
  filters?: SuggestionFilters;
  /** The previous page's next_cursor; null for the first page. */
  cursor?: string | null;
  /** 1 to 50, default 20. */
  limit?: number;
};
export type ListingKind = 'event' | 'place' | 'experience';
/** One suggestion (decision PL1). */
export type RoundSuggestion = {
  experience_id: Id; name: string; category: string; kind: ListingKind; area: string | null; image_url: string | null;
  /** Map position, for miles from the device; null when the listing has none. */
  lat: number | null; lng: number | null;
  /** 0 to 100: the mean of eligible members' quiz answers on it, else their interests in its category. null when fewer
   * than 3 members have either, so a card never reveals one person's private interests. */
  match_pct: number | null;
  price_kind: 'exact' | 'estimated' | 'free' | 'unknown'; price_min: number | null; price_max: number | null;
  timing_kind: 'fixed' | 'flexible'; duration_min: number | null;
  /** For a fixed listing, the earliest session inside the window; null for flexible. */
  session: Interval | null;
  /** One of the activities the round started with. */
  in_round: boolean;
  /** On the shortlist (Added to vote). */
  selected: boolean;
};
export type ListRoundSuggestionsResult = {
  items: RoundSuggestion[];
  next_cursor: string | null;
  window: Interval & { window_id: Id };
  /** The round version to pass as expected_version to set_round_shortlist and open_round_vote. */
  version: number;
};

/** rpc('set_round_shortlist'). Organizer only, while shortlisting. Adding needs a published listing that fits the
 * committed window and passes the budget floor (not_compatible), and at most 5 (shortlist_full). Asking for the state it
 * is already in returns the shortlist at any version; a change with an old version fails with stale_round. */
export type SetRoundShortlistArgs = { round_id: Id; experience_id: Id; selected: boolean; expected_version: number };
export type SetRoundShortlistResult = { experience_ids: Id[]; version: number };

/** rpc('open_round_vote'). Organizer only. Needs 2 to 5 shortlisted activities that all still fit the committed window
 * (invalid_shortlist_size, shortlist_incompatible), a vote_by still ahead and no other open pick in the group. Freezes
 * the shortlist, adds the window as time candidate 1, links a pick and moves the round to voting. Same client_key
 * returns the original result. */
export type OpenRoundVoteArgs = { round_id: Id; expected_version: number; client_key: Id };
export type OpenRoundVoteResult = { pick_id: Id; stage: Stage; version: number };

export type RoundShortlistRow = {
  round_id: Id; experience_id: Id; position: number; option_id: Id | null; added_by: Id | null; added_at: Instant;
};
export type RoundTimeCandidateRow = {
  id: Id; round_id: Id; window_id: Id | null; start_at: Instant; end_at: Instant; ordinal: number; created_by: Id | null;
  created_at: Instant; client_key?: Id | null;
};

export type RoundTimePairRow = { round_id: Id; time_id: Id; experience_id: Id };
/** The caller's own ballot. RLS returns no one else's. */
export type RoundBallotRow = {
  round_id: Id; user_id: Id; time_id: Id; ballot_version: number; last_mutation_id: Id; submitted_at: Instant;
};
export type RoundBallotActivityRow = { round_id: Id; user_id: Id; experience_id: Id };

/** rpc('submit_round_ballot'). Replaces the caller's ballot: 1 to 5 shortlisted activities and one time that fits at
 * least one of them (incompatible_choice). expected_ballot_version is 0 before the first submit; a mismatch fails with
 * stale_ballot and the current version in `details`. Resending the same mutation_id returns the stored result, even
 * after the cutoff. After the cutoff or the close a change fails with voting_closed. */
export type SubmitRoundBallotArgs = {
  round_id: Id; activity_ids: Id[]; time_id: Id; expected_ballot_version: number; mutation_id: Id;
};
export type SubmitRoundBallotResult = { ballot_version: number; submitted_at: Instant; totals_version: number };

/** rpc('propose_round_time'). Any active voter while voting. duration_min long, made of the round's cells, still ahead,
 * and fitting at least one shortlisted activity (not_compatible). An interval already offered returns its id. */
export type ProposeRoundTimeArgs = { round_id: Id; start_at: Instant; end_at: Instant; client_key: Id };
export type ProposeRoundTimeResult = { time_id: Id; ordinal: number; version: number };

/** rpc('get_round_vote'). Counts only; never who chose what. */
export type GetRoundVoteArgs = { round_id: Id };
export type GetRoundVoteResult = {
  stage: Stage;
  vote_by: Instant;
  eligible: number;
  voted: number;
  pending_reminders?: number;
  /** voter_ids: the members who approved the activity, earliest ballot first (decision PL2). */
  activities: { experience_id: Id; approvals: number; voter_ids: Id[] }[];
  /** votes stay a count. free_count: eligible members free for the whole time, null when it isn't whole hour cells.
   * sessions: for each fixed listing paired with the time, its session inside it. */
  times: (Interval & { time_id: Id; ordinal: number; experience_ids: Id[]; votes: number; free_count: number | null;
    partial_free_count?: number | null;
    sessions: (Interval & { experience_id: Id })[] })[];
  totals_version: number;
  version: number;
  result: CloseRoundVoteResult | null;
  /** The round restart_round made from this one, if any. */
  replaced_by: Id | null;
};

/** rpc('remind_recipients'). Shared reminder contract; kind 'round_vote' (context_id is a round) is the only one so far
 * (unsupported_kind). Organizer only, while voting. Exactly one of recipient_ids and all_pending (invalid_recipients).
 * Pending: eligible members without a ballot, never the caller. Each person at most once per 3 hours per vote. The same
 * client_key returns the first call's sent_count. */
export type RemindRecipientsArgs = {
  context_id: Id; kind: 'round_vote'; client_key: Id; recipient_ids?: Id[] | null; all_pending?: boolean;
};
export type RemindRecipientsResult = { sent_count: number; skipped_count: number };

/** rpc('restart_round'). Organizer only, from no_votes (not_restartable). A new round in shortlisting with the same
 * members, answers, committed time and shortlist; its vote_by keeps the last vote's length and ends before the time
 * starts (window_passed under an hour). Same client_key returns the same round; another key gets already_restarted. */
export type RestartRoundArgs = { round_id: Id; client_key: Id };
export type RestartRoundResult = { round_id: Id; stage: Stage; version: number };

/** rpc('cancel_round'). Organizer only, from collecting, shortlisting or no_votes (not_cancellable). Repeating it
 * returns the same state; a restarted round is refused (already_restarted). */
export type CancelRoundArgs = { round_id: Id };
export type CancelRoundResult = { stage: Stage; version: number };

/** Why the winner beat the runner-up: more approvals, an earlier compatible start, or shortlist order. */
export type TieReason = 'most_approvals' | 'earliest_start' | 'insertion_order';
/** rpc('close_round_vote'). The organizer any time while voting; any active member after vote_by. A repeated or racing
 * close returns the same frozen result. confirmed creates exactly one sent plan with RSVPs. */
export type CloseRoundVoteArgs = { round_id: Id };
export type CloseRoundVoteResult =
  | {
      outcome: 'confirmed'; plan_id: Id; winner: { experience_id: Id; time_id: Id }; tie_reason: TieReason;
      counts: { ballots: number; eligible: number; approvals: number; time_votes: number }; rules_version: 2;
    }
  | {
      outcome: 'no_votes'; plan_id: null; winner: null; tie_reason: null;
      counts: { ballots: number; eligible: number }; rules_version: 2;
    };

/** rpc('respond_v2'). Maybe only on a plan a round created (maybe_not_supported); the organizer stays Going. A stale
 * revision fails with stale_revision and the current revision in `details`; refetch before answering again. */
export type RespondV2Args = { plan_id: Id; revision: number; status: 'going' | 'maybe' | 'cant_go' };
export type RespondV2Result = { revision: number; counts: CountsV2 };
