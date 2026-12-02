// Every RPC the dashboard calls lives here, typed against the backend contract. If the SQL differs
// slightly (a field name, a return shape), this is the only file that should need to change.
import { createClient } from '@supabase/supabase-js';
import type { ActivityData, HomeData } from './lib/homeActivityTypes';
import type { AlbumScreen, BucketIdea, BucketIdeaChange, BucketScreen, InterestAnswers, ProfileScreen } from './lib/profileBucketAlbumTypes';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const configError = !url || !anonKey ? 'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in admin/.env (see .env.example).' : null;

// A placeholder URL keeps module load from throwing so the app can show configError instead of a blank page.
export const supabase = createClient(url ?? 'http://localhost:54321', anonKey ?? 'missing', {
  auth: { persistSession: true, detectSessionInUrl: true },
});

export type ExperienceStatus = 'pending' | 'draft' | 'published' | 'hidden' | 'removed';
export type PriceKind = 'exact' | 'estimated' | 'free' | 'unknown';
export type TimingKind = 'fixed' | 'flexible' | 'unknown';
/** Local wall-clock times in America/Chicago, 'YYYY-MM-DDTHH:MM[:SS]'. */
export type Session = { start_local: string; end_local: string };

export type Experience = {
  id: string; name: string; category: string; description: string;
  lat: number | null; lng: number | null; area: string | null; image_url: string | null;
  address: string | null; provider_name: string | null;
  price_kind: PriceKind; price_min: number | null; price_max: number | null;
  timing_kind: TimingKind; sessions: Session[] | null; hours_text: string | null; duration_min: number | null;
  meeting_point: string | null; booking_required: boolean | null; booking_url: string | null;
  source: string; checked_on: string | null; status: ExperienceStatus; version: number;
  origin: 'catalog' | 'local_spot'; added_by: string | null;
};

/** What admin_save_experience accepts. `status` is optional: a create defaults to draft, an update that omits it keeps the current one. */
export type ListingPayload = Omit<Experience, 'id' | 'status' | 'version' | 'origin' | 'added_by'> & { status?: 'draft' | 'published' | 'hidden' };

export type Collection = {
  id: string; name: string; curator_name: string; starts_on: string; ends_on: string; review_on: string;
  item_count: number; experience_ids: string[];
};
export type CollectionInput = { name: string; curator_name: string; starts_on: string; ends_on: string; review_on: string };

export type SubmissionState = 'pending' | 'approved' | 'needs_changes' | 'rejected';
export type AdminSubmission = {
  id: string; kind: 'listing' | 'local_spot'; state: SubmissionState; payload: Record<string, unknown>;
  reason: string | null; experience_id: string | null; author: string | null; created_at: string;
};
/** `version` is what the reporter saw; `current_version` is the listing now, so version < current_version means the report may be stale. */
export type ListingReport = { experience_id: string; experience_name: string; version: number; current_version: number; issue: string; reporter: string | null; created_at: string };
export type RemovalRequest = { experience_id: string; experience_name: string; requested_by: string | null; created_at: string };
export type PublicReview = {
  id: string; experience_id: string; experience_name: string; stars: number; tags: string[] | null;
  comment: string | null; author: string | null; published_at: string; expires_at: string; hidden_at: string | null;
};

export type ListFilters = { search: string; status: ExperienceStatus | ''; placeholder_only: boolean; lim: number; off: number };

/** Postgres/PostgREST error with the parts the UI reads. `details` carries the field map for invalid_listing. */
export class ApiError extends Error {
  constructor(message: string, public code: string | null, public details: string | null) { super(message); this.name = 'ApiError'; }
  get isNotAdmin() { return this.code === '42501'; }
  get isVersionConflict() { return this.code === '40001' || this.message.includes('version_conflict'); }
  get isInvalidListing() { return this.message.includes('invalid_listing'); }
  get isKeyReused() { return this.message.includes('client_key_reused'); }
}

async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new ApiError(error.message, error.code || null, error.details || null);
  return data as T;
}

/** The status RPC returns the new version; accept a bare number or {version} so a small SQL change doesn't break us. */
function versionOf(v: unknown): number {
  if (typeof v === 'number') return v;
  if (v && typeof v === 'object' && 'version' in v && typeof v.version === 'number') return v.version;
  throw new ApiError('Unexpected response from admin_set_experience_status', null, null);
}

export const api = {
  whoami: () => rpc<boolean>('admin_whoami').then(v => v === true),

  listExperiences: (f: ListFilters) =>
    rpc<Experience[]>('admin_list_experiences', { search: f.search || null, status: f.status || null, placeholder_only: f.placeholder_only, lim: f.lim, off: f.off }),
  getExperience: (id: string) => rpc<Experience>('admin_get_experience', { id }),
  saveExperience: (a: { client_key: string; payload: ListingPayload; id?: string; expected_version?: number }) =>
    rpc<{ id: string; version: number }>('admin_save_experience', a),
  setExperienceStatus: (a: { id: string; status: 'draft' | 'published' | 'hidden'; expected_version: number }) =>
    rpc<unknown>('admin_set_experience_status', a).then(versionOf),

  listCollections: () => rpc<Collection[]>('admin_list_collections'),
  saveCollection: (a: CollectionInput & { client_key: string; id?: string }) => rpc<string>('admin_save_collection', a),
  deleteCollection: (id: string) => rpc<unknown>('admin_delete_collection', { id }),
  setCollectionItems: (collection_id: string, experience_ids: string[]) => rpc<unknown>('admin_set_collection_items', { collection_id, experience_ids }),

  listSubmissions: (state: SubmissionState, lim = 50) => rpc<AdminSubmission[]>('admin_list_submissions', { state, lim }),
  listReports: (lim = 50) => rpc<ListingReport[]>('admin_list_listing_reports', { lim }),
  listRemovalRequests: () => rpc<RemovalRequest[]>('admin_list_removal_requests'),
  listPublicReviews: (include_hidden: boolean, lim = 50) => rpc<PublicReview[]>('admin_list_public_reviews', { include_hidden, lim }),

  reviewSubmission: (id: string, decision: 'approve' | 'needs_changes' | 'reject', reason: string) =>
    rpc<unknown>('review_submission', { id, decision, reason: reason.trim() || null }),
  removeLocalSpot: (experience_id: string) => rpc<unknown>('remove_local_spot', { experience_id }),
  hidePublicReview: (review_id: string, reason: string) => rpc<unknown>('hide_public_review', { review_id, reason: reason.trim() || null }),
};

// ---- People, plans, media, demo -------------------------------------------------------------------
// The backend for these is being written in parallel and returns jsonb, so rows are loose records and
// screens read them through lib/json.ts. A renamed key degrades to a blank cell instead of a crash.
export type Row = Record<string, unknown>;
export type PageArgs = { lim: number; off: number };

const list = (name: string, args: Record<string, unknown>) => rpc<Row[] | null>(name, args).then(r => r ?? []);
const one = (name: string, args: Record<string, unknown>) => rpc<Row>(name, args);

export const peopleApi = {
  listUsers: (a: { search: string } & PageArgs) => list('admin_list_users', { search: a.search || null, lim: a.lim, off: a.off }),
  getUser: (id: string) => one('admin_get_user', { id }),
  updateUser: (id: string, display_name: string) => rpc<unknown>('admin_update_user', { id, display_name }),
  setAdmin: (id: string, is_admin: boolean) => rpc<unknown>('admin_set_admin', { id, is_admin }),

  listGroups: (a: { search: string; include_archived: boolean } & PageArgs) =>
    list('admin_list_groups', { search: a.search || null, include_archived: a.include_archived, lim: a.lim, off: a.off }),
  getGroup: (id: string) => one('admin_get_group', { id }),
  updateGroup: (id: string, name: string) => rpc<unknown>('admin_update_group', { id, name }),
  setGroupArchived: (id: string, archived: boolean) => rpc<unknown>('admin_set_group_archived', { id, archived }),
  addGroupMember: (group_id: string, user_id: string, role: string) => rpc<unknown>('admin_add_group_member', { group_id, user_id, role }),
  removeGroupMember: (group_id: string, user_id: string) => rpc<unknown>('admin_remove_group_member', { group_id, user_id }),
  transferGroupOwner: (group_id: string, user_id: string) => rpc<unknown>('admin_transfer_group_owner', { group_id, user_id }),

  listPlans: (a: { group_id: string; state: string } & PageArgs) =>
    list('admin_list_plans', { group_id: a.group_id || null, state: a.state || null, lim: a.lim, off: a.off }),
  getPlan: (id: string) => one('admin_get_plan', { id }),
  cancelPlan: (id: string, reason: string) => rpc<unknown>('admin_cancel_plan', { id, reason }),

  listPicks: (group_id: string) => list('admin_list_picks', { group_id }),
  listAlbumItems: (a: { group_id: string; reported_only: boolean } & PageArgs) =>
    list('admin_list_album_items', { group_id: a.group_id || null, reported_only: a.reported_only, lim: a.lim, off: a.off }),
  removeAlbumItem: (id: string) => rpc<unknown>('admin_remove_album_item', { id }),
  listNotifications: (user_id: string, lim = 50) => list('admin_list_notifications', { user_id: user_id || null, lim }),

  seedDemo: (a: { client_key: string; member_ids: string[]; group_name: string }) => rpc<Row>('admin_seed_demo', a),
  resetDemo: () => rpc<Row>('admin_reset_demo'),
};

// ---- Screens studio --------------------------------------------------------------------------------
// "View as" reads: each returns what one app screen shows for a user, as jsonb. The backend
// (supabase/migrations/20261210000300_admin_screens.sql) is being written in parallel, so results are
// typed loosely until each screen is drawn; `unknown` forces callers through lib/json.ts readers.
export type ActivityFilter = 'all' | 'invites' | 'reminders';

export const screensApi = {
  plan: (plan_id: string) => rpc<Row>('admin_screen_plan', { plan_id }),
  group: (group_id: string, user_id: string) => rpc<{ is_member: boolean; upcoming: Row[] }>('admin_screen_group', { group_id, user_id }),
  home: (a: { user_id: string }) => rpc<HomeData>('admin_screen_home', { user_id: a.user_id }),
  activity: (a: { user_id: string; filter: ActivityFilter; lim: number }) => rpc<ActivityData>('admin_screen_activity', { user_id: a.user_id, filter: a.filter, lim: a.lim }),
  profile: (a: { user_id: string }) => rpc<ProfileScreen>('admin_screen_profile', { user_id: a.user_id }),
  bucket: (a: { user_id: string; group_id: string }) => rpc<BucketScreen>('admin_screen_bucket', { user_id: a.user_id, group_id: a.group_id || null }),
  albumViewer: (plan_id: string, user_id: string) => rpc<
    { status: 'unavailable' | 'cancelled' | 'upcoming' } | { status: 'ready'; can_add: boolean; album: AlbumScreen }
  >('admin_screen_album_viewer', { plan_id, user_id }),
  album: (a: { plan_id: string }) => rpc<AlbumScreen>('admin_screen_album', { plan_id: a.plan_id }),

  // Edit-through writes. Creates carry a client_key so a retry never duplicates (rule 3).
  addActivityItem: (a: { client_key: string; recipient_id: string; kind: string; plan_id: string | null; group_id: string | null; pick_id: string | null; actor_id: string | null }) =>
    rpc<string>('admin_add_activity_item', a),
  deleteActivityItem: (id: string) => rpc<null>('admin_delete_activity_item', { id }),
  setActivityRead: (a: { user_id: string; read: boolean }) => rpc<number>('admin_set_activity_read', { user_id: a.user_id, read: a.read }),
  setBucketIdea: (change: BucketIdeaChange) => rpc<BucketIdea>('admin_set_bucket_idea', change),
  setRsvp: (change: { user_id: string; plan_id: string; revision: number; status: 'going' | 'maybe' | 'cant_go' }) =>
    rpc<Row>('admin_set_rsvp', change),
  setUserInterests: (a: { user_id: string; answers: InterestAnswers }) => rpc<null>('admin_set_user_interests', { user_id: a.user_id, answers: a.answers }),
};
