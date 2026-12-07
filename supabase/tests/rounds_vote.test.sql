-- TEC-167 (PLAN-5/6): ballots, time proposals, the atomic close, the legacy-pick guard and respond_v2.
-- Round 20 (group 11): Ana (1) organizer, Ben (2) and Cy (3) voters, Omar (4) outsider. The committed window is
-- Friday 11 December 6-10 PM; the comedy show has one session, Friday 7-9 PM. Ben proposes Saturday 2-6 PM, which
-- pairs with pottery and bowling but never the show. The show wins on approvals even though Saturday gets more time
-- votes, so it is planned on Friday. Round 21 (group 12, Dee 5 and Eve 6) ties on approvals and breaks it by the
-- earliest compatible start. Round 22 (group 13, Fay 7) has no ballots when the cron closes it.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

-- PGlite cannot load Supabase's safeupdate hook. Guard the function body against the
-- unconditional DELETE that the hook rejects when called through the API.
select ok(pg_get_functiondef('private.close_round_now(uuid)'::regprocedure) not like
  '%delete from round_close_rank;%', 'Round close works with the API safeupdate guard');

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
create function pg_temp.time_id(rid integer, ord integer) returns uuid language sql as
  $$ select c.id from round_time_candidates c where c.round_id = pg_temp.fx(rid) and c.ordinal = ord $$;
-- Ballot in round 20 as the current user.
create function pg_temp.ballot(acts integer[], ord integer, v integer, m integer) returns jsonb language sql as $$
  select public.submit_round_ballot(pg_temp.fx(20), array(select pg_temp.fx(a) from unnest(acts) a),
    pg_temp.time_id(20, ord), v, pg_temp.fx(m)) $$;

insert into auth.users (id) select pg_temp.fx(n) from generate_series(1, 7) n;
update profiles p set display_name = 'Member ' || n from generate_series(1, 7) n where p.id = pg_temp.fx(n);
insert into groups (id, name, owner_id, client_key) values
  (pg_temp.fx(11), 'Friday', pg_temp.fx(1), pg_temp.fx(11)),
  (pg_temp.fx(12), 'Tie', pg_temp.fx(5), pg_temp.fx(12)),
  (pg_temp.fx(13), 'Quiet', pg_temp.fx(7), pg_temp.fx(13)),
  (pg_temp.fx(14), 'Omar''s', pg_temp.fx(4), pg_temp.fx(14));
insert into group_members (group_id, user_id, role) values
  (pg_temp.fx(11), pg_temp.fx(1), 'owner'), (pg_temp.fx(11), pg_temp.fx(2), 'member'),
  (pg_temp.fx(11), pg_temp.fx(3), 'member'), (pg_temp.fx(12), pg_temp.fx(5), 'owner'),
  (pg_temp.fx(12), pg_temp.fx(6), 'member'), (pg_temp.fx(13), pg_temp.fx(7), 'owner'),
  (pg_temp.fx(14), pg_temp.fx(4), 'owner');

insert into experiences (id, name, category, price_kind, price_min, price_max, timing_kind, sessions, hours_text,
  duration_min, meeting_point, source, status) values
  (pg_temp.fx(101), 'Friday show', 'Music and film', 'exact', 20, 20, 'fixed',
   '[{"start_local": "2026-12-11T19:00", "end_local": "2026-12-11T21:00"}]', null, 120, 'Box office',
   'PLACEHOLDER:test', 'published'),
  (pg_temp.fx(102), 'Pottery', 'Make something', 'free', null, null, 'flexible', null, 'daily', 120, null,
   'PLACEHOLDER:test', 'published'),
  (pg_temp.fx(103), 'Bowling', 'Games and trivia', 'free', null, null, 'flexible', null, 'daily', null, null,
   'PLACEHOLDER:test', 'published'),
  (pg_temp.fx(104), 'Saturday matinee', 'Music and film', 'free', null, null, 'fixed',
   '[{"start_local": "2026-12-12T15:00", "end_local": "2026-12-12T17:00"}]', null, 120, null, 'PLACEHOLDER:test', 'published');

-- Round 20 goes through the real flow: commit Friday 6-10 PM, shortlist three, open.
insert into planning_rounds (id, group_id, organizer_id, mode, title, start_date, end_date, time_zone, collect_by, vote_by,
  client_key, request_hash) values
  (pg_temp.fx(20), pg_temp.fx(11), pg_temp.fx(1), 'find_time', 'Weekend', '2026-12-11', '2026-12-12', 'America/Chicago',
   now() + interval '1 day', now() + interval '2 days', pg_temp.fx(41), 'friday');
insert into round_members (round_id, user_id) select pg_temp.fx(20), pg_temp.fx(n) from generate_series(1, 3) n;
insert into round_slots (round_id, start_at, end_at)
  select pg_temp.fx(20), t, t + interval '1 hour'
  from private.round_slot_times('2026-12-11', '2026-12-12', 'America/Chicago', 10, 22) t;

select ok((select bool_and(c.relrowsecurity) from pg_class c where c.oid in ('public.round_ballots'::regclass,
  'public.round_ballot_activities'::regclass, 'public.round_time_pairs'::regclass)), 'RLS is on for the new tables');
select ok(not exists (select 1 from unnest(array['public.round_ballots', 'public.round_ballot_activities',
    'public.round_time_pairs']) t, unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p
  where has_table_privilege('authenticated', t, p) or has_table_privilege('anon', t, 'SELECT')),
  'No client writes; anon reads nothing');
select ok(not exists (select 1 from unnest(array['public.submit_round_ballot(uuid,uuid[],uuid,integer,uuid)',
    'public.propose_round_time(uuid,timestamptz,timestamptz,uuid)', 'public.close_round_vote(uuid)',
    'public.get_round_vote(uuid)', 'public.respond_v2(uuid,integer,text)']) f
  where has_function_privilege('anon', f, 'EXECUTE') or not has_function_privilege('authenticated', f, 'EXECUTE')),
  'The new RPCs are for signed-in users only');
select ok(not has_function_privilege('authenticated', 'private.close_round_now(uuid)', 'EXECUTE'),
  'Clients cannot call the close directly');

set local role authenticated;
select pg_temp.as_user(1);
select public.select_round_window(pg_temp.fx(20), pg_temp.cst('2026-12-11', 18), pg_temp.cst('2026-12-11', 22), 1);
select public.set_round_shortlist(pg_temp.fx(20), pg_temp.fx(101), true, 2);
select public.set_round_shortlist(pg_temp.fx(20), pg_temp.fx(102), true, 3);
select public.set_round_shortlist(pg_temp.fx(20), pg_temp.fx(103), true, 4);
create temp table opened as select public.open_round_vote(pg_temp.fx(20), 5, pg_temp.fx(60)) o;
create temp table pick as select (o ->> 'pick_id')::uuid as id from opened;
select is((select count(*) from round_time_pairs where time_id = pg_temp.time_id(20, 1)), 3::bigint,
  'Opening pairs Friday with all three activities');

-- Proposing a time.
select pg_temp.as_user(2);
select throws_ok(format($$select public.propose_round_time(%L, %L, %L, %L)$$, pg_temp.fx(20),
  pg_temp.cst('2026-12-12', 14), pg_temp.cst('2026-12-12', 17), pg_temp.fx(70)), 'P0001', 'invalid_window',
  'A proposal must be the round''s duration');
select throws_ok(format($$select public.propose_round_time(%L, %L, %L, %L)$$, pg_temp.fx(20),
  pg_temp.cst('2026-12-12', 20), pg_temp.cst('2026-12-13', 0), pg_temp.fx(70)), 'P0001', 'invalid_window',
  'A proposal must stay inside the round''s hours');
create temp table sat as select public.propose_round_time(pg_temp.fx(20), pg_temp.cst('2026-12-12', 14),
  pg_temp.cst('2026-12-12', 18), pg_temp.fx(70)) o;
select is((select o -> 'ordinal' from sat), '2'::jsonb, 'Ben proposes Saturday 2-6 PM');
select is(public.propose_round_time(pg_temp.fx(20), pg_temp.cst('2026-12-12', 14), pg_temp.cst('2026-12-12', 18),
  pg_temp.fx(70)) -> 'time_id', (select o -> 'time_id' from sat), 'A retry with the same key returns the same time');
select is(public.propose_round_time(pg_temp.fx(20), pg_temp.cst('2026-12-12', 14), pg_temp.cst('2026-12-12', 18),
  pg_temp.fx(71)) -> 'time_id', (select o -> 'time_id' from sat), 'The same interval with a new key is deduplicated');
select throws_ok(format($$select public.propose_round_time(%L, %L, %L, %L)$$, pg_temp.fx(20),
  pg_temp.cst('2026-12-12', 10), pg_temp.cst('2026-12-12', 14), pg_temp.fx(70)), 'P0001', 'client_key_reused',
  'A key reused for another interval is refused');
select is((select jsonb_agg(experience_id order by experience_id) from round_time_pairs where time_id = pg_temp.time_id(20, 2)),
  jsonb_build_array(pg_temp.fx(102), pg_temp.fx(103)), 'Saturday pairs with pottery and bowling, never the Friday show');

-- Ballots: validation.
select is(pg_temp.err($$select pg_temp.ballot('{101}', 2, 0, 80)$$), 'incompatible_choice/',
  'The Friday show with Saturday is refused');
select is(pg_temp.err($$select pg_temp.ballot('{}', 1, 0, 80)$$), 'invalid_ballot/', 'A ballot needs an activity');
select is(pg_temp.err($$select pg_temp.ballot('{101,101}', 1, 0, 80)$$), 'invalid_ballot/', 'No duplicate activities');
select is(pg_temp.err($$select pg_temp.ballot('{104}', 1, 0, 80)$$), 'activity_not_in_vote/',
  'An activity off the shortlist is refused');
select is(pg_temp.err(format($$select public.submit_round_ballot(%L, array[%L]::uuid[], %L, 0, %L)$$, pg_temp.fx(20),
  pg_temp.fx(101), pg_temp.fx(99), pg_temp.fx(80))), 'time_not_in_vote/', 'A time from nowhere is refused');
select is(pg_temp.err(format($$select public.submit_round_ballot(%L, array[%L]::uuid[], %L, 0, null)$$, pg_temp.fx(20),
  pg_temp.fx(101), pg_temp.time_id(20, 1))), 'mutation_id_required/', 'mutation_id is required');

-- Ballots: idempotency and compare-and-set.
create temp table ben1 as select pg_temp.ballot('{101}', 1, 0, 80) o;
select is((select (o -> 'ballot_version')::integer from ben1), 1, 'Ben''s first ballot is version 1');
select is(pg_temp.ballot('{101}', 1, 0, 80), (select o from ben1), 'The same mutation returns the stored result');
select is(pg_temp.ballot('{101}', 1, 7, 81) -> 'ballot_version', '1'::jsonb, 'The ballot already stored is a no-op at any version');
select is(pg_temp.err($$select pg_temp.ballot('{101,102}', 1, 0, 82)$$), 'stale_ballot/1', 'A stale change is refused with the version');
select is(pg_temp.ballot('{102,101}', 1, 1, 82) -> 'ballot_version', '2'::jsonb, 'Ben adds pottery');
select is(pg_temp.ballot('{101}', 1, 2, 83) -> 'ballot_version', '3'::jsonb, 'And takes it back off');
select pg_temp.as_user(1);
select pg_temp.ballot('{101,102}', 2, 0, 84);
select pg_temp.as_user(3);
select pg_temp.ballot('{101,103}', 2, 0, 85);
select pg_temp.as_user(4);
select throws_ok($$select pg_temp.ballot('{101}', 1, 0, 86)$$, '42501', 'not_a_member', 'An outsider cannot vote');
select throws_ok(format($$select public.get_round_vote(%L)$$, pg_temp.fx(20)), '42501', 'not_a_member',
  'An outsider cannot read the totals');

-- Privacy: own rows only, and the totals carry counts, never people.
select pg_temp.as_user(2);
select is((select count(*) from round_ballots) + (select count(*) from round_ballot_activities), 2::bigint,
  'Ben reads only his own ballot and approval');
select is((select jsonb_agg(a -> 'approvals' order by a ->> 'experience_id') from jsonb_array_elements(
  public.get_round_vote(pg_temp.fx(20)) -> 'activities') a), '[3, 1, 1]'::jsonb, 'Approvals per activity');
select is((select jsonb_agg(t -> 'votes' order by t -> 'ordinal') from jsonb_array_elements(
  public.get_round_vote(pg_temp.fx(20)) -> 'times') t), '[1, 2]'::jsonb, 'Time votes: Friday 1, Saturday 2');
select ok((public.get_round_vote(pg_temp.fx(20)) -> 'times')::text !~ pg_temp.fx(2)::text
  and (public.get_round_vote(pg_temp.fx(20)) -> 'times')::text !~ pg_temp.fx(3)::text,
  'Time totals name no voter (approvers are listed per activity, PL2)');

-- The linked pick refuses legacy votes and options.
select throws_ok(format($$select public.cast_vote(%L, 'yes')$$,
  (select option_id from round_shortlist where experience_id = pg_temp.fx(101))), 'P0001', 'round_ballot_required',
  'cast_vote is refused on a round''s pick');
select pg_temp.as_user(1);
select throws_ok(format($$select public.add_option(%L, %L)$$, (select id from pick), pg_temp.fx(104)), 'P0001',
  'round_ballot_required', 'add_option is refused on a round''s pick');

-- Closing.
select pg_temp.as_user(2);
select throws_ok(format($$select public.close_round_vote(%L)$$, pg_temp.fx(20)), '42501', 'not_organizer',
  'A voter cannot close before the deadline');
select pg_temp.as_user(1);
create temp table closed as select public.close_round_vote(pg_temp.fx(20)) o;
select is((select o - 'plan_id' from closed), jsonb_build_object('outcome', 'confirmed',
  'winner', jsonb_build_object('experience_id', pg_temp.fx(101), 'time_id', pg_temp.time_id(20, 1)),
  'tie_reason', 'most_approvals', 'rules_version', 2,
  'counts', jsonb_build_object('ballots', 3, 'eligible', 3, 'approvals', 3, 'time_votes', 1)),
  'The show wins on approvals and keeps its Friday time, though Saturday has more time votes');
create temp table plan as select (o ->> 'plan_id')::uuid as id from closed;
select is((select jsonb_build_array(v.revision, v.start_at = pg_temp.cst('2026-12-11', 19),
    v.end_at = pg_temp.cst('2026-12-11', 21), v.meeting_point, p.state, p.experience_id = pg_temp.fx(101),
    p.pick_id = (select id from pick))
  from plans p join plan_revisions v on v.plan_id = p.id where p.id = (select id from plan)),
  '[1, true, true, "Box office", "sent", true, true]'::jsonb, 'The plan is sent at the show''s session, revision 1');
select is((select jsonb_agg(jsonb_build_array(right(user_id::text, 1), status) order by user_id) from rsvps
  where plan_id = (select id from plan)), '[["1", "going"], ["2", "awaiting"], ["3", "awaiting"]]'::jsonb,
  'The organizer is Going and every other voter is awaiting a reply');
select is((select jsonb_build_array(stage, plan_id = (select id from plan)) from planning_rounds where id = pg_temp.fx(20)),
  '["confirmed", true]'::jsonb, 'The round is confirmed and linked to the plan');
reset role;
select is((select jsonb_build_array(state, winner_option_id = (select option_id from round_shortlist
    where experience_id = pg_temp.fx(101)), tie_rule) from picks where id = (select id from pick)),
  '["planned", true, "most_approvals"]'::jsonb, 'The linked pick is planned with the show as winner');
select is((select jsonb_agg(right(user_id::text, 1) order by user_id) from notification_log
  where plan_id = (select id from plan) and kind = 'plan_sent'), '["2", "3"]'::jsonb,
  'Outbox rows for the invitees, in the same transaction');

-- Repeated and racing closes return the frozen result and make no second plan.
select is(private.close_round_now(pg_temp.fx(20)), (select o from closed), 'A second close returns the frozen result');
select lives_ok(format($$select private.close_pick_now(%L)$$, (select id from pick)), 'The legacy close path is a no-op now');
update picks set deadline = now() - interval '1 minute' where id = (select id from pick);
select public.close_due_picks();
select is((select count(*) from plans where group_id = pg_temp.fx(11)), 1::bigint, 'Still exactly one plan');
set local role authenticated;
select pg_temp.as_user(2);
select is(public.close_round_vote(pg_temp.fx(20)), (select o from closed), 'A voter reads the frozen result');
select is(pg_temp.err($$select pg_temp.ballot('{102}', 1, 3, 87)$$), 'voting_closed/', 'A ballot after the close is refused');
select is(pg_temp.ballot('{101}', 1, 0, 83) -> 'ballot_version', '3'::jsonb, 'A lost reply can still be replayed');
select throws_ok(format($$select public.propose_round_time(%L, %L, %L, %L)$$, pg_temp.fx(20),
  pg_temp.cst('2026-12-12', 10), pg_temp.cst('2026-12-12', 14), pg_temp.fx(72)), 'P0001', 'voting_closed',
  'No proposals after the close');

-- respond_v2.
select is(public.respond_v2((select id from plan), 1, 'maybe'), jsonb_build_object('revision', 1, 'counts',
  jsonb_build_object('going', 1, 'maybe', 1, 'cant_go', 0, 'awaiting', 1, 'needs_reconfirm', 0)), 'Ben answers Maybe');
select is(public.respond_v2((select id from plan), 1, 'maybe') -> 'counts' -> 'maybe', '1'::jsonb, 'Answering again counts once');
select throws_ok(format($$select public.respond((%L)::uuid, 1, 'maybe')$$, (select id from plan)), 'P0001', 'invalid_status',
  'Legacy respond still refuses Maybe');
select throws_ok(format($$select public.respond_v2(%L, 1, 'awaiting')$$, (select id from plan)), 'P0001', 'invalid_status',
  'No reply cannot be sent as an answer');
select pg_temp.as_user(1);
select throws_ok(format($$select public.respond_v2(%L, 1, 'maybe')$$, (select id from plan)), 'P0001',
  'organizer_cannot_decline', 'The organizer stays Going');
select is((public.edit_plan((select id from plan), '{"start_local": "2026-12-11T19:30"}') ->> 'revision')::integer, 2,
  'A material edit makes revision 2');
reset role;
select is((select status from rsvps where plan_id = (select id from plan) and user_id = pg_temp.fx(2)), 'needs_reconfirm',
  'Maybe moves to needs_reconfirm on a material change');
select is((select count(*) from notification_log where plan_id = (select id from plan) and user_id = pg_temp.fx(2)
  and kind = 'material_change'), 1::bigint, 'And Ben is told');
set local role authenticated;
select pg_temp.as_user(3);
select is(pg_temp.err(format($$select public.respond_v2(%L, 1, 'going')$$, (select id from plan))), 'stale_revision/2',
  'A stale RSVP is refused with the current revision');
select is(public.respond_v2((select id from plan), 2, 'cant_go') -> 'counts' -> 'cant_go', '1'::jsonb,
  'Cy answers on the current revision');

-- A legacy plan takes no Maybe.
reset role;
insert into plans (id, group_id, organizer_id, experience_id, experience_name, experience_category, state, current_revision, client_key)
  values (pg_temp.fx(90), pg_temp.fx(11), pg_temp.fx(1), pg_temp.fx(102), 'Pottery', 'Make something', 'sent', 1, pg_temp.fx(91));
insert into plan_revisions values (pg_temp.fx(90), 1, now() + interval '3 days', now() + interval '4 days', 'America/Chicago',
  'Door', null, '{"kind":"free"}', false);
insert into rsvps values (pg_temp.fx(90), pg_temp.fx(1), 'going', 1, null), (pg_temp.fx(90), pg_temp.fx(2), 'awaiting', 1, null);
set local role authenticated;
select pg_temp.as_user(2);
select throws_ok(format($$select public.respond_v2(%L, 1, 'maybe')$$, pg_temp.fx(90)), 'P0001', 'maybe_not_supported',
  'Maybe is only for a round''s plan');
select is(public.respond_v2(pg_temp.fx(90), 1, 'going') -> 'counts' -> 'going', '2'::jsonb, 'Going works on a legacy plan');

-- Round 21: approvals tie 2-2. The matinee fits only Saturday and the show only Friday, so the show wins on the
-- earlier start although the matinee was shortlisted first.
reset role;
insert into planning_rounds (id, group_id, organizer_id, mode, title, start_date, end_date, time_zone, collect_by, vote_by,
  client_key, request_hash, stage, vote_rules_version) values
  (pg_temp.fx(21), pg_temp.fx(12), pg_temp.fx(5), 'find_time', 'Tie', '2026-12-11', '2026-12-12', 'America/Chicago',
   now() + interval '1 day', now() + interval '2 days', pg_temp.fx(42), 'tie', 'voting', 2);
insert into round_members (round_id, user_id) values (pg_temp.fx(21), pg_temp.fx(5)), (pg_temp.fx(21), pg_temp.fx(6));
insert into picks (id, group_id, organizer_id, client_key, deadline) values
  (pg_temp.fx(31), pg_temp.fx(12), pg_temp.fx(5), pg_temp.fx(31), now() + interval '2 days');
insert into pick_options (id, pick_id, experience_id, position) values
  (pg_temp.fx(32), pg_temp.fx(31), pg_temp.fx(104), 1), (pg_temp.fx(33), pg_temp.fx(31), pg_temp.fx(101), 2);
update planning_rounds set pick_id = pg_temp.fx(31) where id = pg_temp.fx(21);
insert into round_shortlist (round_id, experience_id, position, option_id) values
  (pg_temp.fx(21), pg_temp.fx(104), 1, pg_temp.fx(32)), (pg_temp.fx(21), pg_temp.fx(101), 2, pg_temp.fx(33));
insert into round_time_candidates (round_id, start_at, end_at, ordinal) values
  (pg_temp.fx(21), pg_temp.cst('2026-12-12', 14), pg_temp.cst('2026-12-12', 18), 1),
  (pg_temp.fx(21), pg_temp.cst('2026-12-11', 18), pg_temp.cst('2026-12-11', 22), 2);
set local role authenticated;
select pg_temp.as_user(5);
select public.submit_round_ballot(pg_temp.fx(21), array[pg_temp.fx(104), pg_temp.fx(101)], pg_temp.time_id(21, 1), 0, pg_temp.fx(88));
select pg_temp.as_user(6);
select public.submit_round_ballot(pg_temp.fx(21), array[pg_temp.fx(104), pg_temp.fx(101)], pg_temp.time_id(21, 2), 0, pg_temp.fx(89));
reset role;
update picks set deadline = now() - interval '1 minute' where id = pg_temp.fx(31);
update planning_rounds set collect_by = now() - interval '1 hour', vote_by = now() - interval '1 minute'
  where id = pg_temp.fx(21);
select public.close_due_picks();
select is((select jsonb_build_array(stage, close_result -> 'winner' ->> 'experience_id' = pg_temp.fx(101)::text,
    close_result -> 'winner' ->> 'time_id' = pg_temp.time_id(21, 2)::text, close_result ->> 'tie_reason')
  from planning_rounds where id = pg_temp.fx(21)), '["confirmed", true, true, "earliest_start"]'::jsonb,
  'Scheduled close confirms the earliest compatible start in a 2-2 tie');

-- Round 22: nobody voted when the cron closes it.
reset role;
insert into planning_rounds (id, group_id, organizer_id, mode, title, start_date, end_date, time_zone, collect_by, vote_by,
  client_key, request_hash, stage, vote_rules_version) values
  (pg_temp.fx(22), pg_temp.fx(13), pg_temp.fx(7), 'find_time', 'Quiet', '2026-12-11', '2026-12-12', 'America/Chicago',
   now() - interval '2 days', now() - interval '1 minute', pg_temp.fx(43), 'quiet', 'voting', 2);
insert into round_members (round_id, user_id) values (pg_temp.fx(22), pg_temp.fx(7));
insert into picks (id, group_id, organizer_id, client_key, deadline) values
  (pg_temp.fx(34), pg_temp.fx(13), pg_temp.fx(7), pg_temp.fx(34), now() - interval '1 minute');
insert into pick_options (id, pick_id, experience_id, position) values
  (pg_temp.fx(35), pg_temp.fx(34), pg_temp.fx(102), 1), (pg_temp.fx(36), pg_temp.fx(34), pg_temp.fx(103), 2);
update planning_rounds set pick_id = pg_temp.fx(34) where id = pg_temp.fx(22);
insert into round_shortlist (round_id, experience_id, position, option_id) values
  (pg_temp.fx(22), pg_temp.fx(102), 1, pg_temp.fx(35)), (pg_temp.fx(22), pg_temp.fx(103), 2, pg_temp.fx(36));
select public.close_due_picks();
select is((select jsonb_build_array(stage, plan_id, close_result -> 'outcome', close_result -> 'plan_id')
  from planning_rounds where id = pg_temp.fx(22)), '["no_votes", null, "no_votes", null]'::jsonb,
  'The cron closes a round with no ballots as no_votes');
select is((select count(*) from plans where group_id = pg_temp.fx(13)), 0::bigint, 'Zero ballots make no plan');
select is((select jsonb_build_array(state, winner_option_id, tie_rule) from picks where id = pg_temp.fx(34)),
  '["closed", null, "no_votes"]'::jsonb, 'The linked pick closes by the round rule, not legacy scoring');

-- The organizer can also close immediately when their new vote has no ballots.
insert into planning_rounds (id, group_id, organizer_id, mode, title, start_date, end_date, time_zone, collect_by, vote_by,
  client_key, request_hash, stage, vote_rules_version) values
  (pg_temp.fx(23), pg_temp.fx(13), pg_temp.fx(7), 'find_time', 'Early close', '2026-12-11', '2026-12-12', 'America/Chicago',
   now() + interval '1 hour', now() + interval '2 hours', pg_temp.fx(44), 'early-close', 'voting', 2);
insert into round_members (round_id, user_id) values (pg_temp.fx(23), pg_temp.fx(7));
insert into picks (id, group_id, organizer_id, client_key, deadline) values
  (pg_temp.fx(37), pg_temp.fx(13), pg_temp.fx(7), pg_temp.fx(37), now() + interval '2 hours');
update planning_rounds set pick_id = pg_temp.fx(37) where id = pg_temp.fx(23);
set local role authenticated;
select pg_temp.as_user(7);
select is(public.close_round_vote(pg_temp.fx(23)) ->> 'outcome', 'no_votes', 'The organizer can close a vote with no ballots early');

select * from finish();
rollback;
