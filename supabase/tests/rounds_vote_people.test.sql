-- TEC-168 (PLAN-5 review): approvers per activity, free counts and sessions per time, remind_recipients,
-- restart_round and cancel_round.
-- Round 20 (group 11): Ana (1) organizer, Ben (2) and Cy (3) members, Omar (4) outsider. Friday 11 December 6-10 PM is
-- committed; Ana and Ben are free all four hours, Cy is busy at 6 PM. The show has one session, Friday 7-9 PM.
-- Round 23 (group 12): Dee (5) organizer and Eve (6). Its vote closes with no ballots, then Dee starts over.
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
create function pg_temp.time_id(rid integer, ord integer) returns uuid language sql as
  $$ select c.id from round_time_candidates c where c.round_id = pg_temp.fx(rid) and c.ordinal = ord $$;
create function pg_temp.remind(k integer, ids uuid[], pending boolean) returns jsonb language sql as
  $$ select public.remind_recipients(pg_temp.fx(20), 'round_vote', ids, pending, pg_temp.fx(k)) $$;

insert into auth.users (id) select pg_temp.fx(n) from generate_series(1, 6) n;
update profiles p set display_name = 'Member ' || n from generate_series(1, 6) n where p.id = pg_temp.fx(n);
insert into groups (id, name, owner_id, client_key) values
  (pg_temp.fx(11), 'Friday', pg_temp.fx(1), pg_temp.fx(11)), (pg_temp.fx(12), 'Quiet', pg_temp.fx(5), pg_temp.fx(12)),
  (pg_temp.fx(14), 'Omar''s', pg_temp.fx(4), pg_temp.fx(14));
insert into group_members (group_id, user_id, role) values
  (pg_temp.fx(11), pg_temp.fx(1), 'owner'), (pg_temp.fx(11), pg_temp.fx(2), 'member'),
  (pg_temp.fx(11), pg_temp.fx(3), 'member'), (pg_temp.fx(12), pg_temp.fx(5), 'owner'),
  (pg_temp.fx(12), pg_temp.fx(6), 'member'), (pg_temp.fx(14), pg_temp.fx(4), 'owner');
insert into experiences (id, name, category, price_kind, price_min, price_max, timing_kind, sessions, hours_text,
  duration_min, source, status) values
  (pg_temp.fx(101), 'Friday show', 'Music and film', 'exact', 20, 20, 'fixed',
   '[{"start_local": "2026-12-11T19:00", "end_local": "2026-12-11T21:00"}]', null, 120, 'PLACEHOLDER:test', 'published'),
  (pg_temp.fx(102), 'Pottery', 'Make something', 'free', null, null, 'flexible', null, 'daily', 120, 'PLACEHOLDER:test',
   'published');

insert into planning_rounds (id, group_id, organizer_id, mode, title, start_date, end_date, time_zone, collect_by, vote_by,
  client_key, request_hash) values
  (pg_temp.fx(20), pg_temp.fx(11), pg_temp.fx(1), 'find_time', 'Weekend', '2026-12-11', '2026-12-12', 'America/Chicago',
   now() + interval '1 day', now() + interval '2 days', pg_temp.fx(41), 'friday'),
  (pg_temp.fx(23), pg_temp.fx(12), pg_temp.fx(5), 'find_time', 'Quiet', '2026-12-11', '2026-12-12', 'America/Chicago',
   now() + interval '1 day', now() + interval '2 days', pg_temp.fx(43), 'quiet');
insert into round_members (round_id, user_id) select pg_temp.fx(20), pg_temp.fx(n) from generate_series(1, 3) n;
insert into round_members (round_id, user_id) values (pg_temp.fx(23), pg_temp.fx(5)), (pg_temp.fx(23), pg_temp.fx(6));
insert into round_slots (round_id, start_at, end_at)
  select rid, t, t + interval '1 hour'
  from unnest(array[pg_temp.fx(20), pg_temp.fx(23)]) rid,
       private.round_slot_times('2026-12-11', '2026-12-12', 'America/Chicago', 10, 22) t;
insert into round_availability (round_id, slot_id, user_id, status)
  select s.round_id, s.id, u.id, case when u.id = pg_temp.fx(3) and s.start_at = pg_temp.cst('2026-12-11', 18)
                                      then 'busy' else 'free' end
  from round_slots s cross join (values (pg_temp.fx(1)), (pg_temp.fx(2)), (pg_temp.fx(3))) u(id)
  where s.round_id = pg_temp.fx(20) and s.start_at >= pg_temp.cst('2026-12-11', 18) and s.end_at <= pg_temp.cst('2026-12-11', 22);
insert into round_availability (round_id, slot_id, user_id, status)
  select s.round_id, s.id, pg_temp.fx(6), 'free' from round_slots s
  where s.round_id = pg_temp.fx(23) and s.start_at >= pg_temp.cst('2026-12-11', 18) and s.end_at <= pg_temp.cst('2026-12-11', 22);

select ok(not exists (select 1 from unnest(array['public.remind_recipients(uuid,text,uuid[],boolean,uuid)',
    'public.restart_round(uuid,uuid)', 'public.cancel_round(uuid)']) f
  where has_function_privilege('anon', f, 'EXECUTE') or not has_function_privilege('authenticated', f, 'EXECUTE')),
  'The new RPCs are for signed-in users only');

set local role authenticated;
select pg_temp.as_user(1);
select public.select_round_window(pg_temp.fx(20), pg_temp.cst('2026-12-11', 18), pg_temp.cst('2026-12-11', 22), 1);
select public.set_round_shortlist(pg_temp.fx(20), pg_temp.fx(101), true, 2);
select public.set_round_shortlist(pg_temp.fx(20), pg_temp.fx(102), true, 3);
create temp table pick as select (public.open_round_vote(pg_temp.fx(20), 4, pg_temp.fx(60)) ->> 'pick_id')::uuid as id;
select pg_temp.as_user(2);
select public.submit_round_ballot(pg_temp.fx(20), array[pg_temp.fx(101), pg_temp.fx(102)], pg_temp.time_id(20, 1), 0,
  pg_temp.fx(80));

-- get_round_vote: approvers, free counts and the show's session.
select pg_temp.as_user(3);
create temp table tally as select public.get_round_vote(pg_temp.fx(20)) t;
select is((select jsonb_agg(a -> 'voter_ids' order by a ->> 'experience_id') from tally, jsonb_array_elements(t -> 'activities') a),
  jsonb_build_array(jsonb_build_array(pg_temp.fx(2)), jsonb_build_array(pg_temp.fx(2))),
  'Each activity lists who approved it');
select is((select jsonb_agg(a -> 'approvals') from tally, jsonb_array_elements(t -> 'activities') a), '[1, 1]'::jsonb,
  'Approvals still count the same people');
select is((select t -> 'times' -> 0 -> 'free_count' from tally), '2'::jsonb,
  'Two of three are free for all of Friday 6-10 PM (Cy is busy at 6)');
select is((select t -> 'times' -> 0 -> 'partial_free_count' from tally), '1'::jsonb,
  'Cy is free for part of the time and is counted separately');
select is((select t -> 'pending_reminders' from tally), '1'::jsonb,
  'The organizer and the member who voted are both excluded from reminders');
select is((select t -> 'times' -> 0 -> 'sessions' from tally), jsonb_build_array(jsonb_build_object(
    'experience_id', pg_temp.fx(101), 'start_at', '2026-12-12T01:00:00Z', 'end_at', '2026-12-12T03:00:00Z')),
  'Friday carries the show''s 7-9 PM session; the flexible pottery has none');
select is((select t -> 'replaced_by' from tally), 'null'::jsonb, 'Not restarted');

-- remind_recipients.
select throws_ok($$select pg_temp.remind(90, null, true)$$, '42501', 'not_organizer', 'Only the organizer reminds');
select pg_temp.as_user(4);
select throws_ok($$select pg_temp.remind(90, null, true)$$, '42501', 'not_a_member', 'An outsider cannot remind');
select pg_temp.as_user(1);
select throws_ok($$select public.remind_recipients(pg_temp.fx(20), 'plan', null, true, pg_temp.fx(90))$$,
  'P0001', 'unsupported_kind', 'Unknown kinds are refused');
select throws_ok(format($$select pg_temp.remind(90, array[%L]::uuid[], true)$$, pg_temp.fx(3)), 'P0001',
  'invalid_recipients', 'Recipients or all pending, not both');
select throws_ok($$select pg_temp.remind(90, null, false)$$, 'P0001', 'invalid_recipients', 'One of them is required');
select throws_ok($$select public.remind_recipients(pg_temp.fx(20), 'round_vote', null, true, null)$$, 'P0001',
  'client_key_required', 'client_key is required');
select is(pg_temp.remind(90, null, true), '{"sent_count": 1, "skipped_count": 0}'::jsonb,
  'Remind all reaches Cy, the one member without a ballot (never the organizer)');
select is(pg_temp.remind(90, null, true), '{"sent_count": 1, "skipped_count": 0}'::jsonb,
  'A retry with the same key returns the same count');
select is(pg_temp.remind(91, null, true), '{"sent_count": 0, "skipped_count": 1}'::jsonb,
  'Cy is not reminded again within 3 hours');
select is(pg_temp.remind(92, array[pg_temp.fx(2), pg_temp.fx(4)], false), '{"sent_count": 0, "skipped_count": 2}'::jsonb,
  'Someone who voted or is not in the round is skipped');
reset role;
select is((select jsonb_agg(jsonb_build_array(user_id = pg_temp.fx(3), kind, pick_id = (select id from pick), plan_id))
  from notification_log where event_key like 'round_remind:%'), '[[true, "organizer_nudge", true, null]]'::jsonb,
  'One outbox row: a nudge to Cy linked to the round''s pick');
set local role authenticated;
select pg_temp.as_user(1);
select throws_ok(format($$select public.cancel_round(%L)$$, pg_temp.fx(20)), 'P0001', 'not_cancellable',
  'A round that is voting is not cancelled');
select throws_ok(format($$select public.restart_round(%L, %L)$$, pg_temp.fx(20), pg_temp.fx(61)), 'P0001',
  'not_restartable', 'Only a vote with no ballots starts over');

-- Round 23: no ballots, then restart.
select pg_temp.as_user(5);
select public.select_round_window(pg_temp.fx(23), pg_temp.cst('2026-12-11', 18), pg_temp.cst('2026-12-11', 22), 1);
select public.set_round_shortlist(pg_temp.fx(23), pg_temp.fx(102), true, 2);
select public.set_round_shortlist(pg_temp.fx(23), pg_temp.fx(101), true, 3);
select public.open_round_vote(pg_temp.fx(23), 4, pg_temp.fx(62));
select is(public.close_round_vote(pg_temp.fx(23)) ->> 'outcome', 'no_votes', 'Dee closes a vote no one answered');
select pg_temp.as_user(6);
select throws_ok(format($$select public.restart_round(%L, %L)$$, pg_temp.fx(23), pg_temp.fx(63)), '42501',
  'not_organizer', 'Only the organizer starts over');
select throws_ok(format($$select public.cancel_round(%L)$$, pg_temp.fx(23)), '42501', 'not_organizer',
  'Only the organizer cancels');
select pg_temp.as_user(5);
select throws_ok(format($$select public.restart_round(%L, null)$$, pg_temp.fx(23)), 'P0001', 'client_key_required',
  'client_key is required');
create temp table restarted as select public.restart_round(pg_temp.fx(23), pg_temp.fx(63)) o;
create temp table fresh as select (o ->> 'round_id')::uuid as id from restarted;
select is((select o ->> 'stage' from restarted), 'shortlisting', 'The new round opens at the shortlist');
select is(public.restart_round(pg_temp.fx(23), pg_temp.fx(63)) ->> 'round_id', (select id::text from fresh),
  'A retry with the same key returns the same round');
select throws_ok(format($$select public.restart_round(%L, %L)$$, pg_temp.fx(23), pg_temp.fx(64)), 'P0001',
  'already_restarted', 'A second restart with a new key is refused');
select is(public.get_round_vote(pg_temp.fx(23)) ->> 'replaced_by', (select id::text from fresh),
  'The old vote points at the new round');
select is((select jsonb_build_array(r.stage, r.selected_start_at = pg_temp.cst('2026-12-11', 18),
    r.selected_end_at = pg_temp.cst('2026-12-11', 22), r.selected_window_id is not null, r.vote_by > now(),
    r.vote_by <= r.selected_start_at, r.pick_id, r.title)
  from planning_rounds r where r.id = (select id from fresh)),
  '["shortlisting", true, true, true, true, true, null, "Quiet"]'::jsonb,
  'Same committed time, a fresh vote deadline before it starts, no pick yet');
select is((select jsonb_agg(experience_id order by position) from round_shortlist where round_id = (select id from fresh)),
  jsonb_build_array(pg_temp.fx(102), pg_temp.fx(101)), 'The shortlist carries over in order');
select is((select count(*) from round_members where round_id = (select id from fresh)), 2::bigint, 'Both members carry over');
reset role;
select is((select count(*) from round_availability where round_id = (select id from fresh)), 4::bigint,
  'Their availability carries over');
set local role authenticated;
select pg_temp.as_user(5);
select is(public.open_round_vote((select id from fresh),
    (select version from planning_rounds where id = (select id from fresh)), pg_temp.fx(65)) ->> 'stage', 'voting',
  'The new round opens its vote the usual way');
select throws_ok(format($$select public.cancel_round(%L)$$, pg_temp.fx(23)), 'P0001', 'already_restarted',
  'The replaced round cannot be cancelled');

-- cancel_round on a round with no vote yet.
reset role;
update planning_rounds set stage = 'no_votes', close_result = '{"outcome": "no_votes"}', replaced_by = null
  where id = pg_temp.fx(20);
set local role authenticated;
select pg_temp.as_user(1);
select is(public.cancel_round(pg_temp.fx(20)) ->> 'stage', 'cancelled', 'Ana cancels the round');
select is(public.cancel_round(pg_temp.fx(20)) ->> 'stage', 'cancelled', 'Cancelling again returns the same state');
select is((select cancelled_at is not null from planning_rounds where id = pg_temp.fx(20)), true, 'The time is kept');
select throws_ok(format($$select public.restart_round(%L, %L)$$, pg_temp.fx(20), pg_temp.fx(66)), 'P0001',
  'not_restartable', 'A cancelled round cannot start over');

select * from finish();
rollback;
