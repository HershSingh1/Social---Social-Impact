-- TEC-176 (D3 backend): opt-in group location, approximate pins and a midpoint.
-- Build defaults for the open owner decision (minimum group size and age of fixes):
--   * pins and the midpoint are shown only while at least 3 people in the group currently share
--     (private.location_min_sharers) AND the viewer is one of them (reciprocity). Below that, or for a viewer who has
--     not opted in, nothing comes back but a state ('not_enough_sharers' / 'not_sharing') and no count, so one
--     person's coarse spot is never exposed by asking a small group;
--   * a fix lives 24 hours (private.location_ttl) and is then ignored by every read and deleted by the purge job;
--   * one person's spot for one group can move at most once per 30 seconds (private.location_min_interval).
-- Changing any of them is a one-line change to those three functions.
-- 1. group_location_shares: one row = "this person shares an approximate spot with this group". Off by default (no row).
--    Only a coarse position is stored: the phone's position is snapped to a 0.01 degree grid (about 1 km) on the
--    server, so the exact position never reaches a table, a log or another phone. Clients cannot read coordinates at
--    all; the only way to see anyone's pin is group_location_pins.
-- 2. set_group_location(group_id, sharing, lat, lng): turn sharing on (with a fix) or off. Off deletes the row.
-- 3. The row ends with the membership (leave, removal, block, account deletion), like calendar_shares, and rejoining
--    or being allowed back starts with sharing off.
-- 4. group_location_marks: the time of the last On per person and group, kept outside the deletable share row so that
--    turning Off and On again cannot dodge the 30 second throttle. It holds no position, is private (no client
--    access at all) and is purged with the expired fixes.
-- Device location permission is the app's business and separate from this opt-in; the server only ever sees a fix
-- the person chose to send for one group.
begin;

create function private.location_ttl() returns interval language sql immutable set search_path = '' as $$ select interval '24 hours' $$;
create function private.location_min_sharers() returns integer language sql immutable set search_path = '' as $$ select 3 $$;
create function private.location_min_interval() returns interval language sql immutable set search_path = '' as $$ select interval '30 seconds' $$;
revoke all on function private.location_ttl(), private.location_min_sharers(), private.location_min_interval() from public, anon;
grant execute on function private.location_ttl(), private.location_min_sharers(), private.location_min_interval() to authenticated;

-- Nearest node of a 0.01 degree grid. Two people in the same cell get the same point.
create function private.coarse_degrees(x double precision) returns double precision
language sql immutable set search_path = '' as $$ select (round(x::numeric / 0.01) * 0.01)::double precision $$;
revoke all on function private.coarse_degrees(double precision) from public, anon, authenticated;

-- "Maya Kim" -> "MK" (max 2) or "M" (max 1); never an empty string.
create function private.initials(name text, max_letters integer) returns text
language sql immutable set search_path = '' as $$
  select coalesce(nullif(upper(string_agg(left(w, 1), '' order by ord)), ''), '?')
  from regexp_split_to_table(trim(coalesce(name, '')), '\s+') with ordinality t(w, ord)
  where w <> '' and ord <= max_letters
$$;
revoke all on function private.initials(text, integer) from public, anon, authenticated;

create table public.group_location_shares (
  user_id uuid not null references public.profiles(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (user_id, group_id),
  foreign key (group_id, user_id) references public.group_members(group_id, user_id) on delete cascade
);
create index group_location_shares_group on public.group_location_shares(group_id, expires_at);

alter table public.group_location_shares enable row level security;
revoke all on table public.group_location_shares from public, anon, authenticated;
-- No lat/lng column is granted: even a person's own coordinates are not readable, only that sharing is on.
grant select (user_id, group_id, updated_at, expires_at) on table public.group_location_shares to authenticated;
create policy own_location_shares on public.group_location_shares for select to authenticated
  using (user_id = (select auth.uid()) and expires_at > now());

-- Throttle marker: no coordinates, only when this person last turned this group On. Survives Off.
create table private.group_location_marks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  last_set_at timestamptz not null,
  primary key (user_id, group_id)
);
alter table private.group_location_marks enable row level security;
revoke all on table private.group_location_marks from public, anon, authenticated;

-- sharing = true needs a fix and stores only its coarse form; repeating it after 30 seconds refreshes the 24 hours.
-- Throttle: inside 30 seconds of the last On, the same coarse spot is accepted as a no-op (a retry) and anything else,
-- including On right after Off, is refused with too_many_updates, so a client cannot trace a person's movements through
-- the pin by toggling. The last-On time lives in private.group_location_marks, not in the deletable share row.
-- sharing = false deletes the row (and so the pin) and ignores lat and lng.
-- The membership row is locked (FOR SHARE) first, so a concurrent removal either finishes before this call (refused)
-- or waits for it and then deletes the new row through the membership trigger: no orphan share outlives a removal.
create function public.set_group_location(group_id uuid, sharing boolean,
  lat double precision default null, lng double precision default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  clat double precision; clng double precision; last_set timestamptz; cur_lat double precision; cur_lng double precision;
begin
  if set_group_location.sharing is null then raise exception 'invalid_sharing' using errcode = 'P0001'; end if;
  perform 1 from public.group_members m
    where m.group_id = set_group_location.group_id and m.user_id = uid and m.removed_at is null and not m.blocked for share;
  if not found then raise exception 'not_a_member' using errcode = '42501'; end if;
  if not set_group_location.sharing then
    delete from public.group_location_shares s where s.user_id = uid and s.group_id = set_group_location.group_id;
    return;
  end if;
  if set_group_location.lat is null or set_group_location.lng is null
     or not (set_group_location.lat between -90 and 90) or not (set_group_location.lng between -180 and 180) then
    raise exception 'invalid_location' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.groups g where g.id = set_group_location.group_id and g.archived_at is not null) then
    raise exception 'group_archived' using errcode = 'P0001';
  end if;
  clat := private.coarse_degrees(set_group_location.lat);
  clng := private.coarse_degrees(set_group_location.lng);
  select k.last_set_at into last_set from private.group_location_marks k
    where k.user_id = uid and k.group_id = set_group_location.group_id for update;
  select s.lat, s.lng into cur_lat, cur_lng from public.group_location_shares s
    where s.user_id = uid and s.group_id = set_group_location.group_id and s.expires_at > now() for update;
  if last_set is not null and last_set > now() - private.location_min_interval() then
    if cur_lat = clat and cur_lng = clng then return; end if;
    raise exception 'too_many_updates' using errcode = 'P0001';
  end if;
  insert into public.group_location_shares (user_id, group_id, lat, lng, updated_at, expires_at)
    values (uid, set_group_location.group_id, clat, clng, now(), now() + private.location_ttl())
    on conflict on constraint group_location_shares_pkey do update
      set lat = excluded.lat, lng = excluded.lng, updated_at = excluded.updated_at, expires_at = excluded.expires_at;
  insert into private.group_location_marks (user_id, group_id, last_set_at) values (uid, set_group_location.group_id, now())
    on conflict on constraint group_location_marks_pkey do update set last_set_at = excluded.last_set_at;
end $$;
revoke all on function public.set_group_location(uuid, boolean, double precision, double precision) from public, anon;
grant execute on function public.set_group_location(uuid, boolean, double precision, double precision) to authenticated;

-- What a member of the group may see: approximate pins (an initial, never a name or id) and a midpoint of the pins
-- that exist right now. Nothing at all is returned unless (a) at least private.location_min_sharers people currently
-- share with the group and (b) the viewer is one of them. Otherwise the answer is an empty list plus a state the app
-- shows in words: 'not_sharing' (the viewer has not opted in) or 'not_enough_sharers'. The state carries no count, so
-- a small group cannot be probed for who is in. Pins are ordered by their coarse coordinates, never by user id, so the
-- position in the list is not a stable handle for one person across calls.
create function private.current_location_sharers(gid uuid)
returns table (user_id uuid, lat double precision, lng double precision, display_name text)
language sql stable security definer set search_path = '' as $$
  select s.user_id, s.lat, s.lng, p.display_name
  from public.group_location_shares s
  join public.groups g on g.id = s.group_id and g.archived_at is null
  join public.group_members m on m.group_id = s.group_id and m.user_id = s.user_id and m.removed_at is null and not m.blocked
  join public.profiles p on p.id = s.user_id
  where s.group_id = gid and s.expires_at > now()
$$;
revoke all on function private.current_location_sharers(uuid) from public, anon, authenticated;

create function public.group_location_pins(group_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  pins jsonb; n integer; me boolean; mlat double precision; mlng double precision;
begin
  if not private.is_group_member(group_location_pins.group_id) then raise exception 'not_a_member' using errcode = '42501'; end if;
  select count(*)::integer, coalesce(bool_or(c.user_id = uid), false) into n, me
    from private.current_location_sharers(group_location_pins.group_id) c;
  if not me then
    return jsonb_build_object('state', 'not_sharing', 'min_sharers', private.location_min_sharers(), 'pins', '[]'::jsonb, 'midpoint', null);
  end if;
  if n < private.location_min_sharers() then
    return jsonb_build_object('state', 'not_enough_sharers', 'min_sharers', private.location_min_sharers(), 'pins', '[]'::jsonb, 'midpoint', null);
  end if;
  select jsonb_agg(jsonb_build_object('initial', private.initials(c.display_name, 1), 'lat', c.lat, 'lng', c.lng, 'mine', c.user_id = uid)
           order by c.lat, c.lng, private.initials(c.display_name, 1)),
         avg(c.lat), avg(c.lng)
    into pins, mlat, mlng
    from private.current_location_sharers(group_location_pins.group_id) c;
  return jsonb_build_object('state', 'ready', 'min_sharers', private.location_min_sharers(), 'pins', pins,
    'midpoint', jsonb_build_object('lat', round(mlat::numeric, 3), 'lng', round(mlng::numeric, 3)));
end $$;
revoke all on function public.group_location_pins(uuid) from public, anon;
grant execute on function public.group_location_pins(uuid) to authenticated;

-- Membership ends by leave_group, remove_member, a block or delete_account: the pin goes with it, so none of those
-- function bodies change. Coming back (rejoin through a code, or allow_back) also clears any share, so it starts off
-- even if a row somehow survived.
create function private.end_group_location_share() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' or new.removed_at is not null or new.blocked
     or old.removed_at is not null or old.blocked then
    delete from public.group_location_shares s where s.user_id = old.user_id and s.group_id = old.group_id;
  end if;
  return null;
end $$;
revoke all on function private.end_group_location_share() from public, anon, authenticated;
create trigger end_group_location_share after update or delete on public.group_members
  for each row execute function private.end_group_location_share();

-- Expired fixes are already invisible to every read; this deletes them, and the throttle markers once their 30 seconds
-- are over (the return value counts fixes only). Cron role only.
create function public.purge_expired_group_locations() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.group_location_shares s
    where s.expires_at <= now() or exists (select 1 from public.groups g where g.id = s.group_id and g.archived_at is not null);
  get diagnostics n = row_count;
  delete from private.group_location_marks k where k.last_set_at <= now() - private.location_min_interval();
  return n;
end $$;
revoke all on function public.purge_expired_group_locations() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('purge-group-locations', '*/10 * * * *', 'select public.purge_expired_group_locations()');
  else
    raise notice 'pg_cron not available: purge-group-locations not scheduled';
  end if;
end $$;
commit;
