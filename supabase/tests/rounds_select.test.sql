-- TEC-162 (PLAN-3b): select_round_window. Organizer-only commit, window validation, compare-and-set on the round
-- version, a stable window_id, and a committed selection that later answer changes never move.
-- Reuses the golden actors and round from rounds.test.sql (fixtures/golden.ts): Ana (1) organizer, Ben (2) member,
-- Omar (3) outsider, Cleo (4) organizer of a second round who is then removed from its group.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

create function pg_temp.fx(n integer) returns uuid language sql immutable as
  $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.as_user(n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.fx(n)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.fx(n), 'is_anonymous', false)::text, true) $$;
create function pg_temp.cst(d date, h integer) returns timestamptz language sql immutable as
  $$ select (d::timestamp + make_interval(hours => h + 6)) at time zone 'UTC' $$;
create function pg_temp.inst(t timestamptz) returns text language sql immutable as
  $$ select to_char(t at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') $$;
create function pg_temp.win(d date, h0 integer, h1 integer, free integer) returns jsonb language sql as $$
  select jsonb_build_object('start_at', pg_temp.inst(pg_temp.cst(d, h0)),
    'end_at', pg_temp.inst(pg_temp.cst(d, h1)), 'free', free, 'eligible', 2) $$;
create function pg_temp.mark(rid uuid, u integer, d date, h0 integer, h1 integer, st text) returns void language sql as $$
  insert into round_availability (round_id, slot_id, user_id, status)
    select rid, s.id, pg_temp.fx(u), st from round_slots s
    where s.round_id = rid and s.start_at >= pg_temp.cst(d, h0) and s.end_at <= pg_temp.cst(d, h1)
  on conflict (slot_id, user_id) do update set status = excluded.status;
  update round_members set availability_submitted_at = now() where round_id = rid and user_id = pg_temp.fx(u) $$;
-- Ana commits on the golden round; returns the RPC result.
create function pg_temp.commit(d date, h0 integer, h1 integer, v integer) returns jsonb language sql as $$
  select public.select_round_window(pg_temp.fx(20), pg_temp.cst(d, h0), pg_temp.cst(d, h1), v) $$;
-- Message and detail of the error a statement raises, so a test can read current_version from detail.
create function pg_temp.err(stmt text) returns text language plpgsql as $$
declare m text; d text;
begin
  execute stmt;
  return 'no error';
exception when others then
  get stacked diagnostics m = message_text, d = pg_exception_detail;
  return m || '/' || coalesce(d, '');
end $$;

insert into auth.users (id) select pg_temp.fx(n) from generate_series(1, 4) n;
update profiles p set display_name = x.name
  from (values (1, 'Ana'), (2, 'Ben'), (3, 'Omar'), (4, 'Cleo')) x(n, name) where p.id = pg_temp.fx(x.n);
insert into groups (id, name, owner_id, client_key) values
  (pg_temp.fx(11), 'Golden', pg_temp.fx(1), pg_temp.fx(11)),
  (pg_temp.fx(12), 'Omar''s', pg_temp.fx(3), pg_temp.fx(12)),
  (pg_temp.fx(14), 'Cleo''s', pg_temp.fx(4), pg_temp.fx(14));
insert into group_members (group_id, user_id, role) values
  (pg_temp.fx(11), pg_temp.fx(1), 'owner'), (pg_temp.fx(11), pg_temp.fx(2), 'member'),
  (pg_temp.fx(12), pg_temp.fx(3), 'owner'),
  (pg_temp.fx(14), pg_temp.fx(4), 'owner'), (pg_temp.fx(14), pg_temp.fx(2), 'member');

-- The golden round (12-13 December, 10 AM to 10 PM, 4-hour windows) and Cleo's round a week later.
insert into planning_rounds (id, group_id, organizer_id, mode, title, start_date, end_date, time_zone, collect_by, vote_by,
  client_key, request_hash) values
  (pg_temp.fx(20), pg_temp.fx(11), pg_temp.fx(1), 'find_time', 'Weekend plan', '2026-12-12', '2026-12-13', 'America/Chicago',
   now() + interval '1 day', now() + interval '2 days', pg_temp.fx(41), 'golden'),
  (pg_temp.fx(21), pg_temp.fx(14), pg_temp.fx(4), 'find_time', 'Next weekend', '2026-12-19', '2026-12-20', 'America/Chicago',
   now() + interval '1 day', now() + interval '2 days', pg_temp.fx(42), 'second');
insert into round_members (round_id, user_id) values
  (pg_temp.fx(20), pg_temp.fx(1)), (pg_temp.fx(20), pg_temp.fx(2)),
  (pg_temp.fx(21), pg_temp.fx(4)), (pg_temp.fx(21), pg_temp.fx(2));
insert into round_slots (round_id, start_at, end_at)
  select x.rid, t, t + interval '1 hour' from (values (pg_temp.fx(20), date '2026-12-12'), (pg_temp.fx(21), date '2026-12-19')) x(rid, d)
  cross join lateral private.round_slot_times(x.d, x.d + 1, 'America/Chicago', 10, 22) t;
-- Both free Saturday 2-6 PM; Ana busy and Ben free Sunday 6-10 PM.
select pg_temp.mark(pg_temp.fx(20), u, '2026-12-12', 14, 18, 'free') from unnest(array[1, 2]) u;
select pg_temp.mark(pg_temp.fx(20), 1, '2026-12-13', 18, 22, 'busy');
select pg_temp.mark(pg_temp.fx(20), 2, '2026-12-13', 18, 22, 'free');
-- Cleo leaves her own group after starting the round.
update group_members set removed_at = now() where group_id = pg_temp.fx(14) and user_id = pg_temp.fx(4);

-- Structure, RLS and grants.
select ok((select c.relrowsecurity from pg_class c where c.oid = 'public.round_windows'::regclass), 'RLS is on for round_windows');
select ok(not exists (select 1 from unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p
  where has_table_privilege('authenticated', 'public.round_windows', p))
  and not has_table_privilege('anon', 'public.round_windows', 'SELECT'), 'Signed-in users only read windows; anon reads nothing');
select ok(not has_function_privilege('anon', 'public.select_round_window(uuid,timestamptz,timestamptz,integer)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.select_round_window(uuid,timestamptz,timestamptz,integer)', 'EXECUTE'),
  'select_round_window is for signed-in users only');

set local role authenticated;

-- Who may commit.
select pg_temp.as_user(2);
select throws_ok($$select pg_temp.commit('2026-12-12', 14, 18, 1)$$, '42501', 'not_organizer', 'A member who is not the organizer is refused');
select pg_temp.as_user(3);
select throws_ok($$select pg_temp.commit('2026-12-12', 14, 18, 1)$$, '42501', 'not_a_member', 'An outsider is refused');
select pg_temp.as_user(4);
select throws_ok(format($$select public.select_round_window(%L, %L, %L, 1)$$, pg_temp.fx(21),
  pg_temp.cst('2026-12-19', 14), pg_temp.cst('2026-12-19', 18)), '42501', 'not_a_member',
  'An organizer removed from the group is refused');
select pg_temp.as_user(1);
select throws_ok(format($$select public.select_round_window(%L, %L, %L, 1)$$, pg_temp.fx(99),
  pg_temp.cst('2026-12-12', 14), pg_temp.cst('2026-12-12', 18)), 'P0001', 'round_not_found', 'An unknown round is refused');

-- Which windows are valid.
select throws_ok($$select pg_temp.commit('2026-12-12', 14, 16, 1)$$, 'P0001', 'invalid_window', 'A window shorter than duration_min is refused');
select throws_ok($$select pg_temp.commit('2026-12-12', 14, 20, 1)$$, 'P0001', 'invalid_window', 'A window longer than duration_min is refused');
select throws_ok(format($$select public.select_round_window(%L, %L, %L, 1)$$, pg_temp.fx(20),
  pg_temp.cst('2026-12-12', 14) + interval '30 minutes', pg_temp.cst('2026-12-12', 18) + interval '30 minutes'),
  'P0001', 'invalid_window', 'A window off the hour grid is refused');
select throws_ok($$select pg_temp.commit('2026-12-12', 20, 24, 1)$$, 'P0001', 'invalid_window',
  'A window running past 10 PM, where there are no cells, is refused');
select throws_ok(format($$select public.select_round_window(%L, %L, %L, 1)$$, pg_temp.fx(20),
  pg_temp.cst('2026-12-19', 14), pg_temp.cst('2026-12-19', 18)), 'P0001', 'invalid_window',
  'A window made of another round''s cells is refused');
select throws_ok(format($$select public.select_round_window(%L, null, %L, 1)$$, pg_temp.fx(20), pg_temp.cst('2026-12-12', 18)),
  'P0001', 'invalid_window', 'A missing start is refused');

-- Compare-and-set.
select is(pg_temp.err($$select pg_temp.commit('2026-12-12', 14, 18, 0)$$), 'stale_round/1',
  'A stale version is refused with the current version in detail');
select is((select stage || '/' || version || '/' || coalesce(selected_window_id::text, 'none') from planning_rounds
  where id = pg_temp.fx(20)), 'collecting/1/none', 'Refused commits wrote nothing to the round');
select is((select count(*) from round_windows), 0::bigint, 'Refused commits stored no window');

-- best_is_selected: Ana commits the best window.
create temp table first_commit as select pg_temp.commit('2026-12-12', 14, 18, 1) o;
select is((select o - 'window_id' from first_commit),
  jsonb_build_object('round_version', 2, 'selected', pg_temp.win('2026-12-12', 14, 18, 2)),
  'The commit returns the new round version and the window counted now');
select is((select stage || '/' || version from planning_rounds where id = pg_temp.fx(20)), 'shortlisting/2',
  'Committing advances the round to shortlisting');
select is((select selected_window_id::text from planning_rounds where id = pg_temp.fx(20)),
  (select o ->> 'window_id' from first_commit), 'The round points at the committed window');
select is(public.get_round_overlap(pg_temp.fx(20)) -> 'best', pg_temp.win('2026-12-12', 14, 18, 2), 'best_is_selected: best is Saturday 2-6 PM');
select is(public.get_round_overlap(pg_temp.fx(20)) -> 'selected', pg_temp.win('2026-12-12', 14, 18, 2),
  'best_is_selected: selected comes from the committed row');
select is(public.get_round_overlap(pg_temp.fx(20), pg_temp.cst('2026-12-13', 18), pg_temp.cst('2026-12-13', 22)) -> 'selected',
  pg_temp.win('2026-12-13', 18, 22, 1), 'A preview still overrides selected for display');
select is((select selected_start_at from planning_rounds where id = pg_temp.fx(20)), pg_temp.cst('2026-12-12', 14),
  'The preview did not change the committed selection');

-- A lost reply: the same window again is a no-op at any version.
select is(pg_temp.commit('2026-12-12', 14, 18, 1), (select o from first_commit), 'Re-committing the same window returns the same result');
select is((select version from planning_rounds where id = pg_temp.fx(20)), 2, 'The retry did not bump the version');
select is(pg_temp.err($$select pg_temp.commit('2026-12-13', 18, 22, 1)$$), 'stale_round/2',
  'A different window at the old version is stale');
select is((select selected_start_at from planning_rounds where id = pg_temp.fx(20)), pg_temp.cst('2026-12-12', 14),
  'The stale commit left the selection alone');

-- alternate_selected: a re-commit while shortlisting, then back again with the same window_id.
select is(pg_temp.commit('2026-12-13', 18, 22, 2) - 'window_id',
  jsonb_build_object('round_version', 3, 'selected', pg_temp.win('2026-12-13', 18, 22, 1)), 'Ana re-commits Sunday 6-10 PM');
select is(public.get_round_overlap(pg_temp.fx(20)) -> 'best', pg_temp.win('2026-12-12', 14, 18, 2), 'alternate_selected: best stays Saturday');
select is(public.get_round_overlap(pg_temp.fx(20)) -> 'selected', pg_temp.win('2026-12-13', 18, 22, 1),
  'alternate_selected: selected is Sunday, 1 of 2');
select is(pg_temp.commit('2026-12-12', 14, 18, 3) ->> 'window_id', (select o ->> 'window_id' from first_commit),
  'Committing Saturday again reuses its window_id');
select is((select count(*) from round_windows where round_id = pg_temp.fx(20)), 2::bigint, 'One window row per distinct interval');

-- Persistence and visibility across readers.
select pg_temp.as_user(2);
select is(public.get_round_overlap(pg_temp.fx(20)) -> 'selected', pg_temp.win('2026-12-12', 14, 18, 2), 'Ben reads the same selection');
select is((select count(*) from round_windows), 2::bigint, 'Ben reads the round''s windows');
select throws_ok(format($$select public.put_round_availability(%L, %L, 0, %L)$$, pg_temp.fx(20),
  jsonb_build_array(jsonb_build_object('slot_id', (select id from round_slots where round_id = pg_temp.fx(20)
    and start_at = pg_temp.cst('2026-12-12', 14)), 'status', 'busy', 'source', 'manual')), pg_temp.fx(90)),
  'P0001', 'not_collecting', 'After a commit, availability edits through the RPC are closed');
select pg_temp.as_user(3);
select is((select count(*) from round_windows), 0::bigint, 'Omar reads no windows');

-- best != selected after another member's answers change: best moves, the commit does not.
reset role;
select pg_temp.mark(pg_temp.fx(20), 2, '2026-12-12', 14, 18, 'busy');
select pg_temp.mark(pg_temp.fx(20), u, '2026-12-13', 10, 14, 'free') from unnest(array[1, 2]) u;
set local role authenticated;
select pg_temp.as_user(1);
select is(public.get_round_overlap(pg_temp.fx(20)) -> 'best', pg_temp.win('2026-12-13', 10, 14, 2), 'Best moves to Sunday 10 AM-2 PM');
select is(public.get_round_overlap(pg_temp.fx(20)) -> 'selected', pg_temp.win('2026-12-12', 14, 18, 1),
  'Selected stays Saturday 2-6 PM, now counted 1 of 2');
select is((select version from planning_rounds where id = pg_temp.fx(20)), 4, 'Answer changes do not bump the round version');

-- Once the vote opens the selection is closed.
reset role;
update planning_rounds set stage = 'voting' where id = pg_temp.fx(20);
set local role authenticated;
select pg_temp.as_user(1);
select throws_ok($$select pg_temp.commit('2026-12-13', 10, 14, 4)$$, 'P0001', 'selection_closed', 'No commits once voting starts');

select * from finish();
rollback;
