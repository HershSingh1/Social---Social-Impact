-- TEC-166 (PLAN-4): list_round_suggestions, set_round_shortlist and open_round_vote.
-- Golden catalog for the Saturday 12 December 2-6 PM window (America/Chicago): a fixed session inside it, a fixed
-- 10 AM market outside it, a fixed session running past 6 PM, flexible listings open or closed on Saturday or too long,
-- empty hours, unknown timing and a removed listing. Ana (1) organizer, Ben (2) member, Omar (3) outsider with his own
-- round in another group, Dee (5) a later group member used for the budget floor.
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
create function pg_temp.err(stmt text) returns text language plpgsql as $$
declare m text; d text;
begin
  execute stmt;
  return 'no error';
exception when others then
  get stacked diagnostics m = message_text, d = pg_exception_detail;
  return m || '/' || coalesce(d, '');
end $$;
-- Names of the suggestions Ana's round returns for a window, in order.
create function pg_temp.names(wid uuid, f jsonb default '{}') returns text language sql as $$
  select string_agg(i ->> 'name', ', ' order by n)
  from jsonb_array_elements(public.list_round_suggestions(pg_temp.fx(20), wid, f) -> 'items') with ordinality x(i, n) $$;
create function pg_temp.shortlist(e integer, sel boolean, v integer) returns jsonb language sql as $$
  select public.set_round_shortlist(pg_temp.fx(20), pg_temp.fx(e), sel, v) $$;
create function pg_temp.ids(variadic n integer[]) returns jsonb language sql immutable as
  $$ select jsonb_agg(pg_temp.fx(x) order by o) from unnest(n) with ordinality u(x, o) $$;

-- The hours parser matches openWeekdays in app/src/features/discovery/dates.ts.
select is(private.open_weekdays('Tue-Sun 10am-6pm'), array[0, 2, 3, 4, 5, 6], 'A day range');
select is(private.open_weekdays('Fri to Sun'), array[0, 5, 6], 'A range that wraps past Saturday');
select is(private.open_weekdays('Daily 9-5, closed Monday'), array[0, 2, 3, 4, 5, 6], 'Daily minus a closed day');
select is(private.open_weekdays('Weekends only'), array[0, 6], 'Weekends');
select is(private.open_weekdays('weekdays and Saturday'), array[1, 2, 3, 4, 5, 6], 'Weekdays plus a day');
select is(private.open_weekdays('10 a.m. to 6 p.m.'), array[0, 1, 2, 3, 4, 5, 6], 'No day named means every day');
select is(private.open_weekdays(''), '{}'::integer[], 'Empty hours match no day');

insert into auth.users (id) select pg_temp.fx(n) from generate_series(1, 5) n;
update profiles p set display_name = 'Member ' || n from generate_series(1, 5) n where p.id = pg_temp.fx(n);
insert into groups (id, name, owner_id, client_key) values
  (pg_temp.fx(11), 'Golden', pg_temp.fx(1), pg_temp.fx(11)),
  (pg_temp.fx(12), 'Omar''s', pg_temp.fx(3), pg_temp.fx(12));
insert into group_members (group_id, user_id, role) values
  (pg_temp.fx(11), pg_temp.fx(1), 'owner'), (pg_temp.fx(11), pg_temp.fx(2), 'member'),
  (pg_temp.fx(12), pg_temp.fx(3), 'owner');

insert into experiences (id, name, category, price_kind, price_min, price_max, timing_kind, sessions, hours_text,
  duration_min, source, status) values
  (pg_temp.fx(101), 'Comedy show', 'Music and film', 'exact', 20, 20, 'fixed',
   '[{"start_local": "2026-12-12T15:00", "end_local": "2026-12-12T17:00"}, {"start_local": "2026-12-19T15:00", "end_local": "2026-12-19T17:00"}]',
   null, 120, 'PLACEHOLDER:test', 'published'),
  (pg_temp.fx(102), 'Farmers market', 'Food and drink', 'free', null, null, 'fixed',
   '[{"start_local": "2026-12-12T10:00", "end_local": "2026-12-12T12:00"}]', null, null, 'PLACEHOLDER:test', 'published'),
  (pg_temp.fx(103), 'Late concert', 'Music and film', 'exact', 30, 30, 'fixed',
   '[{"start_local": "2026-12-12 17:00", "end_local": "2026-12-12 19:00"}]', null, null, 'PLACEHOLDER:test', 'published'),
  (pg_temp.fx(104), 'Pottery', 'Make something', 'estimated', 25, 40, 'flexible', null, 'Tue-Sun 10am-8pm', 120,
   'PLACEHOLDER:test', 'published'),
  (pg_temp.fx(105), 'Museum', 'Art and walks', 'free', null, null, 'flexible', null, 'Daily, closed Saturday', null,
   'PLACEHOLDER:test', 'published'),
  (pg_temp.fx(106), 'Long hike', 'Outdoors', 'free', null, null, 'flexible', null, 'daily', 300, 'PLACEHOLDER:test', 'published'),
  (pg_temp.fx(107), 'Mystery bar', 'Food and drink', 'unknown', null, null, 'flexible', null, null, null,
   'PLACEHOLDER:test', 'published'),
  (pg_temp.fx(108), 'Pop-up', 'Food and drink', 'free', null, null, 'unknown', null, null, null, 'PLACEHOLDER:test', 'published'),
  (pg_temp.fx(109), 'Steak dinner', 'Food and drink', 'exact', 80, 90, 'flexible', null, 'Daily 5-10pm', 120,
   'PLACEHOLDER:test', 'published'),
  (pg_temp.fx(110), 'Closed arcade', 'Games and trivia', 'free', null, null, 'flexible', null, 'daily', null,
   'PLACEHOLDER:test', 'removed'),
  (pg_temp.fx(111), 'Trivia night', 'Games and trivia', 'unknown', null, null, 'flexible', null, 'Saturdays', 90,
   'PLACEHOLDER:test', 'published');

insert into planning_rounds (id, group_id, organizer_id, mode, title, start_date, end_date, time_zone, collect_by, vote_by,
  client_key, request_hash) values
  (pg_temp.fx(20), pg_temp.fx(11), pg_temp.fx(1), 'find_time', 'Weekend plan', '2026-12-12', '2026-12-13', 'America/Chicago',
   now() + interval '1 day', now() + interval '2 days', pg_temp.fx(41), 'golden'),
  (pg_temp.fx(21), pg_temp.fx(12), pg_temp.fx(3), 'find_time', 'Omar plan', '2026-12-19', '2026-12-20', 'America/Chicago',
   now() + interval '1 day', now() + interval '2 days', pg_temp.fx(42), 'omar');
insert into round_activities (round_id, experience_id, position) values (pg_temp.fx(20), pg_temp.fx(104), 1);
insert into round_members (round_id, user_id) values
  (pg_temp.fx(20), pg_temp.fx(1)), (pg_temp.fx(20), pg_temp.fx(2)), (pg_temp.fx(21), pg_temp.fx(3));
insert into round_slots (round_id, start_at, end_at)
  select x.rid, t, t + interval '1 hour' from (values (pg_temp.fx(20), date '2026-12-12'), (pg_temp.fx(21), date '2026-12-19')) x(rid, d)
  cross join lateral private.round_slot_times(x.d, x.d + 1, 'America/Chicago', 10, 22) t;

-- Structure, RLS and grants.
select ok((select bool_and(c.relrowsecurity) from pg_class c
  where c.oid in ('public.round_shortlist'::regclass, 'public.round_time_candidates'::regclass)), 'RLS is on for both new tables');
select ok(not exists (select 1 from unnest(array['public.round_shortlist', 'public.round_time_candidates']) t,
    unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p where has_table_privilege('authenticated', t, p))
  and not has_table_privilege('anon', 'public.round_shortlist', 'SELECT')
  and not has_table_privilege('anon', 'public.round_time_candidates', 'SELECT'), 'No client writes; anon reads nothing');
select ok(not exists (select 1 from unnest(array['public.list_round_suggestions(uuid,uuid,jsonb,text,integer)',
    'public.set_round_shortlist(uuid,uuid,boolean,integer)', 'public.open_round_vote(uuid,integer,uuid)']) f
  where has_function_privilege('anon', f, 'EXECUTE') or not has_function_privilege('authenticated', f, 'EXECUTE')),
  'The three RPCs are for signed-in users only');

set local role authenticated;
select pg_temp.as_user(3);
create temp table omar_window as
  select (public.select_round_window(pg_temp.fx(21), pg_temp.cst('2026-12-19', 14), pg_temp.cst('2026-12-19', 18), 1)
          ->> 'window_id')::uuid as id;
select pg_temp.as_user(1);
create temp table sat as
  select (public.select_round_window(pg_temp.fx(20), pg_temp.cst('2026-12-12', 14), pg_temp.cst('2026-12-12', 18), 1)
          ->> 'window_id')::uuid as id;

-- Suggestions fit the selected time.
select is(pg_temp.names((select id from sat)), 'Pottery, Comedy show, Steak dinner, Trivia night',
  'Saturday 2-6 PM: the round''s own activity first, then fixed sessions inside the window and flexible places open Saturday');
select is((select i -> 'session' from jsonb_array_elements(public.list_round_suggestions(pg_temp.fx(20), (select id from sat))
  -> 'items') i where i ->> 'name' = 'Comedy show'),
  jsonb_build_object('start_at', '2026-12-12T21:00:00Z', 'end_at', '2026-12-12T23:00:00Z'),
  'A fixed listing returns the session that fits, not its other dates');
select is((select jsonb_object_agg(i ->> 'name', i -> 'kind') from jsonb_array_elements(
  public.list_round_suggestions(pg_temp.fx(20), (select id from sat)) -> 'items') i),
  '{"Pottery": "place", "Comedy show": "event", "Steak dinner": "place", "Trivia night": "place"}'::jsonb,
  'Each item says whether it is an event or a place');
select ok(not exists (select 1 from jsonb_array_elements(public.list_round_suggestions(pg_temp.fx(20), (select id from sat))
  -> 'items') i where i -> 'match_pct' <> 'null'::jsonb or not (i ? 'match_pct') or not (i ? 'lat') or not (i ? 'lng')),
  'With two members there is no match percentage; every item carries match_pct, lat and lng');
select is(pg_temp.names((select id from sat), '{"kind": "event"}'), 'Comedy show', 'Kind filter: events');
select is(pg_temp.names((select id from sat), '{"kind": "place", "price": "free"}'), 'Trivia night',
  'Kind and price filters combine');
select throws_ok($$select public.list_round_suggestions('00000000-0000-4000-8000-000000000020', (select id from sat), '{"kind": "venue"}')$$,
  'P0001', 'invalid_filters', 'An unknown kind is refused');
select is(pg_temp.names((select id from sat), '{"activity": "Music and film"}'), 'Comedy show', 'Activity filter');
select is(pg_temp.names((select id from sat), '{"price": "under25", "include_unknown_prices": false}'), 'Comedy show',
  'Price filter without unknown prices');
select is(pg_temp.names((select id from sat), '{"price": "under25"}'), 'Comedy show, Trivia night',
  'Price filter keeps unknown prices by default');
create temp table page1 as select public.list_round_suggestions(pg_temp.fx(20), (select id from sat), '{}', null, 2) o;
select is((select jsonb_path_query_array(o, '$.items[*].name') || jsonb_build_array(o -> 'next_cursor') from page1),
  '["Pottery", "Comedy show", "2"]'::jsonb, 'First page of two with a cursor');
create temp table page2 as select public.list_round_suggestions(pg_temp.fx(20), (select id from sat), '{}', '2', 2) o;
select is((select jsonb_path_query_array(o, '$.items[*].name') || jsonb_build_array(o -> 'next_cursor') from page2),
  '["Steak dinner", "Trivia night", null]'::jsonb, 'Last page has no cursor');
select throws_ok($$select public.list_round_suggestions('00000000-0000-4000-8000-000000000020', (select id from sat), '{"budget": 10}')$$,
  'P0001', 'invalid_filters', 'Unknown filter keys are refused');
select throws_ok($$select public.list_round_suggestions('00000000-0000-4000-8000-000000000020', (select id from sat), '{}', null, 51)$$,
  'P0001', 'invalid_limit', 'Page size is bounded');
select throws_ok($$select public.list_round_suggestions('00000000-0000-4000-8000-000000000020', (select id from sat), '{}', 'x')$$,
  'P0001', 'invalid_cursor', 'A malformed cursor is refused');
select throws_ok($$select public.list_round_suggestions('00000000-0000-4000-8000-000000000020', (select id from omar_window))$$,
  'P0001', 'window_not_found', 'Another round''s window is refused');

-- Budget: with three opted-in caps the lowest hides pricier activities, and the answer never names a cap.
reset role;
insert into group_members (group_id, user_id) values (pg_temp.fx(11), pg_temp.fx(5));
update profiles set budget_opt_in = true, budget_cap = x.cap
  from (values (1, 100), (2, 50), (5, 60)) x(n, cap) where id = pg_temp.fx(x.n);
set local role authenticated;
select pg_temp.as_user(2);
select is(pg_temp.names((select id from sat)), 'Pottery, Comedy show, Trivia night', 'The budget floor hides the steak dinner');

-- Community experiences and the match percentage (decision PL1). Dee joins the round, so three members can have a signal.
reset role;
insert into experiences (id, name, category, price_kind, timing_kind, hours_text, source, status, origin) values
  (pg_temp.fx(112), 'Secret garden', 'Outdoors', 'free', 'flexible', 'daily', 'PLACEHOLDER:test', 'published', 'local_spot');
insert into round_members (round_id, user_id) values (pg_temp.fx(20), pg_temp.fx(5));
insert into round_quiz_answers (round_id, user_id, experience_id, value) values
  (pg_temp.fx(20), pg_temp.fx(1), pg_temp.fx(104), 'yes'), (pg_temp.fx(20), pg_temp.fx(2), pg_temp.fx(104), 'maybe');
insert into interests (user_id, category, answer) values
  (pg_temp.fx(5), 'workshops', 'yes'), (pg_temp.fx(1), 'concerts', 'yes'), (pg_temp.fx(2), 'comedy', 'maybe'),
  (pg_temp.fx(2), 'film', 'no'), (pg_temp.fx(1), 'hiking', 'no');
set local role authenticated;
select pg_temp.as_user(1);
select is(pg_temp.names((select id from sat), '{"kind": "experience"}'), 'Secret garden', 'Kind filter: Community experiences');
create temp table matched as
  select jsonb_object_agg(i ->> 'name', jsonb_build_array(i -> 'kind', i -> 'match_pct')) o
  from jsonb_array_elements(public.list_round_suggestions(pg_temp.fx(20), (select id from sat)) -> 'items') i;
select is((select o from matched), '{"Pottery": ["place", 83], "Comedy show": ["event", null], "Secret garden": ["experience", null],
  "Trivia night": ["place", null]}'::jsonb,
  'Quiz answers count first, then interests; fewer than three members with a signal gives no percentage');
reset role;
insert into interests (user_id, category, answer) values (pg_temp.fx(5), 'film', 'no');
set local role authenticated;
select pg_temp.as_user(1);
select is(pg_temp.names((select id from sat)), 'Pottery, Comedy show, Secret garden, Trivia night',
  'The round''s activity first, then the best match, then the rest by name');
select is((select i -> 'match_pct' from jsonb_array_elements(public.list_round_suggestions(pg_temp.fx(20), (select id from sat))
  -> 'items') i where i ->> 'name' = 'Comedy show'), '50'::jsonb, 'Concerts yes, comedy maybe, film no: 50%');
reset role;
delete from round_members where round_id = pg_temp.fx(20) and user_id = pg_temp.fx(5);
set local role authenticated;

-- Who may read.
select pg_temp.as_user(3);
select throws_ok($$select public.list_round_suggestions('00000000-0000-4000-8000-000000000020', (select id from sat))$$,
  '42501', 'not_a_member', 'An outsider cannot list suggestions');
select is((select count(*) from round_shortlist where round_id = pg_temp.fx(20)), 0::bigint, 'Outsider reads no shortlist rows');

-- Shortlist: organizer only, compatible only, compare-and-set.
select pg_temp.as_user(2);
select throws_ok($$select pg_temp.shortlist(104, true, 2)$$, '42501', 'not_organizer', 'A member cannot shortlist');
select pg_temp.as_user(3);
select throws_ok($$select pg_temp.shortlist(104, true, 2)$$, '42501', 'not_a_member', 'An outsider cannot shortlist');
select throws_ok(format($$select public.set_round_shortlist(%L, %L, true, 2)$$, pg_temp.fx(21), pg_temp.fx(20)),
  'P0001', 'experience_not_found', 'An id that is not a listing is refused in his own round');
select pg_temp.as_user(1);
select throws_ok($$select pg_temp.shortlist(102, true, 2)$$, 'P0001', 'not_compatible', 'The 10 AM market is incompatible');
select throws_ok($$select pg_temp.shortlist(103, true, 2)$$, 'P0001', 'not_compatible', 'A session running past the window is incompatible');
select throws_ok($$select pg_temp.shortlist(105, true, 2)$$, 'P0001', 'not_compatible', 'A place closed on Saturday is incompatible');
select throws_ok($$select pg_temp.shortlist(106, true, 2)$$, 'P0001', 'not_compatible', 'An activity longer than the window is incompatible');
select throws_ok($$select pg_temp.shortlist(107, true, 2)$$, 'P0001', 'not_compatible', 'Empty hours never fit');
select throws_ok($$select pg_temp.shortlist(108, true, 2)$$, 'P0001', 'not_compatible', 'Unknown timing never fits');
select throws_ok($$select pg_temp.shortlist(109, true, 2)$$, 'P0001', 'not_compatible', 'A budget-hidden activity is refused');
select throws_ok($$select pg_temp.shortlist(110, true, 2)$$, 'P0001', 'experience_not_found', 'A removed listing is refused');
select is(pg_temp.shortlist(104, true, 2), jsonb_build_object('experience_ids', pg_temp.ids(104), 'version', 3), 'Ana adds Pottery');
select is(pg_temp.shortlist(104, true, 2), jsonb_build_object('experience_ids', pg_temp.ids(104), 'version', 3),
  'Adding it again is a no-op at any version');
select is(pg_temp.err($$select pg_temp.shortlist(101, true, 2)$$), 'stale_round/3', 'A stale change is refused with the version');

-- Opening needs at least two activities.
select is(pg_temp.err(format($$select public.open_round_vote(%L, 3, %L)$$, pg_temp.fx(20), pg_temp.fx(60))),
  'invalid_shortlist_size/1', 'One activity cannot open the vote');
select is(pg_temp.shortlist(101, true, 3), jsonb_build_object('experience_ids', pg_temp.ids(104, 101), 'version', 4), 'Ana adds the comedy show');
select is(pg_temp.shortlist(111, true, 4) -> 'version', '5'::jsonb, 'And trivia night');
select is(pg_temp.shortlist(111, false, 5), jsonb_build_object('experience_ids', pg_temp.ids(104, 101), 'version', 6),
  'And takes it off again');
select is(pg_temp.shortlist(111, false, 1) -> 'version', '6'::jsonb, 'Removing what is not there is a no-op');

-- A re-committed window the shortlist no longer fits blocks opening.
select public.select_round_window(pg_temp.fx(20), pg_temp.cst('2026-12-13', 14), pg_temp.cst('2026-12-13', 18), 6);
select throws_ok(format($$select public.open_round_vote(%L, 7, %L)$$, pg_temp.fx(20), pg_temp.fx(60)),
  'P0001', 'shortlist_incompatible', 'The Saturday show does not fit Sunday');
select public.select_round_window(pg_temp.fx(20), pg_temp.cst('2026-12-12', 14), pg_temp.cst('2026-12-12', 18), 7);

-- Opening the vote.
select pg_temp.as_user(2);
select throws_ok(format($$select public.open_round_vote(%L, 8, %L)$$, pg_temp.fx(20), pg_temp.fx(60)),
  '42501', 'not_organizer', 'A member cannot open the vote');
select pg_temp.as_user(1);
select is(pg_temp.err(format($$select public.open_round_vote(%L, 7, %L)$$, pg_temp.fx(20), pg_temp.fx(60))),
  'stale_round/8', 'A stale open is refused');
select throws_ok(format($$select public.open_round_vote(%L, 8, null)$$, pg_temp.fx(20)), 'P0001', 'client_key_required',
  'client_key is required');
create temp table opened as select public.open_round_vote(pg_temp.fx(20), 8, pg_temp.fx(60)) o;
select is((select o - 'pick_id' from opened), '{"stage": "voting", "version": 9}'::jsonb, 'The vote opens');
select is((select pick_id::text from planning_rounds where id = pg_temp.fx(20)), (select o ->> 'pick_id' from opened),
  'The round links the pick');
select is((select jsonb_agg(jsonb_build_array(o.position, o.experience_id, o.proposed_start = pg_temp.cst('2026-12-12', 14))
    order by o.position) from pick_options o where o.pick_id = (select (o ->> 'pick_id')::uuid from opened)),
  jsonb_build_array(jsonb_build_array(1, pg_temp.fx(104), true), jsonb_build_array(2, pg_temp.fx(101), true)),
  'Pick options are the shortlist in order, proposed at the window start');
select is((select count(*) from pick_voter_status where pick_id = (select (o ->> 'pick_id')::uuid from opened)), 2::bigint,
  'Voters are the round''s eligible members, not later joiners');
select is((select count(*) from round_shortlist where round_id = pg_temp.fx(20) and option_id is not null), 2::bigint,
  'Every shortlisted activity is linked to its option');
select is((select jsonb_agg(jsonb_build_array(c.ordinal, c.window_id = (select id from sat), c.start_at = pg_temp.cst('2026-12-12', 14)))
  from round_time_candidates c where c.round_id = pg_temp.fx(20)), '[[1, true, true]]'::jsonb,
  'The committed window is time candidate 1');

-- Retries and a frozen shortlist.
select is(public.open_round_vote(pg_temp.fx(20), 1, pg_temp.fx(60)), (select o from opened), 'A retry with the same key returns the same result');
select is((select count(*) from picks where group_id = pg_temp.fx(11)), 1::bigint, 'The retry made no second pick');
select throws_ok(format($$select public.open_round_vote(%L, 9, %L)$$, pg_temp.fx(20), pg_temp.fx(61)),
  'P0001', 'shortlist_closed', 'A second open with a new key is refused');
select throws_ok($$select pg_temp.shortlist(111, true, 9)$$, 'P0001', 'shortlist_closed', 'The shortlist is frozen once voting');

-- Readers.
select pg_temp.as_user(2);
select is((select count(*) from round_shortlist) + (select count(*) from round_time_candidates), 3::bigint,
  'Ben reads the shortlist and time candidates');
select pg_temp.as_user(3);
select is((select count(*) from round_time_candidates), 0::bigint, 'Omar reads no time candidates');
select throws_ok(format($$select public.open_round_vote(%L, 2, %L)$$, pg_temp.fx(20), pg_temp.fx(60)),
  '42501', 'not_a_member', 'An outsider cannot replay the open');
select throws_ok(format($$select public.open_round_vote(%L, 2, %L)$$, pg_temp.fx(21), pg_temp.fx(60)),
  'P0001', 'client_key_reused', 'A key already used for a pick is refused in another group');

select * from finish();
rollback;
