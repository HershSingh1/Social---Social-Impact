-- TEC-161 (PLAN-1a): planning rounds. Access matrix, idempotent start, private answers, whole-window overlap.
-- Actors, ids, catalog and overlap expectations mirror app/src/features/rounds/fixtures/golden.ts; change both together.
-- The golden round is inserted directly with its fixed December dates, because start_round only accepts future dates.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

create function pg_temp.fx(n integer) returns uuid language sql immutable as
  $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.as_user(n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.fx(n)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.fx(n), 'is_anonymous', false)::text, true) $$;
-- An hour on a December day in Austin (CST, UTC-6), as golden.ts cst().
create function pg_temp.cst(d date, h integer) returns timestamptz language sql immutable as
  $$ select (d::timestamp + make_interval(hours => h + 6)) at time zone 'UTC' $$;
create function pg_temp.inst(t timestamptz) returns text language sql immutable as
  $$ select to_char(t at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') $$;
create function pg_temp.slot(rid uuid, t timestamptz) returns uuid language sql as
  $$ select id from round_slots where round_id = rid and start_at = t $$;
create function pg_temp.win(d date, h0 integer, h1 integer, free integer) returns jsonb language sql as $$
  select jsonb_build_object('start_at', pg_temp.inst(pg_temp.cst(d, h0)),
    'end_at', pg_temp.inst(pg_temp.cst(d, h1)), 'free', free, 'eligible', 2) $$;
create function pg_temp.cell(o jsonb, d date, h integer) returns text language sql as $$
  select c ->> 'free' || '/' || (c ->> 'busy') || '/' || (c ->> 'unknown') from jsonb_array_elements(o -> 'cells') c
  where c ->> 'start_at' = pg_temp.inst(pg_temp.cst(d, h)) $$;
-- Superuser setup helpers for the overlap scenarios: clear, then mark a run of hours for one member.
create function pg_temp.reset_answers(rid uuid) returns void language sql as $$
  delete from round_availability where round_id = rid and user_id <> pg_temp.fx(4);
  update round_members set availability_submitted_at = null where round_id = rid;
  update planning_rounds set selected_start_at = null, selected_end_at = null, duration_min = 240 where id = rid $$;
create function pg_temp.mark(rid uuid, u integer, d date, h0 integer, h1 integer, st text) returns void language sql as $$
  insert into round_availability (round_id, slot_id, user_id, status)
    select rid, s.id, pg_temp.fx(u), st from round_slots s
    where s.round_id = rid and s.start_at >= pg_temp.cst(d, h0) and s.end_at <= pg_temp.cst(d, h1);
  update round_members set availability_submitted_at = now() where round_id = rid and user_id = pg_temp.fx(u) $$;
create function pg_temp.overlap(rid uuid) returns jsonb language plpgsql as $$
declare o jsonb;
begin
  set local role authenticated;
  perform pg_temp.as_user(1);
  o := public.get_round_overlap(rid);
  reset role;
  return o;
end $$;

-- Ana (1) organizer and Ben (2) members; Omar (3) outsider; Cleo (4) removed and Dev (5) blocked after the round starts.
-- Group 11: Ana, Ben, Cleo, Dev. Group 12: Omar alone. Group 13: Ana and Ben, for start_round.
insert into auth.users (id) select pg_temp.fx(n) from generate_series(1, 5) n;
update profiles p set display_name = x.name
  from (values (1, 'Ana'), (2, 'Ben'), (3, 'Omar'), (4, 'Cleo'), (5, 'Dev')) x(n, name) where p.id = pg_temp.fx(x.n);
insert into groups (id, name, owner_id, client_key) values
  (pg_temp.fx(11), 'Golden', pg_temp.fx(1), pg_temp.fx(11)),
  (pg_temp.fx(12), 'Omar''s', pg_temp.fx(3), pg_temp.fx(12)),
  (pg_temp.fx(13), 'Second', pg_temp.fx(1), pg_temp.fx(13));
insert into group_members (group_id, user_id, role) values
  (pg_temp.fx(11), pg_temp.fx(1), 'owner'), (pg_temp.fx(11), pg_temp.fx(2), 'member'),
  (pg_temp.fx(11), pg_temp.fx(4), 'member'), (pg_temp.fx(11), pg_temp.fx(5), 'member'),
  (pg_temp.fx(12), pg_temp.fx(3), 'owner'),
  (pg_temp.fx(13), pg_temp.fx(1), 'owner'), (pg_temp.fx(13), pg_temp.fx(2), 'member');
insert into experiences (id, name, category, price_kind, timing_kind, sessions, hours_text, duration_min, source) values
  (pg_temp.fx(31), 'Saturday matinee', 'Arts', 'unknown', 'fixed',
   '[{"start_local":"2026-12-12T15:00","end_local":"2026-12-12T17:00"}]', null, null, 'PLACEHOLDER: golden fixture'),
  (pg_temp.fx(32), 'Friday late show', 'Arts', 'unknown', 'fixed',
   '[{"start_local":"2026-12-11T19:00","end_local":"2026-12-11T21:00"}]', null, null, 'PLACEHOLDER: golden fixture'),
  (pg_temp.fx(33), 'Riverside park', 'Outdoors', 'free', 'flexible', null, 'Daily 8 AM to 10 PM', 120, 'PLACEHOLDER: golden fixture'),
  (pg_temp.fx(34), 'Not in the round', 'Outdoors', 'free', 'flexible', null, 'Daily', 60, 'PLACEHOLDER: golden fixture');
insert into interests (user_id, category, answer)
  select pg_temp.fx(2), c, 'yes' from unnest(private.interest_categories()) c limit 2;
create temp table interests_before as select * from interests;

-- The golden round: weekend of 12-13 December in Austin, 10 AM to 10 PM, 4-hour windows.
insert into planning_rounds (id, group_id, organizer_id, mode, title, start_date, end_date, time_zone, collect_by, vote_by,
  client_key, request_hash) values
  (pg_temp.fx(20), pg_temp.fx(11), pg_temp.fx(1), 'quiz', 'Weekend plan', '2026-12-12', '2026-12-13', 'America/Chicago',
   now() + interval '1 day', now() + interval '2 days', pg_temp.fx(41), 'golden');
insert into round_activities (round_id, experience_id, position)
  select pg_temp.fx(20), pg_temp.fx(n), n - 30 from generate_series(31, 33) n;
insert into round_members (round_id, user_id) select pg_temp.fx(20), pg_temp.fx(n) from unnest(array[1, 2, 4, 5]) n;
insert into round_slots (round_id, start_at, end_at)
  select pg_temp.fx(20), t, t + interval '1 hour' from private.round_slot_times('2026-12-12', '2026-12-13', 'America/Chicago', 10, 22) t;
-- Cleo answered free all of Saturday, then was removed; Dev is blocked.
select pg_temp.mark(pg_temp.fx(20), 4, '2026-12-12', 10, 22, 'free');
update group_members set removed_at = now() where group_id = pg_temp.fx(11) and user_id = pg_temp.fx(4);
update group_members set blocked = true where group_id = pg_temp.fx(11) and user_id = pg_temp.fx(5);

-- Structure, RLS and grants.
select ok((select bool_and(c.relrowsecurity) from pg_class c where c.oid in ('public.planning_rounds'::regclass,
  'public.round_activities'::regclass, 'public.round_members'::regclass, 'public.round_quiz_answers'::regclass,
  'public.round_slots'::regclass, 'public.round_availability'::regclass)), 'RLS is on for every round table');
select ok(not exists (select 1 from unnest(array['planning_rounds', 'round_activities', 'round_members', 'round_quiz_answers',
    'round_slots', 'round_availability']) t cross join unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p
  where has_table_privilege('authenticated', 'public.' || t, p) or has_table_privilege('anon', 'public.' || t, 'SELECT')),
  'Signed-in users only read; anon reads nothing');
select ok(not has_table_privilege('authenticated', 'private.app_flags', 'SELECT'), 'Feature flags are private');
select ok(not has_function_privilege('anon', 'public.start_round(uuid,uuid,text,text,text,uuid[],date,date,integer,text,timestamptz,timestamptz,text,integer,integer,boolean)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.put_round_quiz(uuid,jsonb,boolean,integer)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.put_round_availability(uuid,jsonb,integer,uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.get_round_overlap(uuid,timestamptz,timestamptz)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.get_round_overlap(uuid,timestamptz,timestamptz)', 'EXECUTE'),
  'Round RPCs are for signed-in users only');
select ok(not public.v2_rounds_enabled(), 'v2 round creation is off by default');

-- Cells: 24 for the golden weekend; 23 and 25 on the Chicago DST days (golden.ts / overlap.test.ts).
select is((select count(*) from round_slots where round_id = pg_temp.fx(20)), 24::bigint, 'The golden round has 24 cells');
select is((select pg_temp.inst(min(start_at)) from round_slots where round_id = pg_temp.fx(20)),
  '2026-12-12T16:00:00Z', 'The first cell is 10 AM Saturday in Austin');
select is((select count(*) from private.round_slot_times('2026-03-08', '2026-03-08', 'America/Chicago', 0, 24)), 23::bigint,
  'Spring-forward day has 23 cells');
select ok(not exists (select 1 from private.round_slot_times('2026-03-08', '2026-03-08', 'America/Chicago', 0, 24) t
  where (t at time zone 'America/Chicago')::time = '02:00'), 'The skipped 2 AM never becomes a cell');
select is((select count(*) from private.round_slot_times('2026-11-01', '2026-11-01', 'America/Chicago', 0, 24)), 25::bigint,
  'Fall-back day has 25 cells');
select is((select array_agg(pg_temp.inst(t) order by t) from private.round_slot_times('2026-11-01', '2026-11-01',
  'America/Chicago', 0, 24) t where (t at time zone 'America/Chicago')::time = '01:00'),
  array['2026-11-01T06:00:00Z', '2026-11-01T07:00:00Z'], 'The repeated 1 AM is two cells, one per instant');

-- start_round. Dates are relative to today so the suite keeps passing after December 2026.
create function pg_temp.start(u integer, g integer, key integer, title text default 'Bowling night', mode text default 'find_time',
  start_offset integer default 3, tz text default 'America/Chicago', duration integer default 240) returns jsonb
language plpgsql as $$
declare d date := (now() at time zone 'America/Chicago')::date + start_offset;
begin
  perform pg_temp.as_user(u);
  return public.start_round(pg_temp.fx(key), pg_temp.fx(g), mode, title, null, '{}', d, d + 1, duration, tz,
    now() + interval '1 day', now() + interval '2 days', null);
end $$;

set local role authenticated;
select throws_ok($$select pg_temp.start(1, 13, 42)$$, 'P0001', 'v2_rounds_disabled', 'Flag off: start_round refuses');
select is((select count(*) from planning_rounds where client_key = pg_temp.fx(42)), 0::bigint, 'Flag off: nothing was created');
reset role;
update private.app_flags set enabled = true where name = 'v2_rounds';
set local role authenticated;

select lives_ok($$select pg_temp.start(1, 13, 42)$$, 'Ana starts a find-a-time round in group 13');
select pg_temp.as_user(1);
select is((select stage || '/' || version || '/' || contract_version from planning_rounds where client_key = pg_temp.fx(42)),
  'collecting/1/2', 'It is collecting, version 1, contract 2');
select is(pg_temp.start(1, 13, 42) ->> 'round_id', (select id::text from planning_rounds where client_key = pg_temp.fx(42)),
  'A retry returns the same round');
select is((select count(*) from planning_rounds where group_id = pg_temp.fx(13)), 1::bigint, 'The retry created nothing');
select throws_ok($$select pg_temp.start(1, 13, 42, 'Different title')$$, 'P0001', 'client_key_reused',
  'The same key with a different request fails');
select is((select array_agg(user_id order by user_id) from round_members
  where round_id = (select id from planning_rounds where client_key = pg_temp.fx(42))),
  array[pg_temp.fx(1), pg_temp.fx(2)], 'Members are snapshotted at start');
select is((select count(*) from round_slots where round_id = (select id from planning_rounds where client_key = pg_temp.fx(42))),
  24::bigint, 'Two days of 10 AM to 10 PM cells');
select throws_ok($$select pg_temp.start(1, 11, 43)$$, 'P0001', 'active_round_exists', 'One active round per group');
select throws_ok($$select pg_temp.start(3, 13, 44)$$, '42501', 'not_a_member', 'An outsider cannot start a round in the group');
select throws_ok($$select pg_temp.start(1, 12, 45)$$, '42501', 'not_a_member', 'Ana cannot start a round in Omar''s group');
select throws_ok($$select pg_temp.start(4, 11, 46)$$, '42501', 'not_a_member', 'A removed member cannot start a round');
select throws_ok($$select pg_temp.start(2, 13, 47, mode => 'fixed')$$, 'P0001', 'mode_not_supported', 'Fixed mode waits for PLAN-6');
select throws_ok($$select pg_temp.start(2, 13, 48, mode => 'party')$$, 'P0001', 'invalid_mode', 'Unknown modes are refused');
select throws_ok($$select pg_temp.start(2, 13, 49, mode => 'quiz')$$, 'P0001', 'invalid_activities', 'A quiz needs activities');
select throws_ok($$select pg_temp.start(2, 13, 50, start_offset => -1)$$, 'P0001', 'invalid_date_range', 'Past dates are refused');
select throws_ok($$select pg_temp.start(2, 13, 51, tz => 'Mars/Base')$$, 'P0001', 'invalid_time_zone', 'Unknown zones are refused');
select throws_ok($$select pg_temp.start(2, 13, 52, duration => 90)$$, 'P0001', 'invalid_duration', 'Durations are whole hours');

reset role;
update private.app_flags set enabled = false where name = 'v2_rounds';
set local role authenticated;
select is(pg_temp.start(1, 13, 42) ->> 'stage', 'collecting', 'Flag off again: a retry still returns the round');
select throws_ok($$select pg_temp.start(1, 13, 53)$$, 'P0001', 'v2_rounds_disabled', 'Flag off again: a new key is refused');

-- Access matrix on the golden round.
select pg_temp.as_user(1);
select is((select count(*) from planning_rounds where id = pg_temp.fx(20)), 1::bigint, 'Organizer reads the round');
select pg_temp.as_user(2);
select is((select count(*) from planning_rounds where id = pg_temp.fx(20)), 1::bigint, 'Member reads the round');
select is((select count(*) from round_slots where round_id = pg_temp.fx(20)), 24::bigint, 'Member reads its cells');
select is((select count(*) from round_activities where round_id = pg_temp.fx(20)), 3::bigint, 'Member reads its activities');
select is((select count(*) from round_availability), 0::bigint, 'Member reads no one else''s availability');
select lives_ok($$select public.get_round_overlap(pg_temp.fx(20))$$, 'Member reads the overlap');
select pg_temp.as_user(3);
select is((select count(*) from planning_rounds) + (select count(*) from round_slots) + (select count(*) from round_members)
  + (select count(*) from round_activities), 0::bigint, 'Outsider reads nothing');
select throws_ok($$select public.get_round_overlap(pg_temp.fx(20))$$, '42501', 'not_a_member', 'Outsider gets no overlap');
select throws_ok($$select public.put_round_quiz(pg_temp.fx(20), '[]', false, 0)$$, '42501', 'not_a_member', 'Outsider cannot answer the quiz');
select pg_temp.as_user(4);
select is((select count(*) from planning_rounds) + (select count(*) from round_slots where round_id = pg_temp.fx(20))
  + (select count(*) from round_members where round_id = pg_temp.fx(20)) + (select count(*) from round_availability),
  0::bigint, 'Removed member reads nothing, not even their own old answers');
select throws_ok($$select public.get_round_overlap(pg_temp.fx(20))$$, '42501', 'not_a_member', 'Removed member gets no overlap');
select throws_ok(format($$select public.put_round_availability(%L, %L, 1, %L)$$, pg_temp.fx(20),
  jsonb_build_array(jsonb_build_object('slot_id', pg_temp.slot(pg_temp.fx(20), pg_temp.cst('2026-12-12', 10)), 'status', 'free',
  'source', 'manual')), pg_temp.fx(90)), '42501', 'not_a_member', 'Removed member cannot write availability');
select pg_temp.as_user(5);
select is((select count(*) from planning_rounds) + (select count(*) from round_slots where round_id = pg_temp.fx(20)),
  0::bigint, 'Blocked member reads nothing');
select throws_ok($$select public.get_round_overlap(pg_temp.fx(20))$$, '42501', 'not_a_member', 'Blocked member gets no overlap');
select throws_ok($$select public.put_round_quiz(pg_temp.fx(20), '[]', false, 0)$$, '42501', 'not_a_member', 'Blocked member cannot answer');

-- Quiz: self only, assigned activities only, never interests.
select pg_temp.as_user(2);
select is(public.put_round_quiz(pg_temp.fx(20), jsonb_build_array(
    jsonb_build_object('experience_id', pg_temp.fx(31), 'value', 'yes'),
    jsonb_build_object('experience_id', pg_temp.fx(33), 'value', 'maybe')), false, 0),
  '{"answer_version":1,"completed":0,"eligible":2,"submitted":false}'::jsonb, 'Ben answers two cards');
select is(public.put_round_quiz(pg_temp.fx(20), jsonb_build_array(
    jsonb_build_object('experience_id', pg_temp.fx(31), 'value', 'yes')), false, 0) ->> 'answer_version', '1',
  'Re-sending a stored answer is a no-op, even at an old version');
select throws_ok(format($$select public.put_round_quiz(%L, %L, false, 0)$$, pg_temp.fx(20),
  jsonb_build_array(jsonb_build_object('experience_id', pg_temp.fx(31), 'value', 'no'))), 'P0001', 'stale_answer',
  'A change at an old version is refused');
select throws_ok(format($$select public.put_round_quiz(%L, %L, false, 1)$$, pg_temp.fx(20),
  jsonb_build_array(jsonb_build_object('experience_id', pg_temp.fx(34), 'value', 'yes'))), 'P0001', 'activity_not_in_round',
  'An activity outside the round is refused');
select throws_ok(format($$select public.put_round_quiz(%L, %L, false, 1)$$, pg_temp.fx(20),
  jsonb_build_array(jsonb_build_object('experience_id', pg_temp.fx(31), 'value', 'love'))), 'P0001', 'invalid_answers',
  'Only yes, maybe or no');
select throws_ok($$select public.put_round_quiz(pg_temp.fx(20), '[]', true, 1)$$, 'P0001', 'quiz_incomplete',
  'Finishing needs every card answered');
select is((select quiz_version from round_members where round_id = pg_temp.fx(20) and user_id = pg_temp.fx(2)), 1,
  'The refused finish changed nothing');
select is(public.put_round_quiz(pg_temp.fx(20), jsonb_build_array(
    jsonb_build_object('experience_id', pg_temp.fx(32), 'value', 'no')), true, 1),
  '{"answer_version":2,"completed":1,"eligible":2,"submitted":true}'::jsonb, 'Ben finishes the quiz');
select is((select count(*) from round_quiz_answers), 3::bigint, 'Ben reads his own three answers');
select pg_temp.as_user(1);
select is((select count(*) from round_quiz_answers), 0::bigint, 'Ana cannot read Ben''s answers');
select is((select count(*) from round_members where round_id = pg_temp.fx(20) and quiz_submitted_at is not null), 1::bigint,
  'Ana sees that one member finished');
reset role;
select set_eq($$select * from interests$$, $$select * from interests_before$$, 'Round answers never touch interests');
set local role authenticated;

-- Availability writes: cross-round ids, sources, batch bounds, compare-and-set, replay.
select pg_temp.as_user(2);
select throws_ok(format($$select public.put_round_availability(%L, %L, 0, %L)$$, pg_temp.fx(20),
  jsonb_build_array(jsonb_build_object('slot_id', (select min(id::text) from round_slots
    where round_id = (select id from planning_rounds where client_key = pg_temp.fx(42))), 'status', 'free', 'source', 'manual')),
  pg_temp.fx(91)), 'P0001', 'slot_not_in_round', 'A cell of another round is refused');
select throws_ok(format($$select public.put_round_availability(%L, %L, 0, %L)$$, pg_temp.fx(20),
  jsonb_build_array(jsonb_build_object('slot_id', pg_temp.slot(pg_temp.fx(20), pg_temp.cst('2026-12-12', 14)), 'status', 'free',
  'source', 'phone')), pg_temp.fx(91)), 'P0001', 'invalid_source', 'Unknown sources are refused');
select throws_ok(format($$select public.put_round_availability(%L, %L, 0, %L)$$, pg_temp.fx(20),
  jsonb_build_array(jsonb_build_object('slot_id', pg_temp.slot(pg_temp.fx(20), pg_temp.cst('2026-12-12', 14)), 'status', 'free',
  'source', 'calendar')), pg_temp.fx(91)), 'P0001', 'calendar_share_off', 'Calendar answers need the group share');
select throws_ok(format($$select public.put_round_availability(%L, %L, 0, %L)$$, pg_temp.fx(20),
  (select jsonb_agg(jsonb_build_object('slot_id', gen_random_uuid(), 'status', 'free', 'source', 'manual'))
   from generate_series(1, 401)), pg_temp.fx(91)), 'P0001', 'too_many_changes', 'Batches are bounded');
select is((select count(*) from round_availability), 0::bigint, 'Refused batches wrote nothing');

-- Alternating (golden.ts): 2-hour windows; Ana free 2 PM only, Ben free 3 PM only, written through the RPC.
reset role;
update planning_rounds set duration_min = 120 where id = pg_temp.fx(20);
set local role authenticated;
select pg_temp.as_user(1);
select is(public.put_round_availability(pg_temp.fx(20), jsonb_build_array(
    jsonb_build_object('slot_id', pg_temp.slot(pg_temp.fx(20), pg_temp.cst('2026-12-12', 14)), 'status', 'free', 'source', 'manual'),
    jsonb_build_object('slot_id', pg_temp.slot(pg_temp.fx(20), pg_temp.cst('2026-12-12', 15)), 'status', 'busy', 'source', 'manual')),
    0, pg_temp.fx(92)),
  '{"answer_version":1,"updated":2,"overlap_version":1}'::jsonb, 'Ana marks 2 PM free and 3 PM busy');
select is(public.put_round_availability(pg_temp.fx(20), jsonb_build_array(
    jsonb_build_object('slot_id', pg_temp.slot(pg_temp.fx(20), pg_temp.cst('2026-12-12', 14)), 'status', 'free', 'source', 'manual'),
    jsonb_build_object('slot_id', pg_temp.slot(pg_temp.fx(20), pg_temp.cst('2026-12-12', 15)), 'status', 'busy', 'source', 'manual')),
    0, pg_temp.fx(92)),
  '{"answer_version":1,"updated":0,"overlap_version":1}'::jsonb, 'Resending the same mutation applies nothing');
select throws_ok(format($$select public.put_round_availability(%L, %L, 0, %L)$$, pg_temp.fx(20),
  jsonb_build_array(jsonb_build_object('slot_id', pg_temp.slot(pg_temp.fx(20), pg_temp.cst('2026-12-12', 16)), 'status', 'free',
  'source', 'manual')), pg_temp.fx(93)), 'P0001', 'stale_answer', 'A new change at an old version is refused');
select pg_temp.as_user(2);
select is(public.put_round_availability(pg_temp.fx(20), jsonb_build_array(
    jsonb_build_object('slot_id', pg_temp.slot(pg_temp.fx(20), pg_temp.cst('2026-12-12', 14)), 'status', 'busy', 'source', 'manual'),
    jsonb_build_object('slot_id', pg_temp.slot(pg_temp.fx(20), pg_temp.cst('2026-12-12', 15)), 'status', 'free', 'source', 'manual')),
    0, pg_temp.fx(94)) ->> 'overlap_version', '2', 'Ben marks 2 PM busy and 3 PM free');
select is((select count(*) from round_availability), 2::bigint, 'Ben reads only his own two answers');

create temp table alt as select public.get_round_overlap(pg_temp.fx(20), pg_temp.cst('2026-12-12', 14), pg_temp.cst('2026-12-12', 16)) o;
select is((select o -> 'best' from alt), 'null'::jsonb, 'Alternating: no 2-hour window has anyone free throughout');
select is((select o -> 'selected' from alt), pg_temp.win('2026-12-12', 14, 16, 0), 'Alternating: the 2-4 PM preview counts 0 free');
select is((select pg_temp.cell(o, '2026-12-12', 14) from alt), '1/1/0', 'Alternating: 2 PM has one free, one busy');
select is((select pg_temp.cell(o, '2026-12-12', 15) from alt), '1/1/0', 'Alternating: 3 PM has one free, one busy');
select is((select pg_temp.cell(o, '2026-12-12', 10) from alt), '0/0/2',
  'Unknown stays unknown, and the removed member''s answers do not count');
select is((select (o ->> 'eligible') || '/' || (o ->> 'responded') || '/' || (o ->> 'overlap_version') from alt), '2/2/2',
  'Eligible excludes removed and blocked members');
select throws_ok(format($$select public.get_round_overlap(%L, %L, %L)$$, pg_temp.fx(20),
  pg_temp.cst('2026-12-12', 14) + interval '30 minutes', pg_temp.cst('2026-12-12', 16)), 'P0001', 'invalid_window',
  'A preview off the hour grid is refused');

-- Calendar never overwrites a manual answer.
select lives_ok(format($$select public.set_calendar_share(%L, true)$$, pg_temp.fx(11)), 'Ben shares his calendar with the group');
select is(public.put_round_availability(pg_temp.fx(20), jsonb_build_array(
    jsonb_build_object('slot_id', pg_temp.slot(pg_temp.fx(20), pg_temp.cst('2026-12-12', 14)), 'status', 'free', 'source', 'calendar')),
    1, pg_temp.fx(95)) ->> 'updated', '0', 'A calendar answer over a manual one changes nothing');
select is((select status || '/' || source from round_availability where slot_id = pg_temp.slot(pg_temp.fx(20), pg_temp.cst('2026-12-12', 14))),
  'busy/manual', 'The manual answer stands');
select is(public.put_round_availability(pg_temp.fx(20), jsonb_build_array(
    jsonb_build_object('slot_id', pg_temp.slot(pg_temp.fx(20), pg_temp.cst('2026-12-12', 14)), 'status', null, 'source', 'manual')),
    1, pg_temp.fx(96)) ->> 'updated', '1', 'A manual clear removes the answer');
select is((select count(*) from round_availability where slot_id = pg_temp.slot(pg_temp.fx(20), pg_temp.cst('2026-12-12', 14))),
  0::bigint, 'The cell is unknown again');
reset role;

-- The remaining golden overlap scenarios, set up directly and read as Ana.
select pg_temp.reset_answers(pg_temp.fx(20));
select is(pg_temp.overlap(pg_temp.fx(20)) -> 'best', 'null'::jsonb, 'no_data: no best');
select is((pg_temp.overlap(pg_temp.fx(20)) ->> 'responded')::int, 0, 'no_data: nobody responded');

select pg_temp.mark(pg_temp.fx(20), 1, '2026-12-12', 10, 14, 'busy');
select pg_temp.mark(pg_temp.fx(20), 1, '2026-12-12', 14, 18, 'free');
select is(pg_temp.overlap(pg_temp.fx(20)) -> 'best', pg_temp.win('2026-12-12', 14, 18, 1), 'partial_answers: best is Saturday 2-6 PM, 1 of 2');
select is(pg_temp.cell(pg_temp.overlap(pg_temp.fx(20)), '2026-12-12', 10), '0/1/1', 'partial_answers: 10 AM is one busy, one unknown');
select is((pg_temp.overlap(pg_temp.fx(20)) ->> 'responded')::int, 1, 'partial_answers: one responded');

select pg_temp.reset_answers(pg_temp.fx(20));
select pg_temp.mark(pg_temp.fx(20), 1, '2026-12-12', 14, 18, 'free');
select pg_temp.mark(pg_temp.fx(20), 2, '2026-12-12', 14, 18, 'free');
update planning_rounds set selected_start_at = pg_temp.cst('2026-12-12', 14), selected_end_at = pg_temp.cst('2026-12-12', 18)
  where id = pg_temp.fx(20);
select is(pg_temp.overlap(pg_temp.fx(20)) -> 'best', pg_temp.win('2026-12-12', 14, 18, 2), 'best_is_selected: best is Saturday 2-6 PM');
select is(pg_temp.overlap(pg_temp.fx(20)) -> 'selected', pg_temp.win('2026-12-12', 14, 18, 2), 'best_is_selected: selected is the same window');
update planning_rounds set selected_start_at = null, selected_end_at = null where id = pg_temp.fx(20);
select is(pg_temp.overlap(pg_temp.fx(20)) -> 'selected', 'null'::jsonb, 'empty_selection: nothing selected');

select pg_temp.mark(pg_temp.fx(20), 1, '2026-12-13', 18, 22, 'free');
select pg_temp.mark(pg_temp.fx(20), 2, '2026-12-13', 18, 22, 'busy');
update planning_rounds set selected_start_at = pg_temp.cst('2026-12-13', 18), selected_end_at = pg_temp.cst('2026-12-13', 22)
  where id = pg_temp.fx(20);
select is(pg_temp.overlap(pg_temp.fx(20)) -> 'best', pg_temp.win('2026-12-12', 14, 18, 2), 'alternate_selected: best stays Saturday');
select is(pg_temp.overlap(pg_temp.fx(20)) -> 'selected', pg_temp.win('2026-12-13', 18, 22, 1), 'alternate_selected: Sunday 6-10 PM, 1 of 2');

select pg_temp.reset_answers(pg_temp.fx(20));
select pg_temp.mark(pg_temp.fx(20), u, '2026-12-12', 14, 19, 'free') from unnest(array[1, 2]) u;
select pg_temp.mark(pg_temp.fx(20), u, '2026-12-13', 14, 18, 'free') from unnest(array[1, 2]) u;
select is(pg_temp.overlap(pg_temp.fx(20)) -> 'best', pg_temp.win('2026-12-12', 14, 18, 2), 'tied_windows: earliest start wins');

select * from finish();
rollback;
