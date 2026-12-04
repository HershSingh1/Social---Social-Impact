begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();
create function pg_temp.id(text) returns uuid language sql immutable as 'select md5($1)::uuid';
create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.id(u)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(u), 'is_anonymous', false)::text, true) $$;
create function pg_temp.local_in(i interval) returns text language sql as $$
  select to_char((now() + i) at time zone 'America/Chicago', 'YYYY-MM-DD"T"HH24:MI') $$;
-- send_idea_plan as user u with key k. o overrides: group, title, start, end, point, note, rec (names).
create function pg_temp.send(u text, k text, o jsonb default '{}') returns uuid language plpgsql as $$
begin
  perform pg_temp.as_user(u);
  set local role authenticated;
  return public.send_idea_plan(pg_temp.id(k), coalesce(pg_temp.id(o->>'group'), pg_temp.id('g')),
    coalesce(o->>'title', 'Picnic at Zilker'), coalesce(o->>'start', pg_temp.local_in('3 days')),
    coalesce(o->>'end', pg_temp.local_in('3 days 2 hours')), coalesce(o->>'point', 'Big tree'), o->>'note',
    array(select pg_temp.id(x) from jsonb_array_elements_text(o->'rec') x));
end $$;

-- Fixture: maya organizes; a and b are members; outsider is not in the group.
insert into auth.users (id) select pg_temp.id(n) from unnest(array['maya','a','b','outsider']) n;
update profiles set display_name = id::text;
insert into groups (id, name, owner_id, client_key) values (pg_temp.id('g'), 'G', pg_temp.id('maya'), pg_temp.id('gk'));
insert into group_members (group_id, user_id, role) select pg_temp.id('g'), pg_temp.id(n), case n when 'maya' then 'owner' else 'member' end
  from unnest(array['maya','a','b']) n;

select lives_ok($$select pg_temp.send('maya', 'k1', '{"rec":["a","b"],"note":" Bring a blanket "}')$$, 'An own idea at a set time is sent');
reset role;
select is((select experience_id from plans where client_key = pg_temp.id('k1')), null, 'No catalog listing behind it');
select is((select experience_name || '/' || experience_category || '/' || state from plans where client_key = pg_temp.id('k1')),
  'Picnic at Zilker/Own idea/sent', 'The title names the plan');
select is((select meeting_point || '/' || note || '/' || booking_required::text from plan_revisions r join plans p on p.id = r.plan_id
  where p.client_key = pg_temp.id('k1')), 'Big tree/Bring a blanket/false', 'Revision 1 holds place and note');
select is((select string_agg(status, ',' order by status) from rsvps r join plans p on p.id = r.plan_id where p.client_key = pg_temp.id('k1')),
  'awaiting,awaiting,going', 'Organizer Going, invitees Awaiting');

select is(pg_temp.send('maya', 'k1', '{"rec":["a","b"],"note":" Bring a blanket "}'), (select id from plans where client_key = pg_temp.id('k1')),
  'A retry returns the same plan');
reset role;
select throws_ok($$select pg_temp.send('maya', 'k1', '{"title":"Something else"}')$$, 'P0001', 'client_key_conflict', 'Same key, different idea is refused');
reset role;
select throws_ok($$select pg_temp.send('maya', 'k2', '{"title":"   "}')$$, 'P0001', 'invalid_title', 'A blank title is refused');
reset role;
select throws_ok($$select pg_temp.send('maya', 'k3', '{"point":""}')$$, 'P0001', 'invalid_meeting_point', 'A meeting point is required');
reset role;
select throws_ok(format($$select pg_temp.send('maya', 'k4', %L)$$, jsonb_build_object('start', pg_temp.local_in('-1 hour'))),
  'P0001', 'invalid_times', 'A start in the past is refused');
reset role;
select throws_ok($$select pg_temp.send('maya', 'k5', '{"rec":["outsider"]}')$$, 'P0001', 'recipient_not_a_member', 'Only members can be invited');
reset role;
select throws_ok($$select pg_temp.send('outsider', 'k6')$$, '42501', 'not_a_member', 'Only members can send');
reset role;
set local role anon;
select throws_ok($$select public.send_idea_plan(gen_random_uuid(), pg_temp.id('g'), 'Idea', '2037-07-01T18:00', '2037-07-01T20:00', 'Door')$$,
  '42501', null, 'Signed-out cannot call send_idea_plan');
reset role;
select * from finish();
rollback;
