// Shapes returned by admin_screen_home and admin_screen_activity (supabase/migrations/20261210000300_admin_screens.sql).
// Both are jsonb, so every field a database column could leave empty is typed as nullable here.

export type Face = { user_id: string; display_name: string; avatar_path: string | null };

export type HomeUpNext = {
  id: string; experience_id: string; experience_name: string;
  start_at: string; end_at: string; time_zone: string | null;
  group_id: string | null; group_name: string; viewer_status: 'going';
  image_url: string | null; going_count: number; awaiting_count: number; going: Face[];
};

export type HomeVoteInput = {
  kind: 'vote'; key: string; id: string; title: string; group_id: string; group_name: string;
  deadline: string; start_at: null; viewer_status: null; action: 'Vote'; href: string;
};
export type HomeAnswerInput = {
  kind: 'answer'; key: string; id: string; title: string; group_id: string | null; group_name: string;
  deadline: null; start_at: string; viewer_status: 'awaiting' | 'needs_reconfirm'; action: 'Answer'; href: string;
};
export type HomeNeedsInput = HomeVoteInput | HomeAnswerInput;

export type HomeGroupState = 'vote_open' | 'plan_confirmed' | 'nothing_planned';

export type HomeGroup = {
  id: string; name: string; role: 'owner' | 'member'; member_count: number; faces: Face[];
  open_pick: { id: string; title: string; deadline: string } | null;
  next_plan: { id: string; name: string; start_at: string } | null;
  state: HomeGroupState;
};

export type HomeOpenPick = { id: string; title: string; group_id: string; group_name: string; deadline: string; viewer_complete: boolean };

export type HomeUpcomingPlan = {
  id: string; experience_name: string; group_id: string | null; group_name: string; state: 'sent' | 'cancelled';
  start_at: string; end_at: string; viewer_status: string | null; going_count: number; awaiting_count: number;
};

export type HomeData = {
  user_id: string; display_name: string | null; generated_at: string;
  up_next: HomeUpNext | null;
  needs_input_count: number; needs_input: HomeNeedsInput[];
  groups: HomeGroup[]; open_picks: HomeOpenPick[]; upcoming_plans: HomeUpcomingPlan[];
};

// ---- Activity -------------------------------------------------------------------------------------

export type ActivityKind =
  | 'plan_sent' | 'material_change' | 'cancellation' | 'organizer_nudge' | 'plan_again'
  | 'pick_opened' | 'pick_closing' | 'pick_result' | 'group_invite';
export type ActivityCategory = 'invites' | 'reminders' | 'updates';

export type ActivityTarget = { plan_id: string | null; pick_id: string | null; round_id: string | null; group_id: string | null };

/** Fields the server only fills in when the user can still open the target (`available` true). */
export type ActivityDetail = {
  group_id: string | null; round_id: string | null; pick_id: string | null; plan_id: string | null;
  group_name: string | null; actor_name: string | null; subject: string | null;
  at_time: string | null; time_zone: string | null; target_state: string | null; my_status: string | null;
};

export type ActivityItem = {
  id: string; kind: string; category: string; created_at: string; read_at: string | null; actor_id: string | null;
  admin_target: ActivityTarget; available: boolean;
} & Partial<ActivityDetail>;

export type ActivityCounts = { all: number; invites: number; reminders: number; updates: number };

export type ActivityData = {
  user_id: string; filter: 'all' | 'invites' | 'reminders';
  unread_count: number; counts: ActivityCounts; unread_counts: ActivityCounts; items: ActivityItem[];
};
