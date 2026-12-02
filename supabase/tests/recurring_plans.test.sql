-- TEC-183 (U3): a round's repeat intent reaches its plan, the hub's recurring rows, and stopping them.
-- Maya organizes in group g; Jordan is a member invited to her plans; Omar is a member who was not invited;
-- Pat is outside the group.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();
create function pg_temp.id(text) returns uuid language sql immutable as 'select md5($1)::uuid';
create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.id(u)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(u))::text, true) $$;
create function pg_temp.day(n int, hhmm text) returns text language sql as $$
  select to_char(now() + make_interval(days => n), 'YYYY-MM-DD') || 'T' || hhmm $$;
create function pg_temp.pid(plan text) returns uuid language sql as $$
  select id from plans where client_key = pg_temp.id(plan) $$;
create function pg_temp.start_in(plan text, d interval) returns void language sql as $$
  update plan_revisions v set start_at = now() + d, end_at = now() + d + interval '2 hours'
  from plans p where p.id = pg_temp.pid(plan) and v.plan_id = p.id and v.revision = p.current_revision $$;
create function pg_temp.send(plan text) returns void language sql as $$
  select public.send_plan(pg_temp.id(plan), pg_temp.id('g'), pg_temp.id('sketch'),
    pg_temp.day(4, '14:00'), pg_temp.day(4, '16:00'), 'Park entrance', null, array[pg_temp.id('jordan')]) $$;
create function pg_temp.rows(u text) returns text language plpgsql as $$
begin
  perform pg_temp.as_user(u);
  return (select coalesce(string_agg(kind || ':' || title || ':' || repeat_rule || ':' || can_stop, ','), '')
    from public.group_repeats(pg_temp.id('g')));
end $$;
-- A round as the superuser, with Maya and Jordan in its snapshot.
create function pg_temp.round(name text, rule text, stage text) returns void language sql as $$
  insert into planning_rounds (id, group_id, organizer_id, mode, title, start_date, end_date, time_zone,
      collect_by, vote_by, repeat_rule, stage, client_key, request_hash)
    values (pg_temp.id(name), pg_temp.id('g'), pg_temp.id('maya'), 'find_time', initcap(name),
      current_date + 3, current_date + 4, 'America/Chicago', now() + interval '1 day', now() + interval '2 days',
      rule, stage, pg_temp.id(name), 'h');
  insert into round_members (round_id, user_id) select pg_temp.id(name), pg_temp.id(n) from unnest(array['maya','jordan']) n;
$$;

insert into auth.users (id) select pg_temp.id(n) from unnest(array['maya','jordan','omar','pat']) n;
update profiles p set display_name = initcap(n) from unnest(array['maya','jordan','omar','pat']) n where p.id = pg_temp.id(n);
insert into groups (id, name, owner_id, client_key) values (pg_temp.id('g'), 'Crew', pg_temp.id('maya'), pg_temp.id('g'));
insert into group_members (group_id, user_id, role)
  select pg_temp.id('g'), pg_temp.id(n), case when n = 'maya' then 'owner' else 'member' end
  from unnest(array['maya','jordan','omar']) n;
insert into experiences (id, name, category, price_kind, timing_kind, source)
  values (pg_temp.id('sketch'), 'Sketch and stroll', 'Arts', 'free', 'flexible', 'PLACEHOLDER: test');

select has_function('public', 'group_repeats', array['uuid'], 'group_repeats has the agreed argument');
select has_function('public', 'stop_round_repeat', array['uuid'], 'stop_round_repeat has the agreed argument');
select ok(not has_function_privilege('anon', 'public.group_repeats(uuid)', 'EXECUTE'), 'Signed-out clients cannot list repeats');
select ok(not has_function_privilege('anon', 'public.stop_round_repeat(uuid)', 'EXECUTE'), 'Signed-out clients cannot stop a round');
select ok(not has_function_privilege('authenticated', 'private.apply_round_repeat()', 'EXECUTE'), 'Clients cannot call the trigger');
select is((select array_agg(p.proconfig[1]) from pg_proc p where p.proname in ('group_repeats', 'stop_round_repeat', 'apply_round_repeat')),
  array['search_path=""', 'search_path=""', 'search_path=""'], 'Every new function pins search_path');
select ok((select bool_and(p.prosecdef) from pg_proc p where p.proname in ('group_repeats', 'stop_round_repeat', 'apply_round_repeat')),
  'Every new function is security definer');

-- 3.1 repeat intent: the round's rule reaches the plan its close links, and only then.
set local role authenticated;
select pg_temp.as_user('maya');
select pg_temp.send('weekly');
select pg_temp.send('plain');
reset role;
select pg_temp.round('friday', 'every_2_weeks', 'voting');
select pg_temp.round('saturday', null, 'no_votes');
update planning_rounds set stage = 'confirmed', plan_id = pg_temp.pid('weekly') where id = pg_temp.id('friday');
select is((select repeat_rule from plans where id = pg_temp.pid('weekly')), 'every_2_weeks',
  'A confirmed round passes its repeat rule to its plan');
update planning_rounds set plan_id = pg_temp.pid('plain') where id = pg_temp.id('saturday');
select is((select repeat_rule from plans where id = pg_temp.pid('plain')), null, 'A round without a rule leaves the plan alone');
update planning_rounds set plan_id = null where id = pg_temp.id('saturday');
update planning_rounds set plan_id = null, stage = 'collecting' where id = pg_temp.id('friday');
update planning_rounds set repeat_rule = 'weekly' where id = pg_temp.id('friday');
update planning_rounds set plan_id = pg_temp.pid('weekly') where id = pg_temp.id('friday');
select is((select repeat_rule from plans where id = pg_temp.pid('weekly')), 'every_2_weeks',
  'A rule the plan already has is not overwritten');
update planning_rounds set plan_id = null where id = pg_temp.id('friday');

-- The weekly plan (now every 2 weeks) moves into the past, so its next date is ahead and it is in group history.
select pg_temp.start_in('weekly', interval '-1 day');
update planning_rounds set repeat_rule = 'monthly' where id = pg_temp.id('friday');
select is(public.notify_plan_again(), 0, 'Two weeks out, no reminder is due yet');
select pg_temp.start_in('weekly', interval '-8 days');
select is(public.notify_plan_again(), 1, 'Inside the 7-day window a reminder is written');

set local role authenticated;
select is(pg_temp.rows('maya'), 'round:Friday:monthly:true,plan:Sketch and stroll:every_2_weeks:true',
  'The organizer sees the round intent and the repeating plan, and can stop both');
select is(pg_temp.rows('jordan'), 'round:Friday:monthly:false,plan:Sketch and stroll:every_2_weeks:false',
  'An invited member sees both rows but cannot stop them');
select is(pg_temp.rows('omar'), '', 'A member who was not invited or in the round sees neither');
select pg_temp.as_user('pat');
select throws_ok($$select * from public.group_repeats(pg_temp.id('g'))$$, '42501', 'not_a_member', 'An outsider is refused');

-- Stopping a plan: future reminders go, the plan and its history stay.
select pg_temp.as_user('jordan');
select throws_ok($$select public.set_repeat(pg_temp.pid('weekly'), null)$$, '42501', null, 'An invitee cannot stop it');
select pg_temp.as_user('maya');
select lives_ok($$select public.set_repeat(pg_temp.pid('weekly'), null)$$, 'The organizer stops repeating');
reset role;
select is((select count(*) from notification_log where kind = 'plan_again' and plan_id = pg_temp.pid('weekly') and sent_at is null),
  0::bigint, 'Unsent reminders are cancelled');
select is(public.notify_plan_again(), 0, 'The job writes no new reminder');
select is((select state from plans where id = pg_temp.pid('weekly')), 'sent', 'The plan itself is untouched');
set local role authenticated;
select pg_temp.as_user('jordan');
select ok(exists (select 1 from public.group_history(pg_temp.id('g')) h where h.plan_id = pg_temp.pid('weekly')),
  'The past outing stays in the invitee''s group history');
select is(pg_temp.rows('maya'), 'round:Friday:monthly:true', 'The hub no longer lists the plan');

-- Stopping a round's intent before it confirms.
select pg_temp.as_user('jordan');
select throws_ok($$select public.stop_round_repeat(pg_temp.id('friday'))$$, '42501', 'not_organizer', 'A voter cannot stop the round');
select pg_temp.as_user('maya');
select throws_ok($$select public.stop_round_repeat(pg_temp.id('nothing'))$$, '42501', 'not_organizer', 'An unknown round looks like not the organizer');
select lives_ok($$select public.stop_round_repeat(pg_temp.id('friday'))$$, 'The organizer stops the round repeating');
select lives_ok($$select public.stop_round_repeat(pg_temp.id('friday'))$$, 'Stopping again is a no-op');
select is(pg_temp.rows('maya'), '', 'Nothing repeats now');
reset role;
select is((select repeat_rule from planning_rounds where id = pg_temp.id('friday')), null, 'The round has no rule');
update planning_rounds set stage = 'confirmed', plan_id = pg_temp.pid('plain') where id = pg_temp.id('friday');
select is((select repeat_rule from plans where id = pg_temp.pid('plain')), null, 'A stopped round confirms without repeating');
update planning_rounds set repeat_rule = 'weekly' where id = pg_temp.id('friday');
set local role authenticated;
select pg_temp.as_user('maya');
select throws_ok($$select public.stop_round_repeat(pg_temp.id('friday'))$$, 'P0001', 'round_not_active',
  'A confirmed round is stopped through its plan');

select * from finish();
rollback;
