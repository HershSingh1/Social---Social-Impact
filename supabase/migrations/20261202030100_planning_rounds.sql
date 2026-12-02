-- TEC-161 (PLAN-1a backend): v2 planning rounds. Additive only; no existing table, policy or function changes.
-- Contract and reference logic: app/src/features/rounds/{contract,overlap}.ts. Golden fixtures: fixtures/golden.ts.
--   * planning_rounds: one per outing being planned, at most one active per group. contract_version 2.
--   * round_members: who was in the group at start. Access also needs current, unblocked group membership, so a removed
--     or blocked member loses the round at once while their snapshot row stays.
--   * round_activities, round_quiz_answers: per-round Yes/Maybe/No. Never touches interests.
--   * round_slots, round_availability: hourly cells and private Free/Busy. No row means unknown.
--   * private.app_flags 'v2_rounds' (off): start_round refuses new rounds until it is on. Retries and reads keep working.
-- Answers are readable by their owner only (C1, N1); members read the aggregate through get_round_overlap.
begin;

create table private.app_flags (name text primary key, enabled boolean not null default false);
revoke all on table private.app_flags from public, anon, authenticated;
insert into private.app_flags (name, enabled) values ('v2_rounds', false);

create function public.v2_rounds_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select f.enabled from private.app_flags f where f.name = 'v2_rounds'), false) $$;
revoke all on function public.v2_rounds_enabled() from public, anon;
grant execute on function public.v2_rounds_enabled() to authenticated;

create table public.planning_rounds (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id),
  organizer_id uuid not null references public.profiles(id) on delete cascade,
  contract_version integer not null default 2 check (contract_version >= 2),
  mode text not null check (mode in ('quiz', 'find_time', 'fixed')),
  title text not null check (length(btrim(title)) between 1 and 80),
  description text check (length(description) <= 500),
  start_date date not null,
  end_date date not null,
  time_zone text not null,
  duration_min integer not null default 240 check (duration_min between 60 and 720 and duration_min % 60 = 0),
  day_start_hour integer not null default 10,
  day_end_hour integer not null default 22,
  collect_by timestamptz not null,
  vote_by timestamptz not null,
  repeat_rule text check (repeat_rule in ('weekly', 'every_2_weeks', 'monthly')),
  stage text not null default 'collecting'
    check (stage in ('collecting', 'shortlisting', 'voting', 'confirmed', 'no_votes', 'cancelled')),
  version integer not null default 1 check (version >= 1),
  overlap_version integer not null default 0 check (overlap_version >= 0),
  selected_start_at timestamptz,
  selected_end_at timestamptz,
  pick_id uuid unique references public.picks(id) on delete set null,
  plan_id uuid unique references public.plans(id) on delete set null,
  client_key uuid not null,
  request_hash text not null,
  created_at timestamptz not null default now(),
  unique (organizer_id, client_key),
  constraint planning_rounds_dates check (end_date >= start_date and end_date - start_date < 14),
  constraint planning_rounds_hours check (day_start_hour >= 0 and day_end_hour <= 24 and day_start_hour < day_end_hour
    and duration_min <= (day_end_hour - day_start_hour) * 60),
  constraint planning_rounds_deadlines check (vote_by > collect_by),
  constraint planning_rounds_selection check ((selected_start_at is null) = (selected_end_at is null)
    and (selected_end_at is null or selected_end_at > selected_start_at))
);
create unique index one_active_round on public.planning_rounds(group_id)
  where stage in ('collecting', 'shortlisting', 'voting');
create index planning_rounds_group_stage on public.planning_rounds(group_id, stage, collect_by);

create table public.round_activities (
  round_id uuid not null references public.planning_rounds(id) on delete cascade,
  experience_id uuid not null references public.experiences(id) on delete cascade,
  position integer not null check (position between 1 and 10),
  primary key (round_id, experience_id),
  unique (round_id, position)
);

create table public.round_members (
  round_id uuid not null references public.planning_rounds(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  added_at timestamptz not null default now(),
  quiz_version integer not null default 0 check (quiz_version >= 0),
  quiz_submitted_at timestamptz,
  availability_version integer not null default 0 check (availability_version >= 0),
  availability_submitted_at timestamptz,
  last_availability_mutation uuid,
  primary key (round_id, user_id)
);
create index round_members_user on public.round_members(user_id, round_id);

create table public.round_quiz_answers (
  round_id uuid not null,
  user_id uuid not null,
  experience_id uuid not null,
  value text not null check (value in ('yes', 'maybe', 'no')),
  updated_at timestamptz not null default now(),
  primary key (round_id, user_id, experience_id),
  foreign key (round_id, user_id) references public.round_members(round_id, user_id) on delete cascade,
  foreign key (round_id, experience_id) references public.round_activities(round_id, experience_id) on delete cascade
);

create table public.round_slots (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.planning_rounds(id) on delete cascade,
  start_at timestamptz not null,
  end_at timestamptz not null,
  check (end_at > start_at),
  unique (round_id, start_at),
  unique (round_id, id)
);

-- Composite keys pin a slot and a member to the same round, so an answer can never point across rounds.
create table public.round_availability (
  round_id uuid not null,
  slot_id uuid not null,
  user_id uuid not null,
  status text not null check (status in ('free', 'busy')),
  source text not null default 'manual' check (source in ('manual', 'calendar')),
  updated_at timestamptz not null default now(),
  primary key (slot_id, user_id),
  foreign key (round_id, slot_id) references public.round_slots(round_id, id) on delete cascade,
  foreign key (round_id, user_id) references public.round_members(round_id, user_id) on delete cascade
);
create index round_availability_member on public.round_availability(round_id, user_id);

-- The caller is in the round's snapshot and still an active, unblocked member of its group.
create function private.is_round_member(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.round_members rm
    join public.planning_rounds r on r.id = rm.round_id
    join public.group_members m on m.group_id = r.group_id and m.user_id = rm.user_id
    where rm.round_id = target and rm.user_id = (select auth.uid()) and m.removed_at is null and not m.blocked) $$;
revoke all on function private.is_round_member(uuid) from public, anon;
grant execute on function private.is_round_member(uuid) to authenticated;

-- The denominator: snapshot members who are still active in the group.
create function private.round_eligible(rid uuid) returns uuid[]
language sql stable set search_path = '' as $$
  select coalesce(array_agg(rm.user_id order by rm.user_id), '{}') from public.round_members rm
  join public.planning_rounds r on r.id = rm.round_id
  join public.group_members m on m.group_id = r.group_id and m.user_id = rm.user_id
  where rm.round_id = rid and m.removed_at is null and not m.blocked $$;
revoke all on function private.round_eligible(uuid) from public, anon, authenticated;

create function private.round_instant(t timestamptz) returns text
language sql immutable set search_path = '' as $$
  select to_char(t at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') $$;
revoke all on function private.round_instant(timestamptz) from public, anon, authenticated;

-- Members of elig free in every cell of [w_start, w_end); null when the range is not a run of whole cells.
create function private.round_window_free(rid uuid, elig uuid[], w_start timestamptz, w_end timestamptz) returns integer
language sql stable set search_path = '' as $$
  select case when w_end > w_start and n.cells = extract(epoch from w_end - w_start) / 3600 then (
    select count(*)::int from unnest(elig) u(uid)
    where (select count(*) from public.round_slots s
           join public.round_availability a on a.slot_id = s.id and a.user_id = u.uid and a.status = 'free'
           where s.round_id = rid and s.start_at >= w_start and s.end_at <= w_end) = n.cells)
  end
  from (select count(*) as cells from public.round_slots s
        where s.round_id = rid and s.start_at >= w_start and s.end_at <= w_end) n $$;
revoke all on function private.round_window_free(uuid, uuid[], timestamptz, timestamptz) from public, anon, authenticated;

-- Cell starts for a round: real hours from local midnight of d0 to local midnight after d1, kept when the local hour is
-- in [h0, h1). A spring-forward hour never appears and a fall-back hour appears twice, once per instant (rule 4).
-- Same rule as buildCells in overlap.ts.
create function private.round_slot_times(d0 date, d1 date, tz text, h0 integer, h1 integer) returns setof timestamptz
language sql stable set search_path = '' as $$
  select t from generate_series((d0::timestamp at time zone tz), ((d1 + 1)::timestamp at time zone tz) - interval '1 hour',
                                interval '1 hour') t
  where extract(hour from t at time zone tz) >= h0 and extract(hour from t at time zone tz) < h1
  order by t $$;
revoke all on function private.round_slot_times(date, date, text, integer, integer) from public, anon, authenticated;

alter table public.planning_rounds enable row level security;
alter table public.round_activities enable row level security;
alter table public.round_members enable row level security;
alter table public.round_quiz_answers enable row level security;
alter table public.round_slots enable row level security;
alter table public.round_availability enable row level security;
revoke all on table public.planning_rounds, public.round_activities, public.round_members, public.round_quiz_answers,
  public.round_slots, public.round_availability from public, anon, authenticated;
grant select on table public.planning_rounds, public.round_activities, public.round_members, public.round_quiz_answers,
  public.round_slots, public.round_availability to authenticated;

-- Shared metadata: any active member of the group (a later joiner sees that a round is running).
create policy member_rounds on public.planning_rounds for select to authenticated
  using (private.is_group_member(group_id));
create policy member_round_activities on public.round_activities for select to authenticated
  using (exists (select 1 from public.planning_rounds r where r.id = round_id));
-- Who is in the round and who has submitted; never their answers.
create policy round_member_roster on public.round_members for select to authenticated
  using (private.is_round_member(round_id));
create policy round_member_slots on public.round_slots for select to authenticated
  using (private.is_round_member(round_id));
create policy own_round_quiz_answers on public.round_quiz_answers for select to authenticated
  using (user_id = (select auth.uid()) and private.is_round_member(round_id));
create policy own_round_availability on public.round_availability for select to authenticated
  using (user_id = (select auth.uid()) and private.is_round_member(round_id));

-- Not added to supabase_realtime yet: core_rls pins the published set; the UI slice that subscribes adds it.

create function public.start_round(client_key uuid, group_id uuid, mode text, title text, description text,
  experience_ids uuid[], start_date date, end_date date, duration_min integer, time_zone text,
  collect_by timestamptz, vote_by timestamptz, repeat_rule text,
  day_start_hour integer default 10, day_end_hour integer default 22) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  hash text; r public.planning_rounds; existing uuid; today date; n integer;
  tz text := start_round.time_zone;
begin
  if start_round.client_key is null then raise exception 'client_key_required' using errcode = 'P0001'; end if;
  hash := md5(jsonb_build_object(
    'group_id', start_round.group_id, 'mode', start_round.mode, 'title', btrim(start_round.title),
    'description', nullif(btrim(start_round.description), ''), 'experience_ids', to_jsonb(start_round.experience_ids),
    'start_date', start_round.start_date, 'end_date', start_round.end_date, 'duration_min', start_round.duration_min,
    'time_zone', tz, 'collect_by', private.round_instant(start_round.collect_by),
    'vote_by', private.round_instant(start_round.vote_by), 'repeat_rule', start_round.repeat_rule,
    'day_start_hour', start_round.day_start_hour, 'day_end_hour', start_round.day_end_hour)::text);

  -- A retry returns the original round even after the flag is turned off; a different request under the key fails.
  select * into r from public.planning_rounds p where p.organizer_id = uid and p.client_key = start_round.client_key;
  if found then
    if r.request_hash <> hash then raise exception 'client_key_reused' using errcode = 'P0001'; end if;
    return jsonb_build_object('round_id', r.id, 'stage', r.stage, 'version', r.version, 'contract_version', r.contract_version);
  end if;

  if not public.v2_rounds_enabled() then raise exception 'v2_rounds_disabled' using errcode = 'P0001'; end if;
  if not private.is_group_member(start_round.group_id) then raise exception 'not_a_member' using errcode = '42501'; end if;
  if exists (select 1 from public.groups g where g.id = start_round.group_id and g.archived_at is not null) then
    raise exception 'group_archived' using errcode = 'P0001';
  end if;
  if start_round.mode is null or start_round.mode not in ('quiz', 'find_time', 'fixed') then
    raise exception 'invalid_mode' using errcode = 'P0001';
  end if;
  -- A fixed own idea skips quiz and availability and goes straight to confirmation, which PLAN-6 adds.
  if start_round.mode = 'fixed' then raise exception 'mode_not_supported' using errcode = 'P0001'; end if;
  if start_round.title is null or length(btrim(start_round.title)) not between 1 and 80 then
    raise exception 'invalid_title' using errcode = 'P0001';
  end if;
  if length(start_round.description) > 500 then raise exception 'invalid_description' using errcode = 'P0001'; end if;

  n := coalesce(cardinality(start_round.experience_ids), 0);
  if (start_round.mode = 'quiz' and n not between 1 and 10) or (start_round.mode = 'find_time' and n > 1)
     or (select count(distinct x) from unnest(start_round.experience_ids) x where x is not null) <> n then
    raise exception 'invalid_activities' using errcode = 'P0001';
  end if;
  if (select count(*) from public.experiences e where e.id = any(start_round.experience_ids) and e.status = 'published') <> n then
    raise exception 'experience_not_found' using errcode = 'P0001';
  end if;

  if tz is null or position('/' in tz) = 0 or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = tz) then
    raise exception 'invalid_time_zone' using errcode = 'P0001';
  end if;
  today := (now() at time zone tz)::date;
  if start_round.start_date is null or start_round.end_date is null or start_round.start_date < today
     or start_round.start_date > today + 90 or start_round.end_date < start_round.start_date
     or start_round.end_date - start_round.start_date >= 14 then
    raise exception 'invalid_date_range' using errcode = 'P0001';
  end if;
  if start_round.day_start_hour is null or start_round.day_end_hour is null or start_round.day_start_hour < 0
     or start_round.day_end_hour > 24 or start_round.day_start_hour >= start_round.day_end_hour then
    raise exception 'invalid_day_hours' using errcode = 'P0001';
  end if;
  if start_round.duration_min is null or start_round.duration_min not between 60 and 720 or start_round.duration_min % 60 <> 0
     or start_round.duration_min > (start_round.day_end_hour - start_round.day_start_hour) * 60 then
    raise exception 'invalid_duration' using errcode = 'P0001';
  end if;
  if start_round.collect_by is null or start_round.vote_by is null or start_round.collect_by <= now()
     or start_round.vote_by <= start_round.collect_by or start_round.vote_by > now() + interval '30 days' then
    raise exception 'invalid_deadline' using errcode = 'P0001';
  end if;
  if start_round.repeat_rule is not null and start_round.repeat_rule not in ('weekly', 'every_2_weeks', 'monthly') then
    raise exception 'invalid_repeat_rule' using errcode = 'P0001';
  end if;

  -- Serialise starts per group (the lock create_pick takes too), then look again for a retry that won the race.
  perform 1 from public.groups g where g.id = start_round.group_id for update;
  select * into r from public.planning_rounds p where p.organizer_id = uid and p.client_key = start_round.client_key;
  if found then
    if r.request_hash <> hash then raise exception 'client_key_reused' using errcode = 'P0001'; end if;
    return jsonb_build_object('round_id', r.id, 'stage', r.stage, 'version', r.version, 'contract_version', r.contract_version);
  end if;
  select p.id into existing from public.planning_rounds p
    where p.group_id = start_round.group_id and p.stage in ('collecting', 'shortlisting', 'voting');
  if existing is not null then
    raise exception 'active_round_exists' using errcode = 'P0001', detail = existing::text;
  end if;

  insert into public.planning_rounds (group_id, organizer_id, mode, title, description, start_date, end_date, time_zone,
    duration_min, day_start_hour, day_end_hour, collect_by, vote_by, repeat_rule, client_key, request_hash)
  values (start_round.group_id, uid, start_round.mode, btrim(start_round.title), nullif(btrim(start_round.description), ''),
    start_round.start_date, start_round.end_date, tz, start_round.duration_min, start_round.day_start_hour,
    start_round.day_end_hour, start_round.collect_by, start_round.vote_by, start_round.repeat_rule,
    start_round.client_key, hash)
  returning * into r;

  insert into public.round_activities (round_id, experience_id, position)
    select r.id, x.id, x.ord from unnest(start_round.experience_ids) with ordinality x(id, ord);
  insert into public.round_members (round_id, user_id)
    select r.id, m.user_id from public.group_members m
    where m.group_id = start_round.group_id and m.removed_at is null and not m.blocked;
  insert into public.round_slots (round_id, start_at, end_at)
    select r.id, t, t + interval '1 hour'
    from private.round_slot_times(start_round.start_date, start_round.end_date, tz,
                                  start_round.day_start_hour, start_round.day_end_hour) t;

  return jsonb_build_object('round_id', r.id, 'stage', r.stage, 'version', r.version, 'contract_version', r.contract_version);
end $$;
revoke all on function public.start_round(uuid, uuid, text, text, text, uuid[], date, date, integer, text, timestamptz,
  timestamptz, text, integer, integer) from public, anon;
grant execute on function public.start_round(uuid, uuid, text, text, text, uuid[], date, date, integer, text, timestamptz,
  timestamptz, text, integer, integer) to authenticated;

-- Loads the round for a write by the caller: found, caller still a member, still collecting.
create function private.round_for_write(rid uuid) returns public.planning_rounds
language plpgsql security definer set search_path = '' as $$
declare r public.planning_rounds;
begin
  select * into r from public.planning_rounds p where p.id = rid;
  if not found then raise exception 'round_not_found' using errcode = 'P0001'; end if;
  if not private.is_round_member(rid) then raise exception 'not_a_member' using errcode = '42501'; end if;
  if r.stage <> 'collecting' then raise exception 'not_collecting' using errcode = 'P0001'; end if;
  if r.collect_by <= now() then raise exception 'collection_closed' using errcode = 'P0001'; end if;
  return r;
end $$;
revoke all on function private.round_for_write(uuid) from public, anon, authenticated;

-- Sets some of the caller's Yes/Maybe/No answers for this round; value null clears one. complete = true finishes the
-- quiz and needs every activity answered. Re-sending answers that are already stored is a no-op at any version.
create function public.put_round_quiz(round_id uuid, answers jsonb, complete boolean, expected_answer_version integer)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  r public.planning_rounds; me public.round_members; ids uuid[]; vals text[]; n integer; changed integer;
  elig uuid[];
begin
  perform 1 from public.planning_rounds p where p.id = put_round_quiz.round_id for share;
  r := private.round_for_write(put_round_quiz.round_id);
  if answers is null or jsonb_typeof(answers) <> 'array' or jsonb_array_length(answers) > 50
     or exists (select 1 from jsonb_array_elements(answers) e
       where jsonb_typeof(e) <> 'object'
          or coalesce(e ->> 'experience_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          or (e ->> 'value') not in ('yes', 'maybe', 'no')) then
    raise exception 'invalid_answers' using errcode = 'P0001';
  end if;
  select coalesce(array_agg((e ->> 'experience_id')::uuid), '{}'), coalesce(array_agg(e ->> 'value'), '{}')
    into ids, vals from jsonb_array_elements(answers) e;
  n := cardinality(ids);
  if (select count(distinct x) from unnest(ids) x) <> n then raise exception 'invalid_answers' using errcode = 'P0001'; end if;
  if (select count(*) from public.round_activities a where a.round_id = r.id and a.experience_id = any(ids)) <> n then
    raise exception 'activity_not_in_round' using errcode = 'P0001';
  end if;

  select * into me from public.round_members m where m.round_id = r.id and m.user_id = uid for update;
  select count(*) into changed from unnest(ids, vals) x(id, val)
    left join public.round_quiz_answers q on q.round_id = r.id and q.user_id = uid and q.experience_id = x.id
    where q.value is distinct from x.val;

  if changed > 0 or (complete and me.quiz_submitted_at is null) then
    if expected_answer_version is distinct from me.quiz_version then
      raise exception 'stale_answer' using errcode = 'P0001', detail = me.quiz_version::text;
    end if;
    delete from public.round_quiz_answers q using unnest(ids, vals) x(id, val)
      where q.round_id = r.id and q.user_id = uid and q.experience_id = x.id and x.val is null;
    insert into public.round_quiz_answers (round_id, user_id, experience_id, value)
      select r.id, uid, x.id, x.val from unnest(ids, vals) x(id, val) where x.val is not null
    on conflict on constraint round_quiz_answers_pkey do update set value = excluded.value, updated_at = now()
      where public.round_quiz_answers.value <> excluded.value;
    update public.round_members m set quiz_version = m.quiz_version + 1,
        quiz_submitted_at = coalesce(m.quiz_submitted_at, case when complete then now() end)
      where m.round_id = r.id and m.user_id = uid
      returning * into me;
    -- A finished quiz stays finished: every activity keeps an answer.
    if me.quiz_submitted_at is not null and (select count(*) from public.round_quiz_answers q
        where q.round_id = r.id and q.user_id = uid) < (select count(*) from public.round_activities a where a.round_id = r.id) then
      raise exception 'quiz_incomplete' using errcode = 'P0001';
    end if;
  end if;

  elig := private.round_eligible(r.id);
  return jsonb_build_object('answer_version', me.quiz_version,
    'completed', (select count(*) from public.round_members m
                  where m.round_id = r.id and m.user_id = any(elig) and m.quiz_submitted_at is not null),
    'eligible', cardinality(elig), 'submitted', me.quiz_submitted_at is not null);
end $$;
revoke all on function public.put_round_quiz(uuid, jsonb, boolean, integer) from public, anon;
grant execute on function public.put_round_quiz(uuid, jsonb, boolean, integer) to authenticated;

-- Applies a batch of the caller's Free/Busy changes, all or none. status null clears. A calendar change needs the
-- group's calendar share (N13), never overwrites a manual answer, and its clear removes only a calendar row.
-- Every accepted call marks the caller as having responded, so an all-busy grid counts.
create function public.put_round_availability(round_id uuid, changes jsonb, expected_answer_version integer, mutation_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  r public.planning_rounds; me public.round_members; slots uuid[]; statuses text[]; sources text[]; n integer;
  updated integer;
begin
  if mutation_id is null then raise exception 'invalid_changes' using errcode = 'P0001'; end if;
  -- One writer per round at a time, so overlap_version moves once per accepted change.
  perform 1 from public.planning_rounds p where p.id = put_round_availability.round_id for update;
  r := private.round_for_write(put_round_availability.round_id);
  select * into me from public.round_members m where m.round_id = r.id and m.user_id = uid for update;
  if me.last_availability_mutation = mutation_id then
    return jsonb_build_object('answer_version', me.availability_version, 'updated', 0, 'overlap_version', r.overlap_version);
  end if;

  if changes is null or jsonb_typeof(changes) <> 'array' then raise exception 'invalid_changes' using errcode = 'P0001'; end if;
  if jsonb_array_length(changes) > 400 then raise exception 'too_many_changes' using errcode = 'P0001'; end if;
  if exists (select 1 from jsonb_array_elements(changes) e
      where jsonb_typeof(e) <> 'object'
         or coalesce(e ->> 'slot_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         or (e ->> 'status') not in ('free', 'busy')) then
    raise exception 'invalid_changes' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(changes) e where coalesce(e ->> 'source', '') not in ('manual', 'calendar')) then
    raise exception 'invalid_source' using errcode = 'P0001';
  end if;
  select coalesce(array_agg((e ->> 'slot_id')::uuid), '{}'), coalesce(array_agg(e ->> 'status'), '{}'),
         coalesce(array_agg(e ->> 'source'), '{}')
    into slots, statuses, sources from jsonb_array_elements(changes) e;
  n := cardinality(slots);
  if (select count(distinct x) from unnest(slots) x) <> n then raise exception 'invalid_changes' using errcode = 'P0001'; end if;
  if (select count(*) from public.round_slots s where s.round_id = r.id and s.id = any(slots)) <> n then
    raise exception 'slot_not_in_round' using errcode = 'P0001';
  end if;
  if 'calendar' = any(sources) and not exists (
    select 1 from public.calendar_shares c where c.user_id = uid and c.group_id = r.group_id) then
    raise exception 'calendar_share_off' using errcode = 'P0001';
  end if;

  select count(*) into updated from unnest(slots, statuses, sources) x(slot, status, source)
    left join public.round_availability a on a.slot_id = x.slot and a.user_id = uid
    where case
      when x.source = 'manual' then a.status is distinct from x.status or (x.status is not null and a.source <> 'manual')
      else a.source = 'calendar' and a.status is distinct from x.status
        or (a.slot_id is null and x.status is not null)
    end;

  if updated = 0 and me.availability_submitted_at is not null then
    return jsonb_build_object('answer_version', me.availability_version, 'updated', 0, 'overlap_version', r.overlap_version);
  end if;
  if expected_answer_version is distinct from me.availability_version then
    raise exception 'stale_answer' using errcode = 'P0001', detail = me.availability_version::text;
  end if;

  delete from public.round_availability a using unnest(slots, statuses, sources) x(slot, status, source)
    where a.slot_id = x.slot and a.user_id = uid and x.status is null and (x.source = 'manual' or a.source = 'calendar');
  insert into public.round_availability (round_id, slot_id, user_id, status, source)
    select r.id, x.slot, uid, x.status, x.source from unnest(slots, statuses, sources) x(slot, status, source)
    where x.status is not null
  on conflict on constraint round_availability_pkey do update set status = excluded.status, source = excluded.source, updated_at = now()
    where (excluded.source = 'manual' and (public.round_availability.status <> excluded.status
                                           or public.round_availability.source <> 'manual'))
       or (excluded.source = 'calendar' and public.round_availability.source = 'calendar'
           and public.round_availability.status <> excluded.status);

  update public.round_members m set availability_version = m.availability_version + 1,
      availability_submitted_at = coalesce(m.availability_submitted_at, now()), last_availability_mutation = mutation_id
    where m.round_id = r.id and m.user_id = uid
    returning * into me;
  if updated > 0 then
    update public.planning_rounds p set overlap_version = p.overlap_version + 1 where p.id = r.id
      returning p.overlap_version into r.overlap_version;
  end if;
  return jsonb_build_object('answer_version', me.availability_version, 'updated', updated, 'overlap_version', r.overlap_version);
end $$;
revoke all on function public.put_round_availability(uuid, jsonb, integer, uuid) from public, anon;
grant execute on function public.put_round_availability(uuid, jsonb, integer, uuid) to authenticated;

-- The group's availability as counts only: per-cell totals, the best whole window (members free in every cell, earliest
-- start on ties, null when nobody is free for a whole window), and the preview or committed selection counted the same
-- way. Matches app/src/features/rounds/overlap.ts.
create function public.get_round_overlap(round_id uuid, preview_start timestamptz default null,
  preview_end timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r public.planning_rounds; elig uuid[]; span interval; cells jsonb; best jsonb; sel jsonb; f integer;
  w_start timestamptz; w_end timestamptz;
begin
  perform public.require_profile();
  select * into r from public.planning_rounds p where p.id = get_round_overlap.round_id;
  if not found then raise exception 'round_not_found' using errcode = 'P0001'; end if;
  if not private.is_round_member(r.id) then raise exception 'not_a_member' using errcode = '42501'; end if;
  if (preview_start is null) <> (preview_end is null) then raise exception 'invalid_window' using errcode = 'P0001'; end if;
  elig := private.round_eligible(r.id);
  span := make_interval(mins => r.duration_min);

  select coalesce(jsonb_agg(jsonb_build_object('start_at', private.round_instant(c.start_at),
      'end_at', private.round_instant(c.end_at), 'free', c.free, 'busy', c.busy,
      'unknown', cardinality(elig) - c.free - c.busy) order by c.start_at), '[]')
    into cells
    from (select s.start_at, s.end_at,
            count(a.slot_id) filter (where a.status = 'free') as free,
            count(a.slot_id) filter (where a.status = 'busy') as busy
          from public.round_slots s
          left join public.round_availability a on a.slot_id = s.id and a.user_id = any(elig)
          where s.round_id = r.id group by s.id, s.start_at, s.end_at) c;

  select jsonb_build_object('start_at', private.round_instant(w.start_at), 'end_at', private.round_instant(w.start_at + span),
      'free', w.free, 'eligible', cardinality(elig))
    into best
    from (select s.start_at, private.round_window_free(r.id, elig, s.start_at, s.start_at + span) as free
          from public.round_slots s where s.round_id = r.id) w
    where w.free > 0 order by w.free desc, w.start_at limit 1;

  w_start := coalesce(preview_start, r.selected_start_at);
  w_end := case when preview_start is not null then preview_end else r.selected_end_at end;
  if w_start is not null then
    f := private.round_window_free(r.id, elig, w_start, w_end);
    if f is null and preview_start is not null then raise exception 'invalid_window' using errcode = 'P0001'; end if;
    if f is not null then
      sel := jsonb_build_object('start_at', private.round_instant(w_start), 'end_at', private.round_instant(w_end),
        'free', f, 'eligible', cardinality(elig));
    end if;
  end if;

  return jsonb_build_object('cells', cells, 'best', best, 'selected', sel, 'eligible', cardinality(elig),
    'responded', (select count(*) from public.round_members m
                  where m.round_id = r.id and m.user_id = any(elig) and m.availability_submitted_at is not null),
    'overlap_version', r.overlap_version);
end $$;
revoke all on function public.get_round_overlap(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.get_round_overlap(uuid, timestamptz, timestamptz) to authenticated;

commit;
