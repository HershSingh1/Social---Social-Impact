-- Decision PL5 (2026-12-03): a planning round can skip calendars.
-- Covers the use_calendars column and its default, start_round's trailing use_calendars argument and its idempotency
-- hash, and put_round_availability refusing calendar answers on a round that skips calendars.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

create function pg_temp.fx(n integer) returns uuid language sql immutable as
  $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.as_user(n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.fx(n)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.fx(n), 'is_anonymous', false)::text, true) $$;
-- Dates are relative to today because start_round only accepts future dates.
create function pg_temp.start(key integer, group_n integer, calendars boolean default null) returns jsonb
language plpgsql as $$
declare d date := (now() at time zone 'America/Chicago')::date + 3;
begin
  perform pg_temp.as_user(1);
  if calendars is null then
    return public.start_round(pg_temp.fx(key), pg_temp.fx(group_n), 'find_time', 'Bowling night', null, '{}', d, d + 1, 240,
      'America/Chicago', now() + interval '1 day', now() + interval '2 days', null);
  end if;
  return public.start_round(pg_temp.fx(key), pg_temp.fx(group_n), 'find_time', 'Bowling night', null, '{}', d, d + 1, 240,
    'America/Chicago', now() + interval '1 day', now() + interval '2 days', null, 10, 22, calendars);
end $$;
-- One free answer on the first cell of a round.
create function pg_temp.answer(rid uuid, src text, mutation integer) returns jsonb language sql as $$
  select public.put_round_availability(rid, jsonb_build_array(jsonb_build_object(
    'slot_id', (select s.id from round_slots s where s.round_id = rid order by s.start_at limit 1),
    'status', 'free', 'source', src)), 0, pg_temp.fx(mutation)) $$;

-- Ana (1) organizes; Ben (2) answers. Group 11 skips calendars, group 12 keeps the default.
insert into auth.users (id) select pg_temp.fx(n) from generate_series(1, 2) n;
update profiles p set display_name = x.name
  from (values (1, 'Ana'), (2, 'Ben')) x(n, name) where p.id = pg_temp.fx(x.n);
insert into groups (id, name, owner_id, client_key) values
  (pg_temp.fx(11), 'No calendars', pg_temp.fx(1), pg_temp.fx(11)),
  (pg_temp.fx(12), 'Calendars', pg_temp.fx(1), pg_temp.fx(12));
insert into group_members (group_id, user_id, role) values
  (pg_temp.fx(11), pg_temp.fx(1), 'owner'), (pg_temp.fx(11), pg_temp.fx(2), 'member'),
  (pg_temp.fx(12), pg_temp.fx(1), 'owner'), (pg_temp.fx(12), pg_temp.fx(2), 'member');
update private.app_flags set enabled = true where name = 'v2_rounds';

set local role authenticated;

-- Column and default.
select is((select column_default from information_schema.columns
  where table_schema = 'public' and table_name = 'planning_rounds' and column_name = 'use_calendars'), 'true',
  'use_calendars defaults to true');
select lives_ok($$select pg_temp.start(61, 12)$$, 'start_round without the argument still works');
select is((select use_calendars from planning_rounds where client_key = pg_temp.fx(61)), true,
  'A round started without the argument uses calendars');
select is(pg_temp.start(61, 12, true) ->> 'round_id', (select id::text from planning_rounds where client_key = pg_temp.fx(61)),
  'Passing true is the same request as leaving it out: same key, same round');

-- start_round with use_calendars = false.
select lives_ok($$select pg_temp.start(62, 11, false)$$, 'start_round accepts use_calendars = false');
select is((select use_calendars from planning_rounds where client_key = pg_temp.fx(62)), false,
  'The round stores that it skips calendars');
select is(pg_temp.start(62, 11, false) ->> 'round_id', (select id::text from planning_rounds where client_key = pg_temp.fx(62)),
  'A retry of the same request returns the same round');
select throws_ok($$select pg_temp.start(62, 11)$$, 'P0001', 'client_key_reused',
  'The same key without the argument is a different request');
select throws_ok($$select pg_temp.start(61, 12, false)$$, 'P0001', 'client_key_reused',
  'The same key with use_calendars flipped to false is a different request');
select is((select count(*) from planning_rounds where group_id in (pg_temp.fx(11), pg_temp.fx(12))), 2::bigint,
  'The retries created nothing');

-- put_round_availability. Ben shares his calendar with both groups, so only the round decides.
select pg_temp.as_user(2);
select lives_ok($$select public.set_calendar_share(pg_temp.fx(11), true)$$, 'Ben shares his calendar with group 11');
select lives_ok($$select public.set_calendar_share(pg_temp.fx(12), true)$$, 'Ben shares his calendar with group 12');
select throws_ok($$select pg_temp.answer((select id from planning_rounds where client_key = pg_temp.fx(62)), 'calendar', 71)$$,
  'P0001', 'calendar_off_for_round', 'A calendar answer on a round that skips calendars is refused, share or not');
select is((select count(*) from round_availability
  where round_id = (select id from planning_rounds where client_key = pg_temp.fx(62))), 0::bigint, 'Nothing was written');
select is(pg_temp.answer((select id from planning_rounds where client_key = pg_temp.fx(62)), 'manual', 72) ->> 'updated', '1',
  'A manual answer on that round is accepted');
select lives_ok($$select pg_temp.answer((select id from planning_rounds where client_key = pg_temp.fx(61)), 'calendar', 73)$$,
  'A calendar answer on a round that uses calendars is still accepted');
select is((select count(*) from round_availability
  where round_id = (select id from planning_rounds where client_key = pg_temp.fx(61)) and source = 'calendar'), 1::bigint,
  'It is stored as a calendar answer');

select * from finish();
rollback;
