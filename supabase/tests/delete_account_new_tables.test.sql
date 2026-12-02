-- TEC-179 (U1): delete_account() against the tables added after it was written (rounds, public reviews and their
-- moderation log). Two checks: a person who organizes and joins rounds and wrote a review deletes cleanly and takes
-- only their own rows; and every foreign key into profiles that has no ON DELETE rule is one delete_account() clears by hand.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();
create function pg_temp.id(text) returns uuid language sql immutable as 'select md5($1)::uuid';
create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.id(u)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(u), 'is_anonymous', false)::text, true) $$;

-- maya organizes round r_maya in g1 (zed is a member) and is a member of zed's round r_zed in g2.
insert into auth.users (id) select pg_temp.id(n) from unnest(array['maya', 'zed']) n;
update profiles set display_name = 'Name of ' || id::text;
insert into experiences (id, name, category, price_kind, timing_kind, source)
  values (pg_temp.id('e1'), 'Clay', 'art', 'free', 'flexible', 'PLACEHOLDER: delete account test');
insert into groups (id, name, owner_id, client_key) values
  (pg_temp.id('g1'), 'G1', pg_temp.id('maya'), pg_temp.id('k1')), (pg_temp.id('g2'), 'G2', pg_temp.id('zed'), pg_temp.id('k2'));
insert into group_members (group_id, user_id, role) values
  (pg_temp.id('g1'), pg_temp.id('maya'), 'owner'), (pg_temp.id('g1'), pg_temp.id('zed'), 'member'),
  (pg_temp.id('g2'), pg_temp.id('zed'), 'owner'), (pg_temp.id('g2'), pg_temp.id('maya'), 'member');
insert into planning_rounds (id, group_id, organizer_id, mode, title, start_date, end_date, time_zone, collect_by, vote_by,
  client_key, request_hash)
  select pg_temp.id(r), pg_temp.id(g), pg_temp.id(o), 'quiz', 'Round ' || r, current_date + 1, current_date + 2, 'America/Chicago',
    now() + interval '1 day', now() + interval '2 days', pg_temp.id(r || 'k'), 'h'
  from (values ('r_maya', 'g1', 'maya'), ('r_zed', 'g2', 'zed')) v(r, g, o);
insert into round_activities (round_id, experience_id, position)
  select pg_temp.id(r), pg_temp.id('e1'), 1 from unnest(array['r_maya', 'r_zed']) r;
insert into round_members (round_id, user_id)
  values (pg_temp.id('r_maya'), pg_temp.id('maya')), (pg_temp.id('r_maya'), pg_temp.id('zed')),
         (pg_temp.id('r_zed'), pg_temp.id('zed')), (pg_temp.id('r_zed'), pg_temp.id('maya'));
insert into round_quiz_answers (round_id, user_id, experience_id, value)
  select m.round_id, m.user_id, pg_temp.id('e1'), 'yes' from round_members m;
insert into round_slots (id, round_id, start_at, end_at)
  select pg_temp.id('s_' || r), pg_temp.id(r), now() + interval '1 day', now() + interval '1 day 1 hour'
  from unnest(array['r_maya', 'r_zed']) r;
insert into round_availability (round_id, slot_id, user_id, status)
  select m.round_id, pg_temp.id('s_' || case when m.round_id = pg_temp.id('r_maya') then 'r_maya' else 'r_zed' end), m.user_id, 'free'
  from round_members m;

-- A review maya wrote on a finished outing, and a log row naming her as the reviewer who hid zed's review.
insert into plans (id, group_id, organizer_id, experience_id, experience_name, experience_category, state, current_revision, client_key)
  values (pg_temp.id('p'), pg_temp.id('g2'), pg_temp.id('zed'), pg_temp.id('e1'), 'Clay', 'art', 'sent', 1, pg_temp.id('pk'));
insert into plan_revisions (plan_id, revision, start_at, end_at, meeting_point, price_snapshot, booking_required)
  values (pg_temp.id('p'), 1, now() - interval '5 hours', now() - interval '3 hours', 'Door', '{"kind":"free"}', false);
insert into public_reviews (author_id, plan_id, experience_id, client_key, stars, consent, expires_at, published_at)
  select pg_temp.id(a), pg_temp.id('p'), pg_temp.id('e1'), pg_temp.id(a || 'rk'), 5, true, now() + interval '672 hours', now()
  from unnest(array['maya', 'zed']) a;
insert into private.review_moderation_log (review_id, actor_id, action)
  select id, pg_temp.id('maya'), 'hide' from public_reviews where author_id = pg_temp.id('zed');

set local role authenticated;
select pg_temp.as_user('maya');
select lives_ok($$select delete_account()$$, 'a person with rounds, a review and a moderation log row can delete the account');
reset role;

select is((select count(*) from profiles where id = pg_temp.id('maya')), 0::bigint, 'her profile is gone');
select is((select count(*) from planning_rounds where id = pg_temp.id('r_maya')), 0::bigint, 'the round she organized is gone');
select is((select count(*) from round_members where user_id = pg_temp.id('maya')), 0::bigint, 'her round membership is gone');
select is((select count(*) from round_quiz_answers where user_id = pg_temp.id('maya')), 0::bigint, 'her quiz answers are gone');
select is((select count(*) from round_availability where user_id = pg_temp.id('maya')), 0::bigint, 'her availability is gone');
select is((select count(*) from public_reviews where author_id = pg_temp.id('maya')), 0::bigint, 'her public review is gone');
select is((select count(*) from private.review_moderation_log where actor_id is null), 1::bigint, 'the log row stays with the actor cleared');
select is((select count(*) from planning_rounds where id = pg_temp.id('r_zed')), 1::bigint, 'zed''s round stays');
select is((select count(*) from round_members where round_id = pg_temp.id('r_zed')), 1::bigint, 'zed is still its only member');
select is((select count(*) from round_quiz_answers where user_id = pg_temp.id('zed')), 1::bigint, 'zed''s answers in the round he organizes stay');
select is((select count(*) from public_reviews where author_id = pg_temp.id('zed')), 1::bigint, 'zed''s review stays');

-- Every foreign key into profiles or auth.users with no ON DELETE rule has to be one delete_account() clears by hand
-- (the list below). A table added later that points at profiles without a rule fails here, before it fails for a user.
select is(
  (select coalesce(array_agg(c.conrelid::regclass::text || '.' || a.attname order by c.conrelid::regclass::text, a.attname), '{}')
     from pg_constraint c
     join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.contype = 'f' and c.confdeltype = 'a' and c.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)),
  array[
    'group_members.user_id', 'groups.owner_id', 'join_attempts.user_id', 'pick_voter_status.user_id', 'picks.organizer_id',
    'plans.organizer_id', 'private.send_plan_requests.user_id', 'profiles.id', 'rsvps.user_id', 'votes.user_id'
  ]::text[],
  'foreign keys into profiles with no ON DELETE rule are all ones delete_account() clears');

select * from finish();
rollback;
