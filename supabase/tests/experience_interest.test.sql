-- TEC-176 (D3 backend): "interested" on an experience and the roster that never exposes strangers.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();
create function pg_temp.id(text) returns uuid language sql immutable as 'select md5($1)::uuid';
create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.id(u)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(u), 'is_anonymous', false)::text, true) $$;
create function pg_temp.roster(e text) returns jsonb language sql as $$ select public.experience_interest_roster(pg_temp.id(e)) $$;
create function pg_temp.interest(u text, e text, on_ boolean) returns void language sql as $$
  select pg_temp.as_user(u), public.set_interest(pg_temp.id(e), on_) $$;

-- ga: maya (owner), ann, bob, rae (removed later). gb: ann, cy. gc (archived): ann, dee. Strangers s1..s5 and an
-- outsider are in no group with ann.
insert into auth.users (id) select pg_temp.id(n) from unnest(array['maya','ann','bob','rae','cy','dee','s1','s2','s3','s4','s5','outsider']) n;
update profiles p set display_name = v.name from (values ('maya','Maya Kim'),('ann','Ann Lee'),('bob','Bob Ray'),('rae','Rae Fox'),
  ('cy','Cy Dunn'),('dee','Dee Moss'),('s1','Sue Aaron'),('s2','Tom Baker'),('s3','Uma Cole'),('s4','Vic Dean'),('s5','Wes Eden'),
  ('outsider','Out Sider')) v(n, name) where p.id = pg_temp.id(v.n);
insert into groups (id, name, owner_id, client_key) values
  (pg_temp.id('ga'), 'GA', pg_temp.id('maya'), pg_temp.id('ga')),
  (pg_temp.id('gb'), 'GB', pg_temp.id('cy'), pg_temp.id('gb')),
  (pg_temp.id('gc'), 'GC', pg_temp.id('dee'), pg_temp.id('gc'));
insert into group_members (group_id, user_id, role)
  select pg_temp.id('ga'), pg_temp.id(n), case when n = 'maya' then 'owner' else 'member' end from unnest(array['maya','ann','bob','rae']) n;
insert into group_members (group_id, user_id, role) values
  (pg_temp.id('gb'), pg_temp.id('cy'), 'owner'), (pg_temp.id('gb'), pg_temp.id('ann'), 'member'),
  (pg_temp.id('gc'), pg_temp.id('dee'), 'owner'), (pg_temp.id('gc'), pg_temp.id('ann'), 'member');
update groups set archived_at = now() where id = pg_temp.id('gc');
insert into experiences (id, name, category, price_kind, timing_kind, source, status) values
  (pg_temp.id('e1'), 'Kayaking', 'outdoors', 'free', 'flexible', 'PLACEHOLDER: test', 'published'),
  (pg_temp.id('e2'), 'Draft thing', 'outdoors', 'free', 'flexible', 'PLACEHOLDER: test', 'pending');

-- Structure and grants.
select has_table('public', 'experience_interest', 'experience_interest exists');
select col_is_pk('public', 'experience_interest', array['user_id', 'experience_id'], 'One row per person per experience');
select ok(not has_table_privilege('authenticated', 'public.experience_interest', 'INSERT')
  and not has_table_privilege('authenticated', 'public.experience_interest', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.experience_interest', 'DELETE'), 'Clients cannot write interest rows');
select ok(not has_table_privilege('anon', 'public.experience_interest', 'SELECT')
  and not has_function_privilege('anon', 'public.set_interest(uuid,boolean)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.experience_interest_roster(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.experience_interest_counts(uuid[])', 'EXECUTE'), 'Signed-out callers get nothing');

-- Default: nobody is interested; the roster is empty.
set local role authenticated;
select pg_temp.as_user('ann');
select is(pg_temp.roster('e1'), '{"total":0,"mine":false,"friends":[],"others_count":0,"others_initials":[]}'::jsonb, 'Nobody is interested at first');

-- set_interest: idempotent, refuses bad input and non-published experiences.
select lives_ok($$select pg_temp.interest('ann', 'e1', true)$$, 'Ann is interested');
select lives_ok($$select pg_temp.interest('ann', 'e1', true)$$, 'Repeating it is accepted');
select is((select count(*) from experience_interest), 1::bigint, 'Still one row for Ann');
select is(pg_temp.roster('e1') ->> 'mine', 'true', 'The roster says Ann is interested');
select is(pg_temp.roster('e1') -> 'total', '1'::jsonb, 'Ann counts once');
select is(pg_temp.roster('e1') -> 'friends', '[]'::jsonb, 'Ann is not listed to herself as a friend');
select throws_ok($$select public.set_interest(pg_temp.id('e2'), true)$$, 'P0001', 'experience_not_found', 'A non-published experience cannot be marked');
select throws_ok($$select public.set_interest(gen_random_uuid(), true)$$, 'P0001', 'experience_not_found', 'An unknown experience cannot be marked');
select throws_ok($$select public.set_interest(pg_temp.id('e1'), null)$$, 'P0001', 'invalid_interested', 'A null choice is refused');
select throws_ok($$select public.experience_interest_roster(pg_temp.id('e2'))$$, 'P0001', 'experience_not_found', 'No roster for a non-published experience');
select throws_ok(format($$insert into experience_interest (user_id, experience_id) values (%L, %L)$$, pg_temp.id('ann'), pg_temp.id('e1')),
  '42501', null, 'A direct insert is refused');
select lives_ok($$select pg_temp.interest('ann', 'e1', false)$$, 'Ann removes her interest');
select lives_ok($$select pg_temp.interest('ann', 'e1', false)$$, 'Removing twice is accepted');
select is(pg_temp.roster('e1') -> 'total', '0'::jsonb, 'The roster follows the toggle');
select lives_ok($$select pg_temp.interest('ann', 'e1', true)$$, 'Ann is interested again');

-- Others: maya, bob (friends via GA), rae (friend until removed), cy (friend via GB), dee (GC is archived), s1, s2.
select lives_ok($$select pg_temp.interest(u, 'e1', true) from unnest(array['maya','bob','rae','cy','dee','s1','s2']) u$$, 'Seven more people are interested');
select pg_temp.as_user('ann');
select is(public.experience_interest_roster(pg_temp.id('e1')) -> 'total', '8'::jsonb, 'Eight in total');
select is((select array_agg(f ->> 'name' order by f ->> 'name') from jsonb_array_elements(pg_temp.roster('e1') -> 'friends') f),
  array['Bob Ray', 'Cy Dunn', 'Maya Kim', 'Rae Fox'], 'Ann sees the names of people who share an active group with her');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.roster('e1') #> '{friends,0}') k), array['initials', 'name', 'user_id'],
  'A friend entry is a name, initials and an id');
select is(pg_temp.roster('e1') -> 'others_count', '3'::jsonb, 'Everyone else is an aggregate: dee (archived group), s1, s2');
select is(pg_temp.roster('e1') -> 'others_initials', '[]'::jsonb, 'Under 5 others, not even initials are shown');
select is(pg_temp.roster('e1')::text ~ '(Dee|Moss|Sue|Aaron|Tom|Baker)', false, 'No stranger name appears for Ann');

-- A removed member stops being a friend.
reset role;
update group_members set removed_at = now() where group_id = pg_temp.id('ga') and user_id = pg_temp.id('rae');
set local role authenticated;
select pg_temp.as_user('ann');
select is((select array_agg(f ->> 'name' order by f ->> 'name') from jsonb_array_elements(pg_temp.roster('e1') -> 'friends') f),
  array['Bob Ray', 'Cy Dunn', 'Maya Kim'], 'A removed member is no longer named');
select is(pg_temp.roster('e1') -> 'others_count', '4'::jsonb, 'The removed member joins the aggregate');
select is(pg_temp.roster('e1')::text like '%Fox%', false, 'Her name is gone from the projection');

-- Five or more others: first initials, never names or ids.
select lives_ok($$select pg_temp.interest(u, 'e1', true) from unnest(array['s3']) u$$, 'One more stranger is interested');
select pg_temp.as_user('ann');
select is(pg_temp.roster('e1') -> 'others_count', '5'::jsonb, 'Five others');
select is(jsonb_array_length(pg_temp.roster('e1') -> 'others_initials'), 5, 'Five initials are shown');
select is((select bool_and(length(i #>> '{}') = 1) from jsonb_array_elements(pg_temp.roster('e1') -> 'others_initials') i), true, 'Each is a single letter');
select is(pg_temp.roster('e1')::text ~ '(Dee|Moss|Sue|Aaron|Tom|Baker|Uma|Cole)', false, 'Still no stranger name');
select is(pg_temp.roster('e1')::text like '%' || pg_temp.id('s1')::text || '%', false, 'No stranger id either');

-- An outsider (no group at all) sees counts and initials only: names go to no one who is not a friend.
select pg_temp.as_user('outsider');
select is(pg_temp.roster('e1') -> 'friends', '[]'::jsonb, 'An outsider gets no names');
select is(pg_temp.roster('e1') -> 'others_count', '9'::jsonb, 'An outsider gets the aggregate');
select is(pg_temp.roster('e1') ->> 'mine', 'false', 'An outsider is not interested');
select is(pg_temp.roster('e1')::text ~ '(Maya|Kim|Ann|Lee|Bob|Ray|Cy|Dunn|Rae|Fox)', false, 'An outsider sees no member names');
select is((select count(*) from experience_interest), 0::bigint, 'An outsider reads no interest rows');
select pg_temp.as_user('ann');
select is((select count(*) from experience_interest), 1::bigint, 'Ann reads only her own row');

-- Two ordinary accounts see different names: Ann sees Maya, Maya sees Ann but not Cy.
select pg_temp.as_user('maya');
select is((select array_agg(f ->> 'name' order by f ->> 'name') from jsonb_array_elements(pg_temp.roster('e1') -> 'friends') f),
  array['Ann Lee', 'Bob Ray'], 'Maya names only her own group-mates');

-- Counts.
select is((select total from public.experience_interest_counts(array[pg_temp.id('e1')])), 9, 'Counts give totals');
select is((select count(*) from public.experience_interest_counts(array[pg_temp.id('e1'), pg_temp.id('e2')])), 1::bigint, 'Counts skip non-published experiences');
select is((select count(*) from public.experience_interest_counts(null)), 0::bigint, 'A null list is empty');
select throws_ok($$select * from public.experience_interest_counts((select array_agg(gen_random_uuid()) from generate_series(1, 201)))$$,
  'P0001', 'too_many_experiences', 'Counts are capped at 200 ids');

-- Account deletion removes the interest rows with the profile.
reset role;
delete from profiles where id = pg_temp.id('s3');
select is((select count(*) from experience_interest where user_id = pg_temp.id('s3')), 0::bigint, 'Deleting a profile deletes its interest');
select * from finish();
rollback;
