begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();
create function pg_temp.id(text) returns uuid language sql immutable as 'select md5($1)::uuid';
create function pg_temp.as_user(u text, anon boolean default false) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.id(u)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(u), 'is_anonymous', anon)::text, true) $$;
create function pg_temp.summary() returns jsonb language sql as $$ select to_jsonb(s) from profile_summary() s $$;

-- Fixture. me attends a, b, c, g and answers No on e. d is cancelled, f is unanswered, g has no catalog experience.
-- other attends a and h only. a and b are the same place (e1); c is e2.
insert into auth.users (id) select pg_temp.id(n) from unnest(array['me', 'other', 'organizer', 'nameless']) n;
update profiles set display_name = 'Name of ' || id::text where id <> pg_temp.id('nameless');
insert into experiences (id, name, category, price_kind, timing_kind, source)
  select pg_temp.id(n), n, 'art', 'free', 'flexible', 'PLACEHOLDER: profile summary test' from unnest(array['e1', 'e2']) n;
insert into groups (id, name, owner_id, client_key, archived_at)
  select pg_temp.id(g), g, pg_temp.id('organizer'), pg_temp.id(g || 'k'), case when g = 'g4' then now() end
  from unnest(array['g1', 'g2', 'g3', 'g4', 'g5']) g;
insert into group_members (group_id, user_id, removed_at, blocked) values
  (pg_temp.id('g1'), pg_temp.id('me'), null, false),
  (pg_temp.id('g2'), pg_temp.id('me'), now(), false),
  (pg_temp.id('g3'), pg_temp.id('me'), null, true),
  (pg_temp.id('g4'), pg_temp.id('me'), null, false),
  (pg_temp.id('g5'), pg_temp.id('me'), null, false),
  (pg_temp.id('g1'), pg_temp.id('other'), null, false);

create function pg_temp.make_plan(k text, exp text, plan_state text default 'sent') returns void language sql as $$
  insert into plans (id, organizer_id, experience_id, experience_name, experience_category, state, current_revision, client_key)
    values (pg_temp.id(k), pg_temp.id('organizer'), case when exp is null then null else pg_temp.id(exp) end, 'Plan ' || k, 'art',
            plan_state, 1, pg_temp.id(k || 'k'));
  insert into plan_revisions (plan_id, revision, start_at, end_at, meeting_point, price_snapshot, booking_required)
    values (pg_temp.id(k), 1, now() - interval '5 hours', now() - interval '3 hours', 'Door', '{"kind":"free"}', false);
$$;
select pg_temp.make_plan('a', 'e1'), pg_temp.make_plan('b', 'e1'), pg_temp.make_plan('c', 'e2'),
  pg_temp.make_plan('d', 'e2', 'cancelled'), pg_temp.make_plan('e', 'e1'), pg_temp.make_plan('f', 'e1'),
  pg_temp.make_plan('g', null), pg_temp.make_plan('h', 'e2');
insert into attendance (plan_id, user_id, attended) values
  (pg_temp.id('a'), pg_temp.id('me'), 'yes'), (pg_temp.id('b'), pg_temp.id('me'), 'yes'),
  (pg_temp.id('c'), pg_temp.id('me'), 'yes'), (pg_temp.id('d'), pg_temp.id('me'), 'yes'),
  (pg_temp.id('e'), pg_temp.id('me'), 'no'), (pg_temp.id('g'), pg_temp.id('me'), 'yes'),
  (pg_temp.id('a'), pg_temp.id('other'), 'yes'), (pg_temp.id('h'), pg_temp.id('other'), 'yes');
insert into rsvps (plan_id, user_id, status, revision)
  select pg_temp.id('a'), pg_temp.id('me'), 'going', 1;

set local role authenticated;

-- Self only, and each person sees their own numbers.
select pg_temp.as_user('me');
select is(pg_temp.summary(), '{"plans_done": 4, "places_visited": 2, "groups": 2, "level": 1}'::jsonb,
  'me: four attended outings at two places, two active groups, level 1');
select pg_temp.as_user('other');
select is(pg_temp.summary(), '{"plans_done": 2, "places_visited": 2, "groups": 1, "level": 1}'::jsonb,
  'other sees only their own attendance and memberships');
select is((select count(*) from profile_summary()), 1::bigint, 'one row, for the caller');

-- Cancelled plans, a "no" answer and no answer at all are not attendance (d, e, f above).
select pg_temp.as_user('me');
select is((pg_temp.summary() ->> 'plans_done')::int, 4, 'cancelled, no and unknown are left out');

-- A plan cancelled after the person said yes stops counting.
reset role;
update plans set state = 'cancelled' where id = pg_temp.id('c');
set local role authenticated;
select pg_temp.as_user('me');
select is(pg_temp.summary(), '{"plans_done": 3, "places_visited": 1, "groups": 2, "level": 1}'::jsonb,
  'cancelling a plan afterwards removes it from plans and places');

-- Answering twice counts the outing once.
reset role;
update plans set state = 'sent' where id = pg_temp.id('c');
set local role authenticated;
select pg_temp.as_user('me');
select lives_ok($$select report_attendance(pg_temp.id('a'), 'yes')$$, 'a second yes on the same outing is accepted');
select is((pg_temp.summary() ->> 'plans_done')::int, 4, 'an outing attended twice counts once');
select lives_ok($$select report_attendance(pg_temp.id('a'), 'no')$$, 'changing the answer to no');
select is((pg_temp.summary() ->> 'plans_done')::int, 3, 'a plan changed to no stops counting');

-- Level boundaries: 0, 4 -> 1; 5, 14 -> 2; 15, 29 -> 3; 30, 49 -> 4; 50 -> 5.
reset role;
create function pg_temp.seed(who text, n integer) returns void language plpgsql as $$
begin
  insert into auth.users (id) values (pg_temp.id(who));
  update profiles set display_name = who where id = pg_temp.id(who);
  for i in 1..n loop
    perform pg_temp.make_plan(who || i, 'e1');
    insert into attendance (plan_id, user_id, attended) values (pg_temp.id(who || i), pg_temp.id(who), 'yes');
  end loop;
end $$;
select pg_temp.seed('n0', 0), pg_temp.seed('n4', 4), pg_temp.seed('n5', 5), pg_temp.seed('n14', 14), pg_temp.seed('n15', 15),
  pg_temp.seed('n29', 29), pg_temp.seed('n30', 30), pg_temp.seed('n49', 49), pg_temp.seed('n50', 50);
set local role authenticated;
select pg_temp.as_user('n0');  select is((pg_temp.summary() ->> 'level')::int, 1, '0 plans is level 1 (Newcomer)');
select pg_temp.as_user('n4');  select is((pg_temp.summary() ->> 'level')::int, 1, '4 plans is level 1');
select pg_temp.as_user('n5');  select is((pg_temp.summary() ->> 'level')::int, 2, '5 plans is level 2 (Regular)');
select pg_temp.as_user('n14'); select is((pg_temp.summary() ->> 'level')::int, 2, '14 plans is level 2');
select pg_temp.as_user('n15'); select is((pg_temp.summary() ->> 'level')::int, 3, '15 plans is level 3 (Explorer)');
select pg_temp.as_user('n29'); select is((pg_temp.summary() ->> 'level')::int, 3, '29 plans is level 3');
select pg_temp.as_user('n30'); select is((pg_temp.summary() ->> 'level')::int, 4, '30 plans is level 4 (Trailblazer)');
select pg_temp.as_user('n49'); select is((pg_temp.summary() ->> 'level')::int, 4, '49 plans is level 4');
select pg_temp.as_user('n50'); select is((pg_temp.summary() ->> 'level')::int, 5, '50 plans is level 5 (Legend)');
select pg_temp.as_user('n50'); select is((pg_temp.summary() ->> 'places_visited')::int, 1, '50 outings at one place is one place');

-- Who may call it.
select pg_temp.as_user('nameless');
select throws_ok($$select * from profile_summary()$$, 'P0001', 'profile_required', 'a person without a profile name is refused');
select pg_temp.as_user('me', true);
select throws_ok($$select * from profile_summary()$$, '28000', 'not_authenticated', 'an anonymous session is refused');
reset role;
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
set local role anon;
select throws_ok($$select * from profile_summary()$$, '42501', null, 'anon has no execute grant');
reset role;

select * from finish();
rollback;
