-- Admin "Screens studio" backend: for any chosen user, what each app tab would show, and demo controls.
-- Same rules as 20261210000100_admin_content.sql and 20261210000200_admin_people.sql: every function is an RPC that
-- refuses non-admins with not_reviewer (42501) through private.require_admin(), runs as the owner, and every write
-- logs one row with private.admin_log. The log holds ids and field names only (rule 8). Missing rows are P0002
-- *_not_found; refusals are P0001; interests keep set_interests' 22023 validation codes.
--
-- Reads ("view as"). An admin is not the viewer, so the RLS helpers that read auth.uid() cannot be used. Each read
-- applies the same rule the user's own client gets and says where it comes from:
--   Home      app/src/features/home/home.ts, plans/hub.ts, groups/overview.ts. A plan is readable when the viewer
--             organizes it or holds a live RSVP on a sent or cancelled plan (can_read_plan); a pick when the viewer is
--             an active member of its group (is_group_member). A group name shows only to active members.
--   Activity  list_activity, through private.activity_available, so an item whose target the user lost reads as
--             available false exactly as it does on their phone.
--   Profile   there is no profile_summary RPC and no approved level thresholds yet (handoff U1), so stats are what the
--             handoff says they derive from: confirmed attendance (attendance = yes on a plan that was not cancelled)
--             and distinct places. level stays null until thresholds exist.
-- Never returned: invite codes, push tokens, budget values, plan notes, album notes, storage paths (rule 8).
--
-- Not built: admin_set_rsvp. respond() and respond_v2() answer as the caller, with a revision check, a start-time lock,
-- an organizer rule and a Maybe that only a round's plan may take, and TEC-167..183 are still changing them. A copy
-- here would drift. Nothing below writes a round_* table.
begin;

-- ---------------------------------------------------------------- Helpers

create function private.admin_user_exists(uid uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if uid is null or not exists (select 1 from public.profiles p where p.id = uid) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;
end $$;
revoke all on function private.admin_user_exists(uuid) from public, anon, authenticated;

-- The plans on the Plans hub for this viewer: what plans/usePlansHub.ts selects through RLS (sent and cancelled
-- plans the viewer organizes or holds a live RSVP on), with their current revision and the viewer's own answer.
-- group_name is null when the viewer is no longer an active member, where the app shows "No group".
create function private.admin_hub_plans(viewer uuid)
returns table (id uuid, group_id uuid, experience_id uuid, experience_name text, state text,
  start_at timestamptz, end_at timestamptz, time_zone text, group_name text, viewer_status text)
language sql stable set search_path = '' as $$
  select pl.id, pl.group_id, pl.experience_id, pl.experience_name, pl.state, v.start_at, v.end_at, v.time_zone,
    g.name, s.status
  from public.plans pl
  join public.plan_revisions v on v.plan_id = pl.id and v.revision = pl.current_revision
  left join public.group_members gm on gm.group_id = pl.group_id and gm.user_id = viewer
    and gm.removed_at is null and not gm.blocked
  left join public.groups g on g.id = gm.group_id
  left join public.rsvps s on s.plan_id = pl.id and s.user_id = viewer and s.removed_at is null
  where pl.state in ('sent', 'cancelled') and (pl.organizer_id = viewer or s.user_id is not null)
$$;
revoke all on function private.admin_hub_plans(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- Home

-- What the Home tab reads for this user. Keys:
--   user_id, display_name, generated_at
--   up_next          the one plan on the Up next card, or null: sent, not ended, the user said going, soonest start.
--   needs_input      "Needs your input" rows: open votes the user has not finished (soonest deadline first), then plans
--                    waiting on their RSVP (needs_reconfirm before awaiting, then soonest start).
--   needs_input_count
--   groups           "Your groups", by name: active memberships in groups that are not archived.
--   open_picks       every open pick in the user's groups, unfinished first (the Plans hub's vote rows).
--   upcoming_plans   the Plans hub's Upcoming section: plans not ended and not waiting on an answer, soonest first
--                    (cancelled ones included, state says so). At most 50.
create function public.admin_screen_home(user_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  vid uuid := admin_screen_home.user_id;
  dn text;
  up jsonb;
  votes jsonb;
  answers jsonb;
  grp jsonb;
  picks jsonb;
  upc jsonb;
begin
  perform private.require_admin();
  select p.display_name into dn from public.profiles p where p.id = vid;
  if not found then raise exception 'user_not_found' using errcode = 'P0002'; end if;

  select jsonb_build_object(
    'id', h.id, 'experience_id', h.experience_id, 'experience_name', h.experience_name,
    'start_at', h.start_at, 'end_at', h.end_at, 'time_zone', h.time_zone,
    'group_id', h.group_id, 'group_name', coalesce(h.group_name, 'No group'), 'viewer_status', h.viewer_status,
    'image_url', (select e.image_url from public.experiences e where e.id = h.experience_id and e.status = 'published'),
    'going_count', (select count(*) from public.rsvps r where r.plan_id = h.id and r.status = 'going' and r.removed_at is null),
    'awaiting_count', (select count(*) from public.rsvps r where r.plan_id = h.id and r.status = 'awaiting' and r.removed_at is null),
    'going', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', x.uid, 'display_name', coalesce(pp.display_name, 'Member'),
        'avatar_path', pp.avatar_path) order by x.uid)
      from (select r.user_id as uid from public.rsvps r
            where r.plan_id = h.id and r.status = 'going' and r.removed_at is null order by r.user_id limit 4) x
      left join public.profiles pp on pp.id = x.uid), '[]'::jsonb))
  into up
  from private.admin_hub_plans(vid) h
  where h.state = 'sent' and h.viewer_status = 'going' and h.end_at > now()
  order by h.start_at, h.id limit 1;

  select coalesce(jsonb_agg(jsonb_build_object(
      'kind', 'vote', 'key', 'pick-' || pk.id, 'id', pk.id, 'title', pk.title, 'group_id', pk.group_id,
      'group_name', g.name, 'deadline', pk.deadline, 'start_at', null, 'viewer_status', null,
      'action', 'Vote', 'href', '/pick/' || pk.id) order by pk.deadline, pk.id), '[]'::jsonb)
  into votes
  from public.picks pk
  join public.group_members gm on gm.group_id = pk.group_id and gm.user_id = vid and gm.removed_at is null and not gm.blocked
  join public.groups g on g.id = pk.group_id
  left join public.pick_voter_status vs on vs.pick_id = pk.id and vs.user_id = vid
  where pk.state = 'open' and not coalesce(vs.complete, false);

  select coalesce(jsonb_agg(jsonb_build_object(
      'kind', 'answer', 'key', 'plan-' || h.id, 'id', h.id, 'title', h.experience_name, 'group_id', h.group_id,
      'group_name', coalesce(h.group_name, 'No group'), 'deadline', null, 'start_at', h.start_at,
      'viewer_status', h.viewer_status, 'action', 'Answer', 'href', '/plan/' || h.id)
      order by case h.viewer_status when 'needs_reconfirm' then 0 else 1 end, h.start_at, h.id), '[]'::jsonb)
  into answers
  from private.admin_hub_plans(vid) h
  where h.state = 'sent' and h.end_at > now() and h.viewer_status in ('needs_reconfirm', 'awaiting');

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', g.id, 'name', g.name, 'role', gm.role,
      'member_count', (select count(*) from public.group_members m
                       where m.group_id = g.id and m.removed_at is null and not m.blocked),
      'faces', coalesce((
        select jsonb_agg(jsonb_build_object('user_id', f.uid, 'display_name', coalesce(pp.display_name, 'Member'),
          'avatar_path', pp.avatar_path) order by f.joined_at, f.uid)
        from (select m.user_id as uid, m.joined_at from public.group_members m
              where m.group_id = g.id and m.removed_at is null and not m.blocked
              order by m.joined_at, m.user_id limit 4) f
        left join public.profiles pp on pp.id = f.uid), '[]'::jsonb),
      'open_pick', case when op.id is null then null
        else jsonb_build_object('id', op.id, 'title', op.title, 'deadline', op.deadline) end,
      'next_plan', case when np.id is null then null
        else jsonb_build_object('id', np.id, 'name', np.experience_name, 'start_at', np.start_at) end,
      'state', case when op.id is not null then 'vote_open' when np.id is not null then 'plan_confirmed'
                    else 'nothing_planned' end
    ) order by g.name, g.id), '[]'::jsonb)
  into grp
  from public.group_members gm
  join public.groups g on g.id = gm.group_id and g.archived_at is null
  left join lateral (select pk.id, pk.title, pk.deadline from public.picks pk
                     where pk.group_id = g.id and pk.state = 'open' order by pk.created_at, pk.id limit 1) op on true
  left join lateral (select h.id, h.experience_name, h.start_at from private.admin_hub_plans(vid) h
                     where h.group_id = g.id and h.state = 'sent' and h.start_at > now()
                     order by h.start_at, h.id limit 1) np on true
  where gm.user_id = vid and gm.removed_at is null and not gm.blocked;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', pk.id, 'title', pk.title, 'group_id', pk.group_id, 'group_name', g.name, 'deadline', pk.deadline,
      'viewer_complete', coalesce(vs.complete, false))
      order by coalesce(vs.complete, false), pk.deadline, pk.id), '[]'::jsonb)
  into picks
  from public.picks pk
  join public.group_members gm on gm.group_id = pk.group_id and gm.user_id = vid and gm.removed_at is null and not gm.blocked
  join public.groups g on g.id = pk.group_id
  left join public.pick_voter_status vs on vs.pick_id = pk.id and vs.user_id = vid
  where pk.state = 'open';

  select coalesce(jsonb_agg(x.j order by x.start_at, x.id), '[]'::jsonb) into upc from (
    select h.id, h.start_at, jsonb_build_object(
      'id', h.id, 'experience_name', h.experience_name, 'group_id', h.group_id,
      'group_name', coalesce(h.group_name, 'No group'), 'state', h.state, 'start_at', h.start_at, 'end_at', h.end_at,
      'viewer_status', h.viewer_status,
      'going_count', (select count(*) from public.rsvps r where r.plan_id = h.id and r.status = 'going' and r.removed_at is null),
      'awaiting_count', (select count(*) from public.rsvps r where r.plan_id = h.id and r.status = 'awaiting' and r.removed_at is null)
    ) as j
    from private.admin_hub_plans(vid) h
    where h.end_at > now()
      and not (h.state = 'sent' and h.viewer_status in ('needs_reconfirm', 'awaiting'))
    order by h.start_at, h.id limit 50) x;

  return jsonb_build_object(
    'user_id', vid, 'display_name', dn, 'generated_at', now(),
    'up_next', up,
    'needs_input', votes || answers,
    'needs_input_count', jsonb_array_length(votes) + jsonb_array_length(answers),
    'groups', grp, 'open_picks', picks, 'upcoming_plans', upc);
end $$;

-- ---------------------------------------------------------------- Activity

-- The user's Activity feed as list_activity renders it, newest first, without a cursor. Keys:
--   user_id, filter, unread_count (every segment, like list_activity)
--   counts / unread_counts   {all, invites, reminders, updates}
--   items   each: id, kind, category, created_at, read_at, available, actor_id, admin_target {plan_id, pick_id,
--           round_id, group_id} (always present, even when the user can no longer open it), and when available the
--           list_activity fields: group_id, round_id, pick_id, plan_id, group_name, actor_name, subject, at_time,
--           time_zone, target_state, my_status.
-- filter is all, invites or reminders (list_activity's three); lim is clamped to 1..100.
create function public.admin_screen_activity(user_id uuid, filter text default 'all', lim integer default 30)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  vid uuid := admin_screen_activity.user_id;
  n integer := greatest(1, least(coalesce(admin_screen_activity.lim, 30), 100));
  items jsonb;
begin
  perform private.require_admin();
  if admin_screen_activity.filter is null or admin_screen_activity.filter <> all (array['all', 'invites', 'reminders']) then
    raise exception 'invalid_filter' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = vid) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;

  with page as (
    select a.* from public.activity_items a
    where a.recipient_id = vid and (admin_screen_activity.filter = 'all' or a.category = admin_screen_activity.filter)
    order by a.created_at desc, a.id desc
    limit n
  ), shaped as (
    select p.id, p.created_at, private.activity_available(p, vid) as ok,
      jsonb_build_object('id', p.id, 'kind', p.kind, 'category', p.category,
        'created_at', p.created_at, 'read_at', p.read_at, 'actor_id', p.actor_id,
        'admin_target', jsonb_build_object('plan_id', p.plan_id, 'pick_id', p.pick_id, 'round_id', p.round_id,
          'group_id', p.group_id)) as base,
      p.group_id, p.round_id, p.pick_id, p.plan_id, p.actor_id
    from page p
  )
  select coalesce(jsonb_agg(
      case when s.ok then s.base || jsonb_build_object(
        'available', true,
        'group_id', s.group_id, 'round_id', s.round_id, 'pick_id', s.pick_id, 'plan_id', s.plan_id,
        'group_name', g.name,
        'actor_name', actor.display_name,
        'subject', coalesce(pl.experience_name, pk.title, rd.title),
        'at_time', coalesce(cur.start_at, pk.deadline),
        'time_zone', cur.time_zone,
        'target_state', coalesce(pl.state, pk.state, rd.stage),
        'my_status', case when s.plan_id is not null then me.status
                          when s.pick_id is not null then case when coalesce(v.complete, false) then 'voted' else 'not_voted' end
                     end)
      else s.base || jsonb_build_object('available', false) end
      order by s.created_at desc, s.id desc), '[]'::jsonb)
  into items
  from shaped s
  left join public.groups g on g.id = s.group_id and s.ok
  left join public.profiles actor on actor.id = s.actor_id and s.ok
  left join public.plans pl on pl.id = s.plan_id and s.ok
  left join public.plan_revisions cur on cur.plan_id = pl.id and cur.revision = pl.current_revision
  left join public.rsvps me on me.plan_id = pl.id and me.user_id = vid
  left join public.picks pk on pk.id = s.pick_id and s.ok
  left join public.pick_voter_status v on v.pick_id = pk.id and v.user_id = vid
  left join public.planning_rounds rd on rd.id = s.round_id and s.ok;

  return jsonb_build_object(
    'user_id', vid, 'filter', admin_screen_activity.filter, 'items', items,
    'unread_count', (select count(*) from public.activity_items a where a.recipient_id = vid and a.read_at is null),
    'counts', jsonb_build_object(
      'all', (select count(*) from public.activity_items a where a.recipient_id = vid),
      'invites', (select count(*) from public.activity_items a where a.recipient_id = vid and a.category = 'invites'),
      'reminders', (select count(*) from public.activity_items a where a.recipient_id = vid and a.category = 'reminders'),
      'updates', (select count(*) from public.activity_items a where a.recipient_id = vid and a.category = 'updates')),
    'unread_counts', jsonb_build_object(
      'all', (select count(*) from public.activity_items a where a.recipient_id = vid and a.read_at is null),
      'invites', (select count(*) from public.activity_items a where a.recipient_id = vid and a.read_at is null and a.category = 'invites'),
      'reminders', (select count(*) from public.activity_items a where a.recipient_id = vid and a.read_at is null and a.category = 'reminders'),
      'updates', (select count(*) from public.activity_items a where a.recipient_id = vid and a.read_at is null and a.category = 'updates')));
end $$;

-- ---------------------------------------------------------------- Profile

-- What My Profile shows. Keys: id, display_name, username, city, age, avatar_path,
--   interests [{category, answer}] and interest_vocabulary (every category set_interests accepts),
--   stats {plans_done, places_visited, groups, plans_organized}, level (null: no approved thresholds yet),
--   bucket {group_items, personal_saves}.
-- plans_done is attendance = yes on a plan that was not cancelled, with the user's RSVP still live (the rule
-- group_history uses for attended_count). places_visited counts those plans' distinct experiences. groups counts
-- active memberships in groups that are not archived. The budget is not part of this screen and is not returned.
create function public.admin_screen_profile(user_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  vid uuid := admin_screen_profile.user_id;
  r jsonb;
begin
  perform private.require_admin();
  select jsonb_build_object(
    'id', p.id, 'display_name', p.display_name, 'username', p.username, 'city', p.city, 'age', p.age,
    'avatar_path', p.avatar_path,
    'interests', coalesce((
      select jsonb_agg(jsonb_build_object('category', i.category, 'answer', i.answer) order by i.category)
      from public.interests i where i.user_id = p.id), '[]'::jsonb),
    'interest_vocabulary', to_jsonb(private.interest_categories()),
    'stats', jsonb_build_object(
      'plans_done', (select count(*) from public.attendance a
                     join public.plans pl on pl.id = a.plan_id and pl.state = 'sent'
                     join public.rsvps rs on rs.plan_id = pl.id and rs.user_id = a.user_id and rs.removed_at is null
                     where a.user_id = p.id and a.attended = 'yes'),
      'places_visited', (select count(distinct coalesce(pl.experience_id::text, lower(pl.experience_name)))
                     from public.attendance a
                     join public.plans pl on pl.id = a.plan_id and pl.state = 'sent'
                     join public.rsvps rs on rs.plan_id = pl.id and rs.user_id = a.user_id and rs.removed_at is null
                     where a.user_id = p.id and a.attended = 'yes'),
      'groups', (select count(*) from public.group_members m join public.groups g on g.id = m.group_id
                 where m.user_id = p.id and m.removed_at is null and not m.blocked and g.archived_at is null),
      'plans_organized', (select count(*) from public.plans pl where pl.organizer_id = p.id and pl.state <> 'draft')),
    'level', null,
    'bucket', jsonb_build_object(
      'group_items', (select count(*) from public.bucket_items b where b.user_id = p.id),
      'personal_saves', (select count(*) from public.saves s where s.user_id = p.id and s.group_id is null))
  ) into r
  from public.profiles p where p.id = vid;
  if r is null then raise exception 'user_not_found' using errcode = 'P0002'; end if;
  return r;
end $$;

-- ---------------------------------------------------------------- Bucket list

-- The bucket list as this user sees it. Only published experiences show, as the catalog policy allows.
--   group_id given:  {scope: 'group', user_id, group {id, name}, is_member, items, total_items, total_wants}
--                    items = [{experience_id, name, category, want_count, wanted_by_user, added_by [{user_id,
--                    display_name}]}], most wanted first. A user who is not an active member sees nothing:
--                    is_member false and no items.
--   group_id null:   {scope: 'personal', user_id, items, saved, total_items, total_saved}
--                    There is no personal bucket table yet: items are the user's own "want to do someday" rows across
--                    their groups [{experience_id, name, category, group_id, group_name}], and saved is their private
--                    saves (group_id null) [{experience_id, name, category}].
create function public.admin_screen_bucket(user_id uuid, group_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  vid uuid := admin_screen_bucket.user_id;
  gid uuid := admin_screen_bucket.group_id;
  gname text;
  member boolean;
  items jsonb;
  saved jsonb;
begin
  perform private.require_admin();
  if not exists (select 1 from public.profiles p where p.id = vid) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;

  if gid is not null then
    select g.name into gname from public.groups g where g.id = gid;
    if not found then raise exception 'group_not_found' using errcode = 'P0002'; end if;
    member := exists (select 1 from public.group_members m
      where m.group_id = gid and m.user_id = vid and m.removed_at is null and not m.blocked);
    if member then
      select coalesce(jsonb_agg(jsonb_build_object(
          'experience_id', x.eid, 'name', x.name, 'category', x.category, 'want_count', x.n,
          'wanted_by_user', x.mine, 'added_by', x.added) order by x.n desc, x.name, x.eid), '[]'::jsonb)
      into items
      from (
        select b.experience_id as eid, e.name, e.category, count(*) as n, bool_or(b.user_id = vid) as mine,
          jsonb_agg(jsonb_build_object('user_id', b.user_id, 'display_name', p.display_name) order by p.display_name, b.user_id) as added
        from public.bucket_items b
        join public.experiences e on e.id = b.experience_id and e.status = 'published'
        left join public.profiles p on p.id = b.user_id
        where b.group_id = gid
        group by b.experience_id, e.name, e.category) x;
    else
      items := '[]'::jsonb;
    end if;
    return jsonb_build_object(
      'scope', 'group', 'user_id', vid, 'group', jsonb_build_object('id', gid, 'name', gname), 'is_member', member,
      'items', items, 'total_items', jsonb_array_length(items),
      'total_wants', (select coalesce(sum((i ->> 'want_count')::integer), 0) from jsonb_array_elements(items) i));
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'experience_id', e.id, 'name', e.name, 'category', e.category, 'group_id', b.group_id, 'group_name', g.name)
      order by e.name, b.group_id), '[]'::jsonb)
  into items
  from public.bucket_items b
  join public.experiences e on e.id = b.experience_id and e.status = 'published'
  join public.groups g on g.id = b.group_id
  where b.user_id = vid;
  select coalesce(jsonb_agg(jsonb_build_object('experience_id', e.id, 'name', e.name, 'category', e.category)
      order by e.name, e.id), '[]'::jsonb)
  into saved
  from public.saves s
  join public.experiences e on e.id = s.experience_id and e.status = 'published'
  where s.user_id = vid and s.group_id is null;
  return jsonb_build_object(
    'scope', 'personal', 'user_id', vid, 'items', items, 'saved', saved,
    'total_items', jsonb_array_length(items), 'total_saved', jsonb_array_length(saved));
end $$;

-- ---------------------------------------------------------------- Album

-- A plan's album as an admin sees it: metadata only. There is no note text and no storage path, so nothing here can
-- hold a caption or point at a file. Keys: plan {id, experience_name, state, group_id, group_name, start_at, end_at},
--   outing {organizer_status, going_count, attended_yes, attended_no} (counts only, never who),
--   counts {items, photos, notes, shared_to_group, reported_items, total_reports},
--   items [{id, kind, audience, uploader_id, uploader_name, has_note, created_at, report_count,
--           reports [{user_id, display_name, created_at}]}], oldest first like the album.
create function public.admin_screen_album(plan_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  pid uuid := admin_screen_album.plan_id;
  pl public.plans;
  rev public.plan_revisions;
  items jsonb;
begin
  perform private.require_admin();
  select * into pl from public.plans x where x.id = pid;
  if not found then raise exception 'plan_not_found' using errcode = 'P0002'; end if;
  select * into rev from public.plan_revisions v where v.plan_id = pl.id and v.revision = pl.current_revision;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id, 'kind', i.kind, 'audience', i.audience, 'uploader_id', i.user_id, 'uploader_name', u.display_name,
      'has_note', i.note is not null, 'created_at', i.created_at, 'report_count', i.reported_count,
      'reports', coalesce((
        select jsonb_agg(jsonb_build_object('user_id', r.user_id, 'display_name', rp.display_name, 'created_at', r.created_at)
          order by r.created_at, r.user_id)
        from public.album_reports r left join public.profiles rp on rp.id = r.user_id where r.item_id = i.id), '[]'::jsonb))
      order by i.created_at, i.id), '[]'::jsonb)
  into items
  from public.album_items i left join public.profiles u on u.id = i.user_id
  where i.plan_id = pl.id;

  return jsonb_build_object(
    'plan', jsonb_build_object('id', pl.id, 'experience_name', pl.experience_name, 'state', pl.state,
      'group_id', pl.group_id, 'group_name', (select g.name from public.groups g where g.id = pl.group_id),
      'start_at', rev.start_at, 'end_at', rev.end_at),
    'outing', jsonb_build_object(
      'organizer_status', (select o.organizer_status from public.outing_reports o where o.plan_id = pl.id),
      'going_count', (select count(*) from public.rsvps r where r.plan_id = pl.id and r.status = 'going' and r.removed_at is null),
      'attended_yes', (select count(*) from public.attendance a where a.plan_id = pl.id and a.attended = 'yes'),
      'attended_no', (select count(*) from public.attendance a where a.plan_id = pl.id and a.attended = 'no')),
    'counts', jsonb_build_object(
      'items', (select count(*) from public.album_items i where i.plan_id = pl.id),
      'photos', (select count(*) from public.album_items i where i.plan_id = pl.id and i.kind = 'photo'),
      'notes', (select count(*) from public.album_items i where i.plan_id = pl.id and i.kind = 'note'),
      'shared_to_group', (select count(*) from public.album_items i where i.plan_id = pl.id and i.audience = 'group'),
      'reported_items', (select count(*) from public.album_items i where i.plan_id = pl.id and i.reported_count > 0),
      'total_reports', (select coalesce(sum(i.reported_count), 0) from public.album_items i where i.plan_id = pl.id)),
    'items', items);
end $$;

-- ---------------------------------------------------------------- Orchestration writes

-- The kinds the app knows how to render (activity/model.ts, notification_kinds, the group-invite work) and which
-- target each needs. Anything else would fall into the app's generic "New activity" row.
create function private.admin_activity_target(kind text) returns text
language sql immutable set search_path = '' as $$
  select case kind
    when 'plan_sent' then 'plan' when 'material_change' then 'plan' when 'cancellation' then 'plan'
    when 'organizer_nudge' then 'plan' when 'plan_again' then 'plan'
    when 'pick_opened' then 'pick' when 'pick_closing' then 'pick' when 'pick_result' then 'pick'
    when 'group_invite' then 'group'
  end
$$;
revoke all on function private.admin_activity_target(text) from public, anon, authenticated;

-- Puts one item in a user's Activity feed. It goes through private.write_activity, the only writer the real events
-- use, so actor and group are filled in the same way (the actor defaults to the organizer and is left out when it is
-- the recipient). It writes no notification_log row, so nothing is queued for a push and no phone buzzes.
--   kind        plan_sent, material_change, cancellation, organizer_nudge, plan_again (need plan_id);
--               pick_opened, pick_closing, pick_result (need pick_id); group_invite (needs group_id).
--               Anything else is invalid_kind. The wrong target for a kind is invalid_target.
--   target      must exist (plan_not_found, pick_not_found, group_not_found) and the recipient must be able to open it
--               by list_activity's own test, otherwise target_not_visible (a hidden row would only say "no longer
--               available"). A draft plan, a group the recipient is not in, or a plan they are not invited to fail.
--   client_key  event_key becomes 'admin:' || client_key. The same key with the same payload returns the same id and
--               logs nothing more; the same key with another payload is client_key_conflict.
create function public.admin_add_activity_item(client_key uuid, recipient_id uuid, kind text,
  plan_id uuid default null, group_id uuid default null, pick_id uuid default null, actor_id uuid default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  ck uuid := admin_add_activity_item.client_key;
  rid uuid := admin_add_activity_item.recipient_id;
  k text := admin_add_activity_item.kind;
  need text;
  gid uuid := admin_add_activity_item.group_id;
  pl public.plans;
  pk public.picks;
  ex public.activity_items;
  item public.activity_items;
begin
  if ck is null then raise exception 'invalid_client_key' using errcode = 'P0001'; end if;
  need := private.admin_activity_target(k);
  if need is null then raise exception 'invalid_kind' using errcode = 'P0001'; end if;
  if (need = 'plan' and (admin_add_activity_item.plan_id is null or admin_add_activity_item.pick_id is not null))
     or (need = 'pick' and (admin_add_activity_item.pick_id is null or admin_add_activity_item.plan_id is not null))
     or (need = 'group' and (gid is null or admin_add_activity_item.plan_id is not null or admin_add_activity_item.pick_id is not null)) then
    raise exception 'invalid_target' using errcode = 'P0001';
  end if;
  perform private.admin_user_exists(rid);
  if admin_add_activity_item.actor_id is not null then perform private.admin_user_exists(admin_add_activity_item.actor_id); end if;

  perform pg_advisory_xact_lock(hashtextextended('admin_add_activity_item:' || ck::text, 0));
  select * into ex from public.activity_items a where a.event_key = 'admin:' || ck::text order by a.created_at, a.id limit 1;
  if found then
    if ex.recipient_id <> rid or ex.kind <> k
       or ex.plan_id is distinct from admin_add_activity_item.plan_id
       or ex.pick_id is distinct from admin_add_activity_item.pick_id
       or (gid is not null and ex.group_id is distinct from gid)
       or (admin_add_activity_item.actor_id is not null and admin_add_activity_item.actor_id <> rid
           and ex.actor_id is distinct from admin_add_activity_item.actor_id) then
      raise exception 'client_key_conflict' using errcode = 'P0001';
    end if;
    return ex.id;
  end if;

  if need = 'plan' then
    select * into pl from public.plans x where x.id = admin_add_activity_item.plan_id;
    if not found then raise exception 'plan_not_found' using errcode = 'P0002'; end if;
    if gid is not null and gid is distinct from pl.group_id then raise exception 'invalid_target' using errcode = 'P0001'; end if;
  elsif need = 'pick' then
    select * into pk from public.picks x where x.id = admin_add_activity_item.pick_id;
    if not found then raise exception 'pick_not_found' using errcode = 'P0002'; end if;
    if gid is not null and gid is distinct from pk.group_id then raise exception 'invalid_target' using errcode = 'P0001'; end if;
  elsif not exists (select 1 from public.groups g where g.id = gid) then
    raise exception 'group_not_found' using errcode = 'P0002';
  end if;

  perform private.write_activity('admin:' || ck::text, k, array[rid],
    admin_add_activity_item.plan_id, admin_add_activity_item.pick_id, null, gid, admin_add_activity_item.actor_id);
  select * into item from public.activity_items a where a.event_key = 'admin:' || ck::text and a.recipient_id = rid;
  if not private.activity_available(item, rid) then
    raise exception 'target_not_visible' using errcode = 'P0001';
  end if;
  perform private.admin_log(uid, 'activity_item', item.id, 'add', jsonb_build_object(
    'recipient_id', rid, 'kind', k, 'plan_id', item.plan_id, 'pick_id', item.pick_id, 'group_id', item.group_id));
  return item.id;
end $$;

create function public.admin_delete_activity_item(id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  a public.activity_items;
begin
  delete from public.activity_items x where x.id = admin_delete_activity_item.id returning * into a;
  if not found then raise exception 'activity_item_not_found' using errcode = 'P0002'; end if;
  perform private.admin_log(uid, 'activity_item', a.id, 'delete', jsonb_build_object('recipient_id', a.recipient_id, 'kind', a.kind));
end $$;

-- Marks every item of one user read or unread. Returns how many rows changed.
create function public.admin_set_activity_read(user_id uuid, read boolean) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  vid uuid := admin_set_activity_read.user_id;
  n integer;
begin
  if admin_set_activity_read.read is null then raise exception 'invalid_read' using errcode = 'P0001'; end if;
  perform private.admin_user_exists(vid);
  if admin_set_activity_read.read then
    update public.activity_items a set read_at = now() where a.recipient_id = vid and a.read_at is null;
  else
    update public.activity_items a set read_at = null where a.recipient_id = vid and a.read_at is not null;
  end if;
  get diagnostics n = row_count;
  perform private.admin_log(uid, 'user', vid, 'set_activity_read', jsonb_build_object('read', admin_set_activity_read.read, 'count', n));
  return n;
end $$;

-- Replaces the user's interests, validated like set_interests: answers is an object such as
-- {"brunch": "yes", "film": "maybe"} whose keys are in private.interest_categories() and whose values are yes, maybe or
-- no. '{}' clears them. The log records how many answers were set, never which (interests are never logged).
create function public.admin_set_user_interests(user_id uuid, answers jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  vid uuid := admin_set_user_interests.user_id;
begin
  perform private.admin_user_exists(vid);
  if admin_set_user_interests.answers is null or jsonb_typeof(admin_set_user_interests.answers) <> 'object' then
    raise exception 'invalid_answers' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(admin_set_user_interests.answers) k where k <> all (private.interest_categories())) then
    raise exception 'unknown_category' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_each(admin_set_user_interests.answers) e
             where jsonb_typeof(e.value) <> 'string' or e.value #>> '{}' not in ('yes', 'maybe', 'no')) then
    raise exception 'invalid_answer' using errcode = '22023';
  end if;
  delete from public.interests i where i.user_id = vid;
  insert into public.interests (user_id, category, answer)
    select vid, e.key, e.value #>> '{}' from jsonb_each(admin_set_user_interests.answers) e;
  perform private.admin_log(uid, 'user', vid, 'set_interests', jsonb_build_object('count', (select count(*) from jsonb_object_keys(admin_set_user_interests.answers))));
end $$;

-- Sets one user's "want to do someday" in one group, with set_bucket_item's rules: the group list needs an active
-- member (not_a_member) and a published experience (experience_not_found); asking for the state it already has changes
-- nothing. A bucket item belongs to a group, so group_id is required (group_required) until a personal list exists.
create function public.admin_set_bucket_item(user_id uuid, experience_id uuid, wanted boolean, group_id uuid default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  vid uuid := admin_set_bucket_item.user_id;
  eid uuid := admin_set_bucket_item.experience_id;
  gid uuid := admin_set_bucket_item.group_id;
begin
  if admin_set_bucket_item.wanted is null then raise exception 'invalid_wanted' using errcode = 'P0001'; end if;
  if gid is null then raise exception 'group_required' using errcode = 'P0001'; end if;
  perform private.admin_user_exists(vid);
  if not exists (select 1 from public.groups g where g.id = gid) then
    raise exception 'group_not_found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.group_members m
                 where m.group_id = gid and m.user_id = vid and m.removed_at is null and not m.blocked) then
    raise exception 'not_a_member' using errcode = 'P0001';
  end if;

  if not admin_set_bucket_item.wanted then
    delete from public.bucket_items b where b.group_id = gid and b.experience_id = eid and b.user_id = vid;
  elsif not exists (select 1 from public.bucket_items b where b.group_id = gid and b.experience_id = eid and b.user_id = vid) then
    if not exists (select 1 from public.experiences e where e.id = eid and e.status = 'published') then
      raise exception 'experience_not_found' using errcode = 'P0002';
    end if;
    insert into public.bucket_items (group_id, experience_id, user_id) values (gid, eid, vid) on conflict do nothing;
  end if;
  perform private.admin_log(uid, 'group', gid, 'set_bucket_item',
    jsonb_build_object('user_id', vid, 'experience_id', eid, 'wanted', admin_set_bucket_item.wanted));
end $$;

-- ---------------------------------------------------------------- Grants

revoke all on function
  public.admin_screen_home(uuid), public.admin_screen_activity(uuid, text, integer), public.admin_screen_profile(uuid),
  public.admin_screen_bucket(uuid, uuid), public.admin_screen_album(uuid),
  public.admin_add_activity_item(uuid, uuid, text, uuid, uuid, uuid, uuid), public.admin_delete_activity_item(uuid),
  public.admin_set_activity_read(uuid, boolean), public.admin_set_user_interests(uuid, jsonb),
  public.admin_set_bucket_item(uuid, uuid, boolean, uuid)
  from public, anon;
grant execute on function
  public.admin_screen_home(uuid), public.admin_screen_activity(uuid, text, integer), public.admin_screen_profile(uuid),
  public.admin_screen_bucket(uuid, uuid), public.admin_screen_album(uuid),
  public.admin_add_activity_item(uuid, uuid, text, uuid, uuid, uuid, uuid), public.admin_delete_activity_item(uuid),
  public.admin_set_activity_read(uuid, boolean), public.admin_set_user_interests(uuid, jsonb),
  public.admin_set_bucket_item(uuid, uuid, boolean, uuid)
  to authenticated;
commit;
