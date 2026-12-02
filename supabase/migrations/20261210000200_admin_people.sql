-- Admin dashboard backend, people side: users, groups, plans and RSVPs, picks, album moderation, notifications, demo data.
-- Same rules as 20261210000100_admin_content.sql: every function is an RPC that refuses non-admins with
-- not_reviewer (42501) through private.require_admin(), and every write logs one row with private.admin_log
-- (private.admin_content_log). The log holds ids and field names only: never notes, contacts, budgets, photos
-- or invite codes (rule 8).
-- Admins do not need to be members of anything they manage. Missing rows are P0002 *_not_found; refusals are P0001.
-- Reads of plan, pick and round tables are narrow and defensive (TEC-167..183 are changing them), and nothing
-- here writes a round_* table or sends an RSVP: admin_set_rsvp is not built because respond() answers as the
-- caller and its rules (revision check, locks, statuses) are still moving.
begin;

-- Search text becomes an escaped ILIKE pattern; blank means no filter.
create function private.admin_like(s text) returns text
language sql immutable set search_path = '' as $$
  select case when btrim(coalesce(s, '')) = '' then null
    else '%' || replace(replace(replace(btrim(s), '\', '\\'), '%', '\%'), '_', '\_') || '%' end
$$;
revoke all on function private.admin_like(text) from public, anon, authenticated;

-- Rows the dashboard tracks for the demo group and plans, so a reset can delete exactly those and nothing else.
create table private.demo_entities (
  entity text not null check (entity in ('group', 'plan')),
  entity_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (entity, entity_id)
);
alter table private.demo_entities enable row level security;
revoke all on table private.demo_entities from public, anon, authenticated;

-- ---------------------------------------------------------------- Users

create function public.admin_list_users(search text default null, lim integer default 50, off integer default 0)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pat text;
  n integer := greatest(1, least(coalesce(admin_list_users.lim, 50), 200));
  o integer := greatest(0, coalesce(admin_list_users.off, 0));
begin
  perform private.require_admin();
  pat := private.admin_like(admin_list_users.search);
  return coalesce((
    select jsonb_agg(x.j order by x.created desc nulls last, x.pid)
    from (
      select p.id as pid,
        (to_jsonb(u) ->> 'created_at')::timestamptz as created,
        jsonb_build_object(
          'id', p.id, 'display_name', p.display_name, 'username', p.username,
          'email', to_jsonb(u) ->> 'email',
          'created_at', (to_jsonb(u) ->> 'created_at')::timestamptz,
          'group_count', (select count(*) from public.group_members m
                          where m.user_id = p.id and m.removed_at is null and not m.blocked),
          'is_admin', exists (select 1 from private.reviewers r where r.user_id = p.id)
        ) as j
      from public.profiles p left join auth.users u on u.id = p.id
      where pat is null or p.display_name ilike pat or p.username ilike pat
        or (to_jsonb(u) ->> 'email') ilike pat or p.id::text ilike pat
      order by (to_jsonb(u) ->> 'created_at')::timestamptz desc nulls last, p.id
      limit n offset o
    ) x), '[]'::jsonb);
end $$;

-- Budget is reported only as set / not set. Push tokens are counted, never returned.
create function public.admin_get_user(id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  perform private.require_admin();
  select jsonb_build_object(
    'id', p.id, 'display_name', p.display_name, 'username', p.username,
    'email', to_jsonb(u) ->> 'email',
    'created_at', (to_jsonb(u) ->> 'created_at')::timestamptz,
    'city', p.city, 'age', p.age, 'avatar_path', p.avatar_path, 'transport', p.transport,
    'has_budget_cap', p.budget_cap is not null, 'budget_opt_in', p.budget_opt_in,
    'is_admin', exists (select 1 from private.reviewers rv where rv.user_id = p.id),
    'memberships', coalesce((
      select jsonb_agg(jsonb_build_object(
        'group_id', g.id, 'group_name', g.name, 'role', m.role, 'joined_at', m.joined_at,
        'removed_at', m.removed_at, 'blocked', m.blocked, 'archived_at', g.archived_at)
        order by m.joined_at desc, g.id)
      from public.group_members m join public.groups g on g.id = m.group_id
      where m.user_id = p.id), '[]'::jsonb),
    'plans_organized', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pl.id, 'group_id', pl.group_id, 'experience_name', pl.experience_name, 'state', pl.state,
        'start_at', v.start_at, 'end_at', v.end_at, 'updated_at', pl.updated_at)
        order by pl.updated_at desc, pl.id)
      from (select * from public.plans x where x.organizer_id = p.id order by x.updated_at desc, x.id limit 20) pl
      left join public.plan_revisions v on v.plan_id = pl.id and v.revision = pl.current_revision), '[]'::jsonb),
    'rsvp_counts', coalesce((
      select jsonb_object_agg(c.status, c.n)
      from (select s.status, count(*) as n from public.rsvps s
            where s.user_id = p.id and s.removed_at is null group by s.status) c), '{}'::jsonb),
    'push_token_count', (select count(*) from public.push_tokens t where t.user_id = p.id),
    'notification_prefs', coalesce((
      select jsonb_agg(jsonb_build_object('kind', np.kind, 'enabled', np.enabled) order by np.kind)
      from public.notification_prefs np where np.user_id = p.id), '[]'::jsonb)
  ) into r
  from public.profiles p left join auth.users u on u.id = p.id
  where p.id = admin_get_user.id;
  if r is null then raise exception 'user_not_found' using errcode = 'P0002'; end if;
  return r;
end $$;

create function public.admin_update_user(id uuid, display_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  clean text := trim(admin_update_user.display_name);
begin
  if clean is null or length(clean) not between 1 and 60 then
    raise exception 'invalid_display_name' using errcode = 'P0001';
  end if;
  update public.profiles p set display_name = clean where p.id = admin_update_user.id;
  if not found then raise exception 'user_not_found' using errcode = 'P0002'; end if;
  perform private.admin_log(uid, 'user', admin_update_user.id, 'update', jsonb_build_object('fields', jsonb_build_array('display_name')));
end $$;

-- An admin is a row in private.reviewers. The last admin cannot be removed, so the dashboard cannot lock itself out.
create function public.admin_set_admin(id uuid, is_admin boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_admin();
begin
  if admin_set_admin.is_admin is null then raise exception 'invalid_is_admin' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.profiles p where p.id = admin_set_admin.id) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('admin_set_admin', 0));
  if admin_set_admin.is_admin then
    insert into private.reviewers (user_id) values (admin_set_admin.id) on conflict (user_id) do nothing;
  else
    if exists (select 1 from private.reviewers r where r.user_id = admin_set_admin.id)
       and (select count(*) from private.reviewers) <= 1 then
      raise exception 'last_admin' using errcode = 'P0001';
    end if;
    delete from private.reviewers r where r.user_id = admin_set_admin.id;
  end if;
  perform private.admin_log(uid, 'user', admin_set_admin.id, 'set_admin', jsonb_build_object('is_admin', admin_set_admin.is_admin));
end $$;

-- ---------------------------------------------------------------- Groups

create function public.admin_list_groups(search text default null, include_archived boolean default false,
  lim integer default 50, off integer default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pat text;
  n integer := greatest(1, least(coalesce(admin_list_groups.lim, 50), 200));
  o integer := greatest(0, coalesce(admin_list_groups.off, 0));
begin
  perform private.require_admin();
  pat := private.admin_like(admin_list_groups.search);
  return coalesce((
    select jsonb_agg(x.j order by x.nm, x.gid)
    from (
      select g.id as gid, lower(g.name) as nm,
        jsonb_build_object(
          'id', g.id, 'name', g.name, 'owner_id', g.owner_id, 'owner_name', ow.display_name,
          'member_count', (select count(*) from public.group_members m
                           where m.group_id = g.id and m.removed_at is null and not m.blocked),
          'archived_at', g.archived_at,
          'plan_count', (select count(*) from public.plans pl where pl.group_id = g.id)
        ) as j
      from public.groups g left join public.profiles ow on ow.id = g.owner_id
      where (coalesce(admin_list_groups.include_archived, false) or g.archived_at is null)
        and (pat is null or g.name ilike pat or g.id::text ilike pat)
      order by lower(g.name), g.id
      limit n offset o
    ) x), '[]'::jsonb);
end $$;

-- The join code is reported as a status and an expiry only; the code itself never leaves the database.
create function public.admin_get_group(id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups;
  code_row record;
  code_status text := 'none';
  rounds bigint;
begin
  perform private.require_admin();
  select * into g from public.groups x where x.id = admin_get_group.id;
  if not found then raise exception 'group_not_found' using errcode = 'P0002'; end if;
  select c.expires_at, c.revoked_at into code_row from public.join_codes c where c.group_id = g.id
    order by (c.revoked_at is null) desc, c.expires_at desc limit 1;
  if found then
    code_status := case when code_row.revoked_at is not null then 'revoked'
                        when code_row.expires_at <= now() then 'expired' else 'active' end;
  end if;
  begin
    execute 'select count(*) from public.planning_rounds r where r.group_id = $1' into rounds using g.id;
  exception when undefined_table or undefined_column then rounds := null;
  end;
  return jsonb_build_object(
    'id', g.id, 'name', g.name, 'owner_id', g.owner_id,
    'owner_name', (select p.display_name from public.profiles p where p.id = g.owner_id),
    'archived_at', g.archived_at,
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', m.user_id, 'display_name', p.display_name, 'role', m.role, 'joined_at', m.joined_at,
        'removed_at', m.removed_at, 'blocked', m.blocked)
        order by (m.removed_at is not null), m.joined_at, m.user_id)
      from public.group_members m join public.profiles p on p.id = m.user_id
      where m.group_id = g.id), '[]'::jsonb),
    'join_code', jsonb_build_object('status', code_status, 'expires_at', code_row.expires_at, 'revoked_at', code_row.revoked_at),
    'recent_plans', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pl.id, 'experience_name', pl.experience_name, 'state', pl.state, 'organizer_id', pl.organizer_id,
        'organizer_name', o.display_name, 'start_at', v.start_at, 'end_at', v.end_at, 'updated_at', pl.updated_at)
        order by pl.updated_at desc, pl.id)
      from (select * from public.plans x where x.group_id = g.id order by x.updated_at desc, x.id limit 10) pl
      left join public.profiles o on o.id = pl.organizer_id
      left join public.plan_revisions v on v.plan_id = pl.id and v.revision = pl.current_revision), '[]'::jsonb),
    'plan_count', (select count(*) from public.plans pl where pl.group_id = g.id),
    'pick_count', (select count(*) from public.picks pk where pk.group_id = g.id),
    'round_count', rounds,
    'bucket_item_count', (select count(*) from public.bucket_items b where b.group_id = g.id),
    'album_item_count', (select count(*) from public.album_items i join public.plans pl on pl.id = i.plan_id where pl.group_id = g.id)
  );
end $$;

create function public.admin_update_group(id uuid, name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  clean text := trim(admin_update_group.name);
begin
  if clean is null or length(clean) not between 1 and 50 then
    raise exception 'invalid_group_name' using errcode = 'P0001';
  end if;
  update public.groups g set name = clean where g.id = admin_update_group.id;
  if not found then raise exception 'group_not_found' using errcode = 'P0002'; end if;
  perform private.admin_log(uid, 'group', admin_update_group.id, 'update', jsonb_build_object('fields', jsonb_build_array('name')));
end $$;

-- Archiving closes the join code, like an owner leaving an empty group. Unarchiving needs an owner and does not
-- bring the code back: the owner makes a new one.
create function public.admin_set_group_archived(id uuid, archived boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  g public.groups;
begin
  if admin_set_group_archived.archived is null then raise exception 'invalid_archived' using errcode = 'P0001'; end if;
  select * into g from public.groups x where x.id = admin_set_group_archived.id for update;
  if not found then raise exception 'group_not_found' using errcode = 'P0002'; end if;
  if admin_set_group_archived.archived then
    update public.groups x set archived_at = coalesce(x.archived_at, now()) where x.id = g.id;
    update public.join_codes c set revoked_at = now() where c.group_id = g.id and c.revoked_at is null;
  else
    if g.owner_id is null then raise exception 'group_has_no_owner' using errcode = 'P0001'; end if;
    update public.groups x set archived_at = null where x.id = g.id;
  end if;
  perform private.admin_log(uid, 'group', g.id, case when admin_set_group_archived.archived then 'archive' else 'unarchive' end);
end $$;

-- Makes the target the owner and the previous owner an ordinary member. Caller has locked the group.
create function private.admin_make_owner(gid uuid, new_owner uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.group_members m set role = 'member' where m.group_id = gid and m.role = 'owner' and m.user_id <> new_owner;
  update public.group_members m set role = 'owner' where m.group_id = gid and m.user_id = new_owner;
  update public.groups g set owner_id = new_owner where g.id = gid;
end $$;
revoke all on function private.admin_make_owner(uuid, uuid) from public, anon, authenticated;

-- Adds or restores a member (removed and blocked people come back). role 'owner' also makes them the owner.
create function public.admin_add_group_member(group_id uuid, user_id uuid, role text default 'member') returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  g public.groups;
  m public.group_members;
begin
  if admin_add_group_member.role is null or admin_add_group_member.role not in ('member', 'owner') then
    raise exception 'invalid_role' using errcode = 'P0001';
  end if;
  select * into g from public.groups x where x.id = admin_add_group_member.group_id for update;
  if not found then raise exception 'group_not_found' using errcode = 'P0002'; end if;
  if g.archived_at is not null then raise exception 'group_archived' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.profiles p where p.id = admin_add_group_member.user_id) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;
  select * into m from public.group_members x
    where x.group_id = g.id and x.user_id = admin_add_group_member.user_id for update;
  if not found or m.removed_at is not null or m.blocked then
    if (select count(*) from public.group_members x where x.group_id = g.id and x.removed_at is null and not x.blocked) >= 30 then
      raise exception 'group_full' using errcode = 'P0001';
    end if;
    insert into public.group_members (group_id, user_id) values (g.id, admin_add_group_member.user_id)
      on conflict on constraint group_members_pkey do update set removed_at = null, blocked = false, joined_at = now(), role = 'member';
  end if;
  if admin_add_group_member.role = 'owner' then
    perform private.admin_make_owner(g.id, admin_add_group_member.user_id);
  end if;
  perform private.admin_log(uid, 'group', g.id, 'add_member',
    jsonb_build_object('user_id', admin_add_group_member.user_id, 'role', admin_add_group_member.role));
end $$;

-- Same soft removal as the owner's remove_member: the row stays, removed_at is set and the person is blocked.
create function public.admin_remove_group_member(group_id uuid, user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  m public.group_members;
begin
  perform 1 from public.groups g where g.id = admin_remove_group_member.group_id for update;
  if not found then raise exception 'group_not_found' using errcode = 'P0002'; end if;
  select * into m from public.group_members x
    where x.group_id = admin_remove_group_member.group_id and x.user_id = admin_remove_group_member.user_id
      and x.removed_at is null and not x.blocked for update;
  if not found then raise exception 'member_not_found' using errcode = 'P0002'; end if;
  if m.role = 'owner' then raise exception 'owner_cannot_be_removed' using errcode = 'P0001'; end if;
  update public.group_members x set removed_at = now(), blocked = true
    where x.group_id = m.group_id and x.user_id = m.user_id;
  perform private.admin_log(uid, 'group', m.group_id, 'remove_member', jsonb_build_object('user_id', m.user_id));
end $$;

create function public.admin_transfer_group_owner(group_id uuid, user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  g public.groups;
begin
  select * into g from public.groups x where x.id = admin_transfer_group_owner.group_id for update;
  if not found then raise exception 'group_not_found' using errcode = 'P0002'; end if;
  if not exists (
    select 1 from public.group_members m where m.group_id = g.id and m.user_id = admin_transfer_group_owner.user_id
      and m.removed_at is null and not m.blocked
  ) then raise exception 'member_not_found' using errcode = 'P0002'; end if;
  if g.owner_id is not distinct from admin_transfer_group_owner.user_id then
    raise exception 'already_owner' using errcode = 'P0001';
  end if;
  perform private.admin_make_owner(g.id, admin_transfer_group_owner.user_id);
  perform private.admin_log(uid, 'group', g.id, 'transfer_owner',
    jsonb_build_object('from', g.owner_id, 'to', admin_transfer_group_owner.user_id));
end $$;

-- ---------------------------------------------------------------- Plans

create function public.admin_list_plans(group_id uuid default null, state text default null,
  lim integer default 50, off integer default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n integer := greatest(1, least(coalesce(admin_list_plans.lim, 50), 200));
  o integer := greatest(0, coalesce(admin_list_plans.off, 0));
begin
  perform private.require_admin();
  if admin_list_plans.state is not null and admin_list_plans.state not in ('draft', 'sent', 'cancelled') then
    raise exception 'invalid_state' using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(x.j order by x.upd desc, x.pid)
    from (
      select pl.id as pid, pl.updated_at as upd,
        jsonb_build_object(
          'id', pl.id, 'group_id', pl.group_id, 'group_name', g.name,
          'organizer_id', pl.organizer_id, 'organizer_name', org.display_name,
          'experience_name', pl.experience_name, 'state', pl.state,
          'start_at', v.start_at, 'end_at', v.end_at,
          'going', (select count(*) from public.rsvps r where r.plan_id = pl.id and r.removed_at is null and r.status = 'going'),
          'cant_go', (select count(*) from public.rsvps r where r.plan_id = pl.id and r.removed_at is null and r.status = 'cant_go'),
          'awaiting', (select count(*) from public.rsvps r where r.plan_id = pl.id and r.removed_at is null and r.status = 'awaiting'),
          'maybe', (select count(*) from public.rsvps r where r.plan_id = pl.id and r.removed_at is null and r.status = 'maybe'),
          'needs_reconfirm', (select count(*) from public.rsvps r where r.plan_id = pl.id and r.removed_at is null and r.status = 'needs_reconfirm'),
          'updated_at', pl.updated_at
        ) as j
      from public.plans pl
      left join public.groups g on g.id = pl.group_id
      left join public.profiles org on org.id = pl.organizer_id
      left join public.plan_revisions v on v.plan_id = pl.id and v.revision = pl.current_revision
      where (admin_list_plans.group_id is null or pl.group_id = admin_list_plans.group_id)
        and (admin_list_plans.state is null or pl.state = admin_list_plans.state)
      order by pl.updated_at desc, pl.id
      limit n offset o
    ) x), '[]'::jsonb);
end $$;

-- The revision's note is left out on purpose (rule 8).
create function public.admin_get_plan(id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  perform private.require_admin();
  select jsonb_build_object(
    'id', pl.id, 'group_id', pl.group_id, 'group_name', g.name,
    'organizer_id', pl.organizer_id, 'organizer_name', org.display_name,
    'experience_id', pl.experience_id, 'experience_name', pl.experience_name,
    'experience_category', pl.experience_category,
    'state', pl.state, 'cancel_reason', pl.cancel_reason, 'current_revision', pl.current_revision,
    'updated_at', pl.updated_at,
    'revision', jsonb_build_object(
      'revision', v.revision, 'start_at', v.start_at, 'end_at', v.end_at, 'time_zone', v.time_zone,
      'meeting_point', v.meeting_point, 'booking_required', v.booking_required, 'price_snapshot', v.price_snapshot),
    'rsvps', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', s.user_id, 'display_name', p.display_name, 'status', s.status, 'revision', s.revision,
        'removed_at', s.removed_at)
        order by (s.removed_at is not null), p.display_name, s.user_id)
      from public.rsvps s join public.profiles p on p.id = s.user_id
      where s.plan_id = pl.id), '[]'::jsonb)
  ) into r
  from public.plans pl
  left join public.groups g on g.id = pl.group_id
  left join public.profiles org on org.id = pl.organizer_id
  left join public.plan_revisions v on v.plan_id = pl.id and v.revision = pl.current_revision
  where pl.id = admin_get_plan.id;
  if r is null then raise exception 'plan_not_found' using errcode = 'P0002'; end if;
  return r;
end $$;

-- Same reason rules and effects as cancel_plan, without the organizer check. Cancelling twice changes nothing.
-- The plan's own triggers tell the invitees. A draft has no invitees to tell, so it is refused.
create function public.admin_cancel_plan(id uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  p public.plans;
  ends timestamptz;
  why text := btrim(coalesce(admin_cancel_plan.reason, ''));
begin
  why := case lower(why)
    when 'weather' then 'Weather'
    when 'not enough people' then 'Not enough people'
    when 'venue closed' then 'Venue closed'
    else why end;
  if length(why) not between 1 and 200 or lower(why) = 'other' then
    raise exception 'invalid_reason' using errcode = 'P0001';
  end if;
  select * into p from public.plans pl where pl.id = admin_cancel_plan.id for update;
  if not found then raise exception 'plan_not_found' using errcode = 'P0002'; end if;
  if p.state = 'draft' then raise exception 'plan_is_draft' using errcode = 'P0001'; end if;
  if p.state = 'cancelled' then return; end if;
  select v.end_at into ends from public.plan_revisions v where v.plan_id = p.id and v.revision = p.current_revision;
  if ends <= now() then raise exception 'plan_ended' using errcode = 'P0001'; end if;
  update public.plans pl set state = 'cancelled', cancel_reason = why, updated_at = now() where pl.id = p.id;
  perform private.admin_log(uid, 'plan', p.id, 'cancel', jsonb_build_object('group_id', p.group_id));
end $$;

-- ---------------------------------------------------------------- Picks (read only)

create function public.admin_list_picks(group_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if not exists (select 1 from public.groups g where g.id = admin_list_picks.group_id) then
    raise exception 'group_not_found' using errcode = 'P0002';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', pk.id, 'title', pk.title, 'state', pk.state, 'organizer_id', pk.organizer_id,
      'organizer_name', org.display_name, 'created_at', pk.created_at, 'deadline', pk.deadline,
      'closed_at', pk.closed_at, 'winner_option_id', pk.winner_option_id, 'tie_rule', pk.tie_rule,
      'voter_count', (select count(distinct v.user_id) from public.pick_options o2 join public.votes v on v.option_id = o2.id
                      where o2.pick_id = pk.id),
      'options', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', o.id, 'position', o.position, 'experience_id', o.experience_id, 'experience_name', e.name,
          'proposed_start', o.proposed_start,
          'yes', coalesce(t.yes, 0), 'maybe', coalesce(t.maybe, 0), 'no', coalesce(t.no, 0))
          order by o.position)
        from public.pick_options o
        join public.experiences e on e.id = o.experience_id
        left join public.option_tallies t on t.option_id = o.id
        where o.pick_id = pk.id), '[]'::jsonb))
      order by pk.created_at desc, pk.id)
    from public.picks pk left join public.profiles org on org.id = pk.organizer_id
    where pk.group_id = admin_list_picks.group_id), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------- Album moderation

-- Metadata only: no note text, and the storage path is the file's name, not the file.
create function public.admin_list_album_items(group_id uuid default null, reported_only boolean default false,
  lim integer default 50, off integer default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n integer := greatest(1, least(coalesce(admin_list_album_items.lim, 50), 200));
  o integer := greatest(0, coalesce(admin_list_album_items.off, 0));
begin
  perform private.require_admin();
  return coalesce((
    select jsonb_agg(x.j order by x.rc desc, x.created desc, x.iid)
    from (
      select i.id as iid, i.created_at as created,
        case when coalesce(admin_list_album_items.reported_only, false) then i.reported_count else 0 end as rc,
        jsonb_build_object(
          'id', i.id, 'plan_id', i.plan_id, 'group_id', pl.group_id, 'group_name', g.name,
          'user_id', i.user_id, 'uploader_name', u.display_name, 'kind', i.kind,
          'storage_path', i.storage_path, 'audience', i.audience,
          'report_count', i.reported_count, 'created_at', i.created_at
        ) as j
      from public.album_items i
      join public.plans pl on pl.id = i.plan_id
      left join public.groups g on g.id = pl.group_id
      left join public.profiles u on u.id = i.user_id
      where (admin_list_album_items.group_id is null or pl.group_id = admin_list_album_items.group_id)
        and (not coalesce(admin_list_album_items.reported_only, false) or i.reported_count > 0)
      order by case when coalesce(admin_list_album_items.reported_only, false) then i.reported_count else 0 end desc,
               i.created_at desc, i.id
      limit n offset o
    ) x), '[]'::jsonb);
end $$;

-- Deleting the row removes its reports, and the album_items_delete_file trigger removes the stored file.
create function public.admin_remove_album_item(id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  i public.album_items;
begin
  delete from public.album_items x where x.id = admin_remove_album_item.id returning * into i;
  if not found then raise exception 'album_item_not_found' using errcode = 'P0002'; end if;
  perform private.admin_log(uid, 'album_item', i.id, 'remove',
    jsonb_build_object('plan_id', i.plan_id, 'user_id', i.user_id, 'kind', i.kind, 'report_count', i.reported_count));
end $$;

-- ---------------------------------------------------------------- Notifications

-- Delivery state only. event_key and anything a message could say stay in the database.
create function public.admin_list_notifications(user_id uuid default null, lim integer default 50) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n integer := greatest(1, least(coalesce(admin_list_notifications.lim, 50), 200));
begin
  perform private.require_admin();
  return coalesce((
    select jsonb_agg(x.j order by x.created desc, x.lid)
    from (
      select l.id as lid, l.created_at as created,
        jsonb_build_object(
          'id', l.id, 'user_id', l.user_id, 'user_name', p.display_name, 'kind', l.kind,
          'status', case when l.sent_at is not null then 'sent'
                         when l.created_at <= now() - interval '24 hours' then 'expired'
                         when l.claimed_at is not null then 'claimed' else 'pending' end,
          'plan_id', l.plan_id, 'pick_id', l.pick_id, 'created_at', l.created_at, 'sent_at', l.sent_at
        ) as j
      from public.notification_log l left join public.profiles p on p.id = l.user_id
      where admin_list_notifications.user_id is null or l.user_id = admin_list_notifications.user_id
      order by l.created_at desc, l.id
      limit n
    ) x), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------- Demo data

-- Creates a demo group owned by the first member, with the given existing people as members, one sent plan about four
-- days out on a published, flexible-time experience, RSVPs for everyone, and a couple of bucket items. Everything is
-- recorded in private.demo_entities. The same client_key returns the same group and plans. The plan's push
-- notifications are dropped before anyone can be sent one (the in-app activity item stays), so seeding never
-- pings real phones.
create function public.admin_seed_demo(client_key uuid, member_ids uuid[], group_name text default 'Figo demo crew')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  clean text := trim(admin_seed_demo.group_name);
  members uuid[];
  owner uuid;
  g public.groups;
  ex record;
  ex2 uuid;
  pid uuid;
  start_utc timestamptz;
  i integer;
  who uuid;
  st text;
begin
  if admin_seed_demo.client_key is null then raise exception 'invalid_client_key' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended('admin_seed_demo:' || admin_seed_demo.client_key::text, 0));

  select * into g from public.groups x where x.client_key = admin_seed_demo.client_key;
  if found then
    if not exists (select 1 from private.demo_entities d where d.entity = 'group' and d.entity_id = g.id) then
      raise exception 'client_key_conflict' using errcode = 'P0001';
    end if;
    return jsonb_build_object('group_id', g.id, 'created', false, 'plan_ids', coalesce((
      select jsonb_agg(d.entity_id order by d.entity_id) from private.demo_entities d
      join public.plans pl on pl.id = d.entity_id where d.entity = 'plan' and pl.group_id = g.id), '[]'::jsonb));
  end if;

  if clean is null or length(clean) not between 1 and 50 then raise exception 'invalid_group_name' using errcode = 'P0001'; end if;
  if admin_seed_demo.member_ids is null or cardinality(admin_seed_demo.member_ids) not between 1 and 30
     or array_position(admin_seed_demo.member_ids, null) is not null then
    raise exception 'invalid_members' using errcode = 'P0001';
  end if;
  -- First occurrence order is kept; the first person owns the group.
  select array_agg(m.u order by m.ord) into members from (
    select u, min(ord) as ord from unnest(admin_seed_demo.member_ids) with ordinality t(u, ord) group by u) m;
  if (select count(*) from public.profiles p where p.id = any (members) and p.display_name is not null) <> cardinality(members) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;
  owner := members[1];

  select e.id, e.name, e.category, e.price_kind, e.price_min, e.price_max, e.booking_required, e.meeting_point
    into ex from public.experiences e
    where e.status = 'published' and e.timing_kind <> 'fixed' order by e.name, e.id limit 1;
  if not found then raise exception 'experience_not_found' using errcode = 'P0001'; end if;

  insert into public.groups (name, owner_id, client_key) values (clean, owner, admin_seed_demo.client_key) returning * into g;
  insert into private.demo_entities (entity, entity_id) values ('group', g.id);
  insert into public.group_members (group_id, user_id, role)
    select g.id, m, case when m = owner then 'owner' else 'member' end from unnest(members) m;

  start_utc := private.local_to_utc((((now() at time zone 'America/Chicago')::date + 4) + time '18:00')::timestamp);
  insert into public.plans (group_id, organizer_id, experience_id, experience_name, experience_category, state, current_revision, client_key)
    values (g.id, owner, ex.id, ex.name, ex.category, 'sent', 1, md5(admin_seed_demo.client_key::text || ':plan')::uuid)
    returning id into pid;
  insert into private.demo_entities (entity, entity_id) values ('plan', pid);
  insert into public.plan_revisions (plan_id, revision, start_at, end_at, time_zone, meeting_point, note, price_snapshot, booking_required)
    values (pid, 1, start_utc, start_utc + interval '2 hours', 'America/Chicago', coalesce(nullif(btrim(ex.meeting_point), ''), 'Main entrance'),
            null, jsonb_build_object('kind', ex.price_kind, 'min', ex.price_min, 'max', ex.price_max),
            coalesce(ex.booking_required, false));
  i := 0;
  foreach who in array members loop
    i := i + 1;
    st := case when i <= 2 then 'going' when i = 4 then 'cant_go' else 'awaiting' end;
    insert into public.rsvps (plan_id, user_id, status, revision) values (pid, who, st, 1);
  end loop;
  delete from public.notification_log l where l.plan_id = pid;

  insert into public.bucket_items (group_id, experience_id, user_id) values (g.id, ex.id, members[1]);
  select e.id into ex2 from public.experiences e where e.status = 'published' and e.id <> ex.id order by e.name, e.id limit 1;
  if ex2 is not null then
    insert into public.bucket_items (group_id, experience_id, user_id) values (g.id, ex2, members[least(2, cardinality(members))]);
  end if;

  perform private.admin_log(uid, 'demo', g.id, 'seed',
    jsonb_build_object('plan_id', pid, 'member_count', cardinality(members)));
  return jsonb_build_object('group_id', g.id, 'created', true, 'plan_ids', jsonb_build_array(pid));
end $$;

-- Deletes only what private.demo_entities names, plus what hangs off those rows: the demo group's memberships,
-- join codes, bucket items and saves, and each demo plan's revisions, RSVPs, outbox rows, activity items, album
-- items, reports and attendance. People, profiles and every other group and plan are never touched. A demo group
-- that still has something this function does not own (a pick or a round someone started in it, a plan that was
-- not seeded) is left in place and counted under skipped, and so are the plans it holds.
create function public.admin_reset_demo() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  d record;
  pids uuid[];
  n_groups integer := 0;
  n_plans integer := 0;
  n_rsvps integer := 0;
  n_members integer := 0;
  skipped integer := 0;
  k integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('admin_reset_demo', 0));

  for d in select x.entity_id from private.demo_entities x where x.entity = 'group' order by x.created_at, x.entity_id loop
    begin
      select coalesce(array_agg(pl.id), '{}') into pids from public.plans pl
        where pl.group_id = d.entity_id and pl.id in (select y.entity_id from private.demo_entities y where y.entity = 'plan');
      delete from private.plan_links where plan_id = any (pids);
      delete from private.send_plan_requests where plan_id = any (pids);
      delete from public.rsvps where plan_id = any (pids);
      get diagnostics k = row_count; n_rsvps := n_rsvps + k;
      delete from public.plan_revisions where plan_id = any (pids);
      delete from public.plans where id = any (pids);
      get diagnostics k = row_count; n_plans := n_plans + k;
      delete from private.demo_entities y where y.entity = 'plan' and y.entity_id = any (pids);
      delete from public.join_codes where group_id = d.entity_id;
      delete from public.group_members where group_id = d.entity_id;
      get diagnostics k = row_count; n_members := n_members + k;
      delete from public.groups where id = d.entity_id;
      get diagnostics k = row_count; n_groups := n_groups + k;
      delete from private.demo_entities y where y.entity = 'group' and y.entity_id = d.entity_id;
    exception when foreign_key_violation then
      skipped := skipped + 1;
    end;
  end loop;

  -- Seeded plans whose group is no longer tracked.
  for d in select x.entity_id from private.demo_entities x where x.entity = 'plan' order by x.created_at, x.entity_id loop
    begin
      delete from private.plan_links where plan_id = d.entity_id;
      delete from private.send_plan_requests where plan_id = d.entity_id;
      delete from public.rsvps where plan_id = d.entity_id;
      get diagnostics k = row_count; n_rsvps := n_rsvps + k;
      delete from public.plan_revisions where plan_id = d.entity_id;
      delete from public.plans where id = d.entity_id;
      get diagnostics k = row_count; n_plans := n_plans + k;
      delete from private.demo_entities y where y.entity = 'plan' and y.entity_id = d.entity_id;
    exception when foreign_key_violation then
      skipped := skipped + 1;
    end;
  end loop;

  perform private.admin_log(uid, 'demo', null, 'reset',
    jsonb_build_object('groups', n_groups, 'plans', n_plans, 'rsvps', n_rsvps, 'members', n_members, 'skipped', skipped));
  return jsonb_build_object('groups', n_groups, 'plans', n_plans, 'rsvps', n_rsvps, 'members', n_members, 'skipped', skipped);
end $$;

-- ---------------------------------------------------------------- Grants

revoke all on function
  public.admin_list_users(text, integer, integer), public.admin_get_user(uuid), public.admin_update_user(uuid, text),
  public.admin_set_admin(uuid, boolean),
  public.admin_list_groups(text, boolean, integer, integer), public.admin_get_group(uuid),
  public.admin_update_group(uuid, text), public.admin_set_group_archived(uuid, boolean),
  public.admin_add_group_member(uuid, uuid, text), public.admin_remove_group_member(uuid, uuid),
  public.admin_transfer_group_owner(uuid, uuid),
  public.admin_list_plans(uuid, text, integer, integer), public.admin_get_plan(uuid), public.admin_cancel_plan(uuid, text),
  public.admin_list_picks(uuid),
  public.admin_list_album_items(uuid, boolean, integer, integer), public.admin_remove_album_item(uuid),
  public.admin_list_notifications(uuid, integer),
  public.admin_seed_demo(uuid, uuid[], text), public.admin_reset_demo()
  from public, anon;
grant execute on function
  public.admin_list_users(text, integer, integer), public.admin_get_user(uuid), public.admin_update_user(uuid, text),
  public.admin_set_admin(uuid, boolean),
  public.admin_list_groups(text, boolean, integer, integer), public.admin_get_group(uuid),
  public.admin_update_group(uuid, text), public.admin_set_group_archived(uuid, boolean),
  public.admin_add_group_member(uuid, uuid, text), public.admin_remove_group_member(uuid, uuid),
  public.admin_transfer_group_owner(uuid, uuid),
  public.admin_list_plans(uuid, text, integer, integer), public.admin_get_plan(uuid), public.admin_cancel_plan(uuid, text),
  public.admin_list_picks(uuid),
  public.admin_list_album_items(uuid, boolean, integer, integer), public.admin_remove_album_item(uuid),
  public.admin_list_notifications(uuid, integer),
  public.admin_seed_demo(uuid, uuid[], text), public.admin_reset_demo()
  to authenticated;
commit;
