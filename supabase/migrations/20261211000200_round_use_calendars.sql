-- Planning rounds can skip calendars (decision PL5, 2026-12-03, approved by Noah): a round started with
-- use_calendars = false never takes a calendar-sourced answer from anyone.
--   * planning_rounds.use_calendars, default true, so every existing round keeps its behaviour.
--   * start_round gains a trailing use_calendars boolean default true. The old 15-argument function is dropped and
--     recreated, because a trailing argument changes the signature. The request hash only carries use_calendars when it
--     is false, so a retry under an existing client_key hashes exactly as before.
--   * put_round_availability raises calendar_off_for_round for any source = 'calendar' change on such a round, before
--     the calendar_share_off check. Manual answers are unaffected. The function body is otherwise unchanged.
-- restart_round is not touched: a restarted round starts in shortlisting, where availability is already closed.
alter table public.planning_rounds add column use_calendars boolean not null default true;

drop function public.start_round(uuid, uuid, text, text, text, uuid[], date, date, integer, text, timestamptz,
  timestamptz, text, integer, integer);

create function public.start_round(client_key uuid, group_id uuid, mode text, title text, description text,
  experience_ids uuid[], start_date date, end_date date, duration_min integer, time_zone text,
  collect_by timestamptz, vote_by timestamptz, repeat_rule text,
  day_start_hour integer default 10, day_end_hour integer default 22, use_calendars boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  hash text; r public.planning_rounds; existing uuid; today date; n integer;
  tz text := start_round.time_zone;
begin
  if start_round.client_key is null then raise exception 'client_key_required' using errcode = 'P0001'; end if;
  hash := md5((jsonb_build_object(
    'group_id', start_round.group_id, 'mode', start_round.mode, 'title', btrim(start_round.title),
    'description', nullif(btrim(start_round.description), ''), 'experience_ids', to_jsonb(start_round.experience_ids),
    'start_date', start_round.start_date, 'end_date', start_round.end_date, 'duration_min', start_round.duration_min,
    'time_zone', tz, 'collect_by', private.round_instant(start_round.collect_by),
    'vote_by', private.round_instant(start_round.vote_by), 'repeat_rule', start_round.repeat_rule,
    'day_start_hour', start_round.day_start_hour, 'day_end_hour', start_round.day_end_hour)
    -- Only a round that skips calendars carries the key, so every existing request keeps its hash.
    || case when start_round.use_calendars is false then jsonb_build_object('use_calendars', false) else '{}'::jsonb end)::text);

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
    duration_min, day_start_hour, day_end_hour, collect_by, vote_by, repeat_rule, client_key, request_hash, use_calendars)
  values (start_round.group_id, uid, start_round.mode, btrim(start_round.title), nullif(btrim(start_round.description), ''),
    start_round.start_date, start_round.end_date, tz, start_round.duration_min, start_round.day_start_hour,
    start_round.day_end_hour, start_round.collect_by, start_round.vote_by, start_round.repeat_rule,
    start_round.client_key, hash, coalesce(start_round.use_calendars, true))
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
  timestamptz, text, integer, integer, boolean) from public, anon;
grant execute on function public.start_round(uuid, uuid, text, text, text, uuid[], date, date, integer, text, timestamptz,
  timestamptz, text, integer, integer, boolean) to authenticated;

create or replace function public.put_round_availability(round_id uuid, changes jsonb, expected_answer_version integer, mutation_id uuid)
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
  if 'calendar' = any(sources) and not r.use_calendars then
    raise exception 'calendar_off_for_round' using errcode = 'P0001';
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
