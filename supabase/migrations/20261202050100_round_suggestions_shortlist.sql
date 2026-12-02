-- TEC-166 (PLAN-4 backend): suggestions for the committed window, the organizer's shortlist, and opening the vote.
-- Additive; no existing table, policy or function changes. Contract: app/src/features/rounds/contract.ts.
--   * Time fit. Fixed: a listed session (G6, America/Chicago wall clock) lies wholly inside the window. Flexible: open on
--     every local day the window touches, read from hours_text the way discovery/dates.ts openWeekdays does (G17), and
--     duration_min, when listed, no longer than the window. Unknown timing, and fixed with no sessions, never fit.
--   * Budget (N5): hidden on the same rule as group_budget_hidden (3+ opted-in caps, lowest price above the lowest cap).
--   * round_shortlist: what the organizer has added to the vote, at most 5, frozen when the vote opens.
--   * round_time_candidates: the vote's time options. Opening adds the committed window as ordinal 1.
--   * open_round_vote links a pick (one option per activity, proposed at the window start) and moves the round to voting.
begin;

create table public.round_shortlist (
  round_id uuid not null references public.planning_rounds(id) on delete cascade,
  experience_id uuid not null references public.experiences(id) on delete cascade,
  position integer not null check (position >= 1),
  option_id uuid unique references public.pick_options(id) on delete set null,
  added_by uuid references public.profiles(id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (round_id, experience_id),
  unique (round_id, position)
);

create table public.round_time_candidates (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.planning_rounds(id) on delete cascade,
  window_id uuid,
  start_at timestamptz not null,
  end_at timestamptz not null,
  ordinal integer not null check (ordinal >= 1),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (end_at > start_at),
  constraint round_time_candidates_interval unique (round_id, start_at, end_at),
  unique (round_id, ordinal),
  unique (round_id, id),
  foreign key (round_id, window_id) references public.round_windows(round_id, id)
);

alter table public.planning_rounds add column vote_client_key uuid, add column vote_opened_at timestamptz,
  add column vote_rules_version integer check (vote_rules_version >= 2);

alter table public.round_shortlist enable row level security;
alter table public.round_time_candidates enable row level security;
revoke all on table public.round_shortlist, public.round_time_candidates from public, anon, authenticated;
grant select on table public.round_shortlist, public.round_time_candidates to authenticated;
create policy round_member_shortlist on public.round_shortlist for select to authenticated
  using (private.is_round_member(round_id));
create policy round_member_time_candidates on public.round_time_candidates for select to authenticated
  using (private.is_round_member(round_id));

-- Weekdays (0 Sunday to 6 Saturday) a flexible listing is open. Port of openWeekdays in discovery/dates.ts.
create function private.open_weekdays(hours text) returns integer[]
language plpgsql immutable set search_path = '' as $$
declare
  t text := lower(btrim(coalesce(hours, '')));
  day constant text := '\y(sun|mon|tue|wed|thu|fri|sat)(?:day|s|sday|nesday|r|rs|rsday|urday)?s?\.?\y';
  closed_re constant text := 'closed(?:\s+on)?\s+' || day;
  range_re constant text := day || '\s*(?:-|–|—|to|through|thru)\s*' || day;
  names constant text[] := array['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  closed integer[] := '{}'; open integer[] := '{}'; m text[]; a integer; b integer;
begin
  if t = '' then return '{}'; end if;
  for m in select regexp_matches(t, closed_re, 'g') loop closed := closed || (array_position(names, m[1]) - 1); end loop;
  t := regexp_replace(t, closed_re, ' ', 'g');
  for m in select regexp_matches(t, range_re, 'g') loop
    a := array_position(names, m[1]) - 1;
    b := array_position(names, m[2]) - 1;
    loop open := open || a; exit when a = b; a := (a + 1) % 7; end loop;
  end loop;
  t := regexp_replace(t, range_re, ' ', 'g');
  for m in select regexp_matches(t, day, 'g') loop open := open || (array_position(names, m[1]) - 1); end loop;
  if t ~ '\yweekdays\y' then open := open || array[1, 2, 3, 4, 5]; end if;
  if t ~ '\yweekends\y' then open := open || array[0, 6]; end if;
  if t ~ '\y(daily|every day|7 days)\y' or cardinality(open) = 0 then open := open || array[0, 1, 2, 3, 4, 5, 6]; end if;
  return array(select distinct d from unnest(open) d where d <> all (closed) order by d);
end $$;
revoke all on function private.open_weekdays(text) from public, anon, authenticated;

-- How a listing fits [w_start, w_end): the earliest session inside it for fixed timing, {} for flexible, null for no fit.
create function private.round_fit(e public.experiences, w_start timestamptz, w_end timestamptz, tz text) returns jsonb
language sql stable set search_path = '' as $$
  select case e.timing_kind
    when 'fixed' then (
      select jsonb_build_object('start_at', private.round_instant(s.start_at), 'end_at', private.round_instant(s.end_at))
      from (select ((x ->> 'start_local')::timestamp at time zone 'America/Chicago') as start_at,
                   ((x ->> 'end_local')::timestamp at time zone 'America/Chicago') as end_at
            from jsonb_array_elements(coalesce(e.sessions, '[]')) x) s
      where s.start_at >= w_start and s.end_at <= w_end order by s.start_at limit 1)
    when 'flexible' then (
      select '{}'::jsonb
      where (e.duration_min is null or e.duration_min * interval '1 minute' <= w_end - w_start)
        and not exists (
          select 1 from generate_series((w_start at time zone tz)::date,
                                        ((w_end - interval '1 microsecond') at time zone tz)::date, interval '1 day') d
          where extract(dow from d)::integer <> all (private.open_weekdays(e.hours_text))))
  end $$;
revoke all on function private.round_fit(public.experiences, timestamptz, timestamptz, text) from public, anon, authenticated;

-- The lowest opted-in cap of the group's active members, or null with fewer than 3 (N5). Never leaves the server.
create function private.round_budget_floor(gid uuid) returns numeric
language sql stable set search_path = '' as $$
  select case when count(*) >= 3 then min(p.budget_cap) end
  from public.group_members m join public.profiles p on p.id = m.user_id
  where m.group_id = gid and m.removed_at is null and not m.blocked and p.budget_opt_in and p.budget_cap is not null $$;
revoke all on function private.round_budget_floor(uuid) from public, anon, authenticated;

create function private.round_budget_hidden(e public.experiences, floor numeric) returns boolean
language sql immutable set search_path = '' as $$
  select floor is not null and e.price_kind in ('exact', 'estimated') and e.price_min > floor $$;
revoke all on function private.round_budget_hidden(public.experiences, numeric) from public, anon, authenticated;

-- Published listings that fit one of this round's committed windows, best first: the round's own activities, then
-- more Yes and Maybe quiz answers from eligible members, then name and id. Scores are never returned.
-- filters: {activity: category | 'all', price: 'any' | 'free' | 'under25' | 'under50', include_unknown_prices: bool},
-- the discovery filters. cursor is the opaque next_cursor of the previous page.
create function public.list_round_suggestions(round_id uuid, window_id uuid, filters jsonb default '{}',
  cursor text default null, "limit" integer default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r public.planning_rounds; w public.round_windows; elig uuid[]; f jsonb := coalesce(filters, '{}');
  activity text; price text; cap numeric; include_unknown boolean; floor numeric; skip integer; lim integer;
  items jsonb; more boolean;
begin
  perform public.require_profile();
  select * into r from public.planning_rounds p where p.id = list_round_suggestions.round_id;
  if not found then raise exception 'round_not_found' using errcode = 'P0001'; end if;
  if not private.is_round_member(r.id) then raise exception 'not_a_member' using errcode = '42501'; end if;
  select * into w from public.round_windows x where x.id = list_round_suggestions.window_id and x.round_id = r.id;
  if not found then raise exception 'window_not_found' using errcode = 'P0001'; end if;

  if jsonb_typeof(f) <> 'object'
     or exists (select 1 from jsonb_object_keys(f) k where k not in ('activity', 'price', 'include_unknown_prices'))
     or jsonb_typeof(f -> 'activity') not in ('string')
     or jsonb_typeof(f -> 'price') not in ('string')
     or jsonb_typeof(f -> 'include_unknown_prices') not in ('boolean')
     or coalesce(f ->> 'price', 'any') not in ('any', 'free', 'under25', 'under50')
     or length(f ->> 'activity') > 50 then
    raise exception 'invalid_filters' using errcode = 'P0001';
  end if;
  activity := coalesce(f ->> 'activity', 'all');
  price := coalesce(f ->> 'price', 'any');
  cap := case price when 'free' then 0 when 'under25' then 25 when 'under50' then 50 end;
  include_unknown := coalesce((f ->> 'include_unknown_prices')::boolean, true);
  if list_round_suggestions.cursor is not null and list_round_suggestions.cursor !~ '^\d{1,6}$' then
    raise exception 'invalid_cursor' using errcode = 'P0001';
  end if;
  skip := coalesce(list_round_suggestions.cursor::integer, 0);
  lim := coalesce(list_round_suggestions."limit", 20);
  if lim not between 1 and 50 then raise exception 'invalid_limit' using errcode = 'P0001'; end if;

  elig := private.round_eligible(r.id);
  floor := private.round_budget_floor(r.group_id);

  with c as (
    select e.id, e.name, e.category, e.area, e.image_url, e.price_kind, e.price_min, e.price_max, e.timing_kind,
      e.duration_min, private.round_fit(e, w.start_at, w.end_at, r.time_zone) as fit,
      exists (select 1 from public.round_activities a where a.round_id = r.id and a.experience_id = e.id) as in_round,
      exists (select 1 from public.round_shortlist s where s.round_id = r.id and s.experience_id = e.id) as selected,
      (select count(*) filter (where q.value = 'yes') * 2 + count(*) filter (where q.value = 'maybe')
       from public.round_quiz_answers q where q.round_id = r.id and q.experience_id = e.id and q.user_id = any (elig)) as score
    from public.experiences e
    where e.status = 'published' and (activity = 'all' or e.category = activity)
      and not private.round_budget_hidden(e, floor)
      and (cap is null or case when e.price_kind = 'free' then 0 when e.price_kind = 'unknown' then null
                               else coalesce(e.price_max, e.price_min) end <= cap
           or (include_unknown and (e.price_kind = 'unknown' or coalesce(e.price_max, e.price_min) is null)))
  ), page as (
    select * from c where c.fit is not null
    order by c.in_round desc, c.score desc, c.name, c.id offset skip limit lim + 1
  ), numbered as (select page.*, row_number() over (order by in_round desc, score desc, name, id) as n from page)
  select coalesce(jsonb_agg(jsonb_build_object('experience_id', x.id, 'name', x.name, 'category', x.category,
      'area', x.area, 'image_url', x.image_url, 'price_kind', x.price_kind, 'price_min', x.price_min,
      'price_max', x.price_max, 'timing_kind', x.timing_kind, 'duration_min', x.duration_min,
      'session', nullif(x.fit, '{}'::jsonb), 'in_round', x.in_round, 'selected', x.selected) order by x.n)
      filter (where x.n <= lim), '[]'), count(*) > lim
    into items, more from numbered x;

  return jsonb_build_object('items', items, 'next_cursor', case when more then (skip + lim)::text end,
    'window', jsonb_build_object('window_id', w.id, 'start_at', private.round_instant(w.start_at),
      'end_at', private.round_instant(w.end_at)),
    'version', r.version);
end $$;
revoke all on function public.list_round_suggestions(uuid, uuid, jsonb, text, integer) from public, anon;
grant execute on function public.list_round_suggestions(uuid, uuid, jsonb, text, integer) to authenticated;

-- Loads the round for an organizer write while shortlisting, locked.
create function private.round_for_shortlist(rid uuid) returns public.planning_rounds
language plpgsql security definer set search_path = '' as $$
declare r public.planning_rounds;
begin
  select * into r from public.planning_rounds p where p.id = rid for update;
  if not found then raise exception 'round_not_found' using errcode = 'P0001'; end if;
  if not private.is_round_member(rid) then raise exception 'not_a_member' using errcode = '42501'; end if;
  if r.organizer_id <> (select auth.uid()) then raise exception 'not_organizer' using errcode = '42501'; end if;
  return r;
end $$;
revoke all on function private.round_for_shortlist(uuid) from public, anon, authenticated;

create function private.round_shortlist_ids(rid uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(s.experience_id order by s.position), '[]') from public.round_shortlist s where s.round_id = rid $$;
revoke all on function private.round_shortlist_ids(uuid) from public, anon, authenticated;

-- Adds an activity to the vote or takes it off. Organizer only, while shortlisting. The activity must be published,
-- fit the committed window and not be hidden by the group budget. Asking for the state it is already in returns the
-- shortlist at any version; a change is compare-and-set on the round version (stale_round, current version in detail).
create function public.set_round_shortlist(round_id uuid, experience_id uuid, selected boolean, expected_version integer)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  r public.planning_rounds; e public.experiences; present boolean;
begin
  r := private.round_for_shortlist(set_round_shortlist.round_id);
  if r.stage <> 'shortlisting' then raise exception 'shortlist_closed' using errcode = 'P0001'; end if;
  if set_round_shortlist.selected is null or set_round_shortlist.experience_id is null then
    raise exception 'invalid_shortlist' using errcode = 'P0001';
  end if;
  present := exists (select 1 from public.round_shortlist s
                     where s.round_id = r.id and s.experience_id = set_round_shortlist.experience_id);
  if present = set_round_shortlist.selected then
    return jsonb_build_object('experience_ids', private.round_shortlist_ids(r.id), 'version', r.version);
  end if;
  if expected_version is distinct from r.version then
    raise exception 'stale_round' using errcode = 'P0001', detail = r.version::text;
  end if;

  if set_round_shortlist.selected then
    select * into e from public.experiences x where x.id = set_round_shortlist.experience_id and x.status = 'published';
    if not found then raise exception 'experience_not_found' using errcode = 'P0001'; end if;
    if private.round_fit(e, r.selected_start_at, r.selected_end_at, r.time_zone) is null
       or private.round_budget_hidden(e, private.round_budget_floor(r.group_id)) then
      raise exception 'not_compatible' using errcode = 'P0001';
    end if;
    if (select count(*) from public.round_shortlist s where s.round_id = r.id) >= 5 then
      raise exception 'shortlist_full' using errcode = 'P0001';
    end if;
    insert into public.round_shortlist (round_id, experience_id, position, added_by)
      select r.id, e.id, coalesce(max(s.position), 0) + 1, uid from public.round_shortlist s where s.round_id = r.id;
  else
    delete from public.round_shortlist s where s.round_id = r.id and s.experience_id = set_round_shortlist.experience_id;
  end if;
  update public.planning_rounds p set version = p.version + 1 where p.id = r.id returning p.version into r.version;
  return jsonb_build_object('experience_ids', private.round_shortlist_ids(r.id), 'version', r.version);
end $$;
revoke all on function public.set_round_shortlist(uuid, uuid, boolean, integer) from public, anon;
grant execute on function public.set_round_shortlist(uuid, uuid, boolean, integer) to authenticated;

-- Freezes the shortlist and opens the vote. Organizer only. Needs 2 to 5 shortlisted activities, every one still
-- published and fitting the committed window, a vote deadline still ahead, and no other open pick in the group.
-- Adds the committed window as time candidate 1 and links a pick whose options are the shortlist in order, each
-- proposed at the window start, with the round's eligible members as voters. A retry with the same client_key returns
-- the original result at any version; a key already used for another pick is refused.
create function public.open_round_vote(round_id uuid, expected_version integer, client_key uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  r public.planning_rounds; n integer; pid uuid; existing uuid; item record; oid uuid; i integer := 0;
begin
  if open_round_vote.client_key is null then raise exception 'client_key_required' using errcode = 'P0001'; end if;
  r := private.round_for_shortlist(open_round_vote.round_id);
  if r.vote_client_key = open_round_vote.client_key then
    return jsonb_build_object('pick_id', r.pick_id, 'stage', r.stage, 'version', r.version);
  end if;
  if r.stage <> 'shortlisting' then raise exception 'shortlist_closed' using errcode = 'P0001'; end if;
  if expected_version is distinct from r.version then
    raise exception 'stale_round' using errcode = 'P0001', detail = r.version::text;
  end if;
  if exists (select 1 from public.picks p where p.client_key = open_round_vote.client_key) then
    raise exception 'client_key_reused' using errcode = 'P0001';
  end if;

  n := (select count(*) from public.round_shortlist s where s.round_id = r.id);
  if n not between 2 and 5 then raise exception 'invalid_shortlist_size' using errcode = 'P0001', detail = n::text; end if;
  if exists (select 1 from public.round_shortlist s join public.experiences e on e.id = s.experience_id
             where s.round_id = r.id and (e.status <> 'published'
               or private.round_fit(e, r.selected_start_at, r.selected_end_at, r.time_zone) is null)) then
    raise exception 'shortlist_incompatible' using errcode = 'P0001';
  end if;
  if r.vote_by <= now() then raise exception 'vote_deadline_passed' using errcode = 'P0001'; end if;

  -- The lock create_pick takes, so the one_open_pick index never surfaces as a raw error.
  perform 1 from public.groups g where g.id = r.group_id for update;
  select p.id into existing from public.picks p where p.group_id = r.group_id and p.state = 'open';
  if existing is not null then raise exception 'open_pick_exists' using errcode = 'P0001', detail = existing::text; end if;

  insert into public.picks (group_id, organizer_id, client_key, title, deadline)
    values (r.group_id, uid, open_round_vote.client_key, r.title, r.vote_by) returning id into pid;
  for item in select x.experience_id from public.round_shortlist x where x.round_id = r.id order by x.position loop
    i := i + 1;
    insert into public.pick_options (pick_id, experience_id, proposed_start, position)
      values (pid, item.experience_id, r.selected_start_at, i) returning id into oid;
    insert into public.option_tallies (option_id) values (oid);
    update public.round_shortlist x set option_id = oid where x.round_id = r.id and x.experience_id = item.experience_id;
  end loop;
  insert into public.pick_voter_status (pick_id, user_id) select pid, u from unnest(private.round_eligible(r.id)) u;
  insert into public.round_time_candidates (round_id, window_id, start_at, end_at, ordinal, created_by)
    values (r.id, r.selected_window_id, r.selected_start_at, r.selected_end_at, 1, uid);

  update public.planning_rounds p set stage = 'voting', pick_id = pid, version = p.version + 1,
      vote_client_key = open_round_vote.client_key, vote_opened_at = now(), vote_rules_version = 2
    where p.id = r.id returning * into r;
  return jsonb_build_object('pick_id', r.pick_id, 'stage', r.stage, 'version', r.version);
end $$;
revoke all on function public.open_round_vote(uuid, integer, uuid) from public, anon;
grant execute on function public.open_round_vote(uuid, integer, uuid) to authenticated;

commit;
