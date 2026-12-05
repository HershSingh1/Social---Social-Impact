// Result shapes of admin_screen_profile, admin_screen_bucket and admin_screen_album
// (supabase/migrations/20261210000300_admin_screens.sql). All three are jsonb, so every key is spelled out here once
// and the screens read them as typed values.

export type InterestAnswer = 'yes' | 'maybe' | 'no';
/** A user's interests as the edit form holds them: category -> answer. A category with no answer is absent. */
export type InterestAnswers = Record<string, InterestAnswer>;

export type ProfileStats = { plans_done: number; places_visited: number; groups: number; plans_organized: number };

export type ProfileScreen = {
  id: string;
  display_name: string | null;
  username: string | null;
  city: string | null;
  age: number | null;
  /** A storage path. The admin never loads it, so the avatar is drawn as initials. */
  avatar_path: string | null;
  interests: { category: string; answer: InterestAnswer }[];
  interest_vocabulary: string[];
  stats: ProfileStats;
  level: number;
  level_floors: number[];
  bucket: { group_items: number; personal_saves: number };
};

export type BucketIdea = {
  id: string;
  experience_id: string | null;
  title: string;
  cost_cents: number | null;
  progress_done: number | null;
  progress_total: number | null;
  ends_on: string | null;
  expired: boolean;
  done_at: string | null;
  version: number;
};

export type BucketIdeaChange = {
  user_id: string;
  group_id: string | null;
  client_key: string;
  title?: string;
  experience_id?: string;
  cost_cents?: number;
  progress_done?: number;
  progress_total?: number;
  ends_on?: string;
  idea_id?: string;
  expected_version?: number;
  done?: true;
};

export type BucketGroupItem = {
  experience_id: string; name: string; category: string; want_count: number; wanted_by_user: boolean;
  added_by: { user_id: string; display_name: string | null }[];
};
export type BucketPersonalItem = { experience_id: string; name: string; category: string; group_id: string; group_name: string };
export type BucketSavedItem = { experience_id: string; name: string; category: string };

export type BucketGroupScreen = {
  scope: 'group'; user_id: string; group: { id: string; name: string }; is_member: boolean;
  ideas: BucketIdea[]; items: BucketGroupItem[]; total_items: number; total_wants: number;
};
export type BucketPersonalScreen = {
  scope: 'personal'; user_id: string; ideas: BucketIdea[]; items: BucketPersonalItem[]; saved: BucketSavedItem[]; total_items: number; total_saved: number;
};
export type BucketScreen = BucketGroupScreen | BucketPersonalScreen;

export type AlbumReport = { user_id: string; display_name: string | null; created_at: string };
export type AlbumItem = {
  id: string; kind: 'photo' | 'note'; audience: 'plan' | 'group'; uploader_id: string; uploader_name: string | null;
  has_note: boolean; created_at: string; report_count: number; reports: AlbumReport[];
};

export type AlbumScreen = {
  plan: { id: string; experience_name: string | null; state: string; group_id: string | null; group_name: string | null; start_at: string | null; end_at: string | null };
  outing: { organizer_status: string | null; going_count: number; attended_yes: number; attended_no: number };
  counts: { items: number; photos: number; notes: number; shared_to_group: number; reported_items: number; total_reports: number };
  items: AlbumItem[];
};
