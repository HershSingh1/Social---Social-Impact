-- TEC-182 (U2/X2): bucket_ideas, set_bucket_idea, list_bucket_ideas and the dated collections read.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();
create function pg_temp.id(text) returns uuid language sql immutable as 'select md5($1)::uuid';
create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.id(u)::text, true),
         set_config('request.jwt.claims',
           jsonb_build_object('sub', pg_temp.id(u), 'is_anonymous', false)::text, true) $$;
create function pg_temp.today() returns date language sql as
  $$select (now() at time zone 'America/Chicago')::date$$;

insert into auth.users (id)
  select pg_temp.id(n) from unnest(array['alice','bob','carol','outsider','nameless']) n;
update profiles set display_name = 'Named user' where id <> pg_temp.id('nameless');
insert into groups (id, name, owner_id, client_key) values
  (pg_temp.id('g1'), 'Saturday crew', pg_temp.id('alice'), pg_temp.id('g1')),
  (pg_temp.id('g2'), 'Sunday crew', pg_temp.id('carol'), pg_temp.id('g2'));
insert into group_members (group_id, user_id, role) values
  (pg_temp.id('g1'), pg_temp.id('alice'), 'owner'),
  (pg_temp.id('g1'), pg_temp.id('bob'), 'member'),
  (pg_temp.id('g2'), pg_temp.id('carol'), 'owner');
insert into experiences (id, name, category, price_kind, timing_kind, source, status) values
  (pg_temp.id('kayak'), 'Kayak', 'Outdoors', 'exact', 'flexible', 'PLACEHOLDER: bucket ideas test', 'published'),
  (pg_temp.id('removed'), 'Old place', 'Outdoors', 'free', 'unknown', 'PLACEHOLDER: bucket ideas test', 'removed');
-- Collections: in season with an item, in season and empty, ended yesterday, not started yet.
insert into collections (id, name, curator_name, starts_on, ends_on, review_on) values
  (pg_temp.id('c-valid'), 'Winter lights', 'Ana', pg_temp.today() - 3, pg_temp.today() + 3, pg_temp.today() - 3),
  (pg_temp.id('c-empty'), 'Quiet season', 'Ana', pg_temp.today(), pg_temp.today() + 10, pg_temp.today()),
  (pg_temp.id('c-expired'), 'Fall in Austin', 'Ana', pg_temp.today() - 30, pg_temp.today() - 1, pg_temp.today() - 30),
  (pg_temp.id('c-future'), 'Spring', 'Ana', pg_temp.today() + 20, pg_temp.today() + 40, pg_temp.today() + 20);
insert into collection_items (collection_id, experience_id) values
  (pg_temp.id('c-valid'), pg_temp.id('kayak')), (pg_temp.id('c-expired'), pg_temp.id('kayak'));

select has_table('public', 'bucket_ideas', 'Bucket ideas table exists');
select ok((select relrowsecurity from pg_class where oid = 'public.bucket_ideas'::regclass), 'RLS is on for bucket_ideas');
select ok(has_table_privilege('authenticated', 'public.bucket_ideas', 'SELECT')
  and not has_table_privilege('authenticated', 'public.bucket_ideas', 'INSERT')
  and not has_table_privilege('authenticated', 'public.bucket_ideas', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.bucket_ideas', 'DELETE')
  and not has_table_privilege('anon', 'public.bucket_ideas', 'SELECT'),
  'Clients read bucket ideas under RLS and never write them; anon reads nothing');
select ok(not has_function_privilege('anon', 'public.set_bucket_idea(uuid,uuid,text,uuid,integer,integer,integer,date,uuid,integer,boolean)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.list_bucket_ideas(text,uuid,jsonb,integer)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.list_bucket_ideas(text,uuid,jsonb,integer)', 'EXECUTE'),
  'Only signed-in clients can call the idea functions');
select ok(not has_table_privilege('authenticated', 'private.bucket_idea_requests', 'SELECT'), 'Retry memory is not readable by clients');
select ok((select bool_and(p.prosecdef and 'search_path=public, pg_temp' = any (p.proconfig))
    from pg_proc p where p.proname in ('set_bucket_idea', 'list_bucket_ideas') and p.pronamespace = 'public'::regnamespace),
  'Both idea functions are security definer with a pinned search_path');

set local role authenticated;
select pg_temp.as_user('alice');

-- Create: Mine (free text with a cost), group (catalog), group (free text with an end date).
select is((public.set_bucket_idea(pg_temp.id('k1'), null, 'Learn to surf', null, 2500) ->> 'scope'), 'mine',
  'Alice adds a free-text idea to Mine');
select is((public.set_bucket_idea(pg_temp.id('k2'), pg_temp.id('g1'), null, pg_temp.id('kayak')) ->> 'title'), 'Kayak',
  'A catalog idea takes the listing name as its title');
select is((public.set_bucket_idea(pg_temp.id('k3'), pg_temp.id('g1'), 'Pumpkin patch', null, null, null, null,
    pg_temp.today() + 5) ->> 'ends_on'), (pg_temp.today() + 5)::text, 'A group idea can carry an end date');
select throws_ok($$select public.set_bucket_idea(pg_temp.id('k4'), pg_temp.id('g1'), 'Both', null, 100, null, null, current_date)$$,
  'P0001', 'one_detail_only', 'More than one detail is refused');
select throws_ok($$select public.set_bucket_idea(pg_temp.id('k4'), pg_temp.id('g1'), 'Half progress', null, null, 2, null)$$,
  'P0001', 'invalid_progress', 'Progress needs both counts');
select throws_ok($$select public.set_bucket_idea(pg_temp.id('k4'), pg_temp.id('g1'), 'Too far', null, null, 5, 3)$$,
  'P0001', 'invalid_progress', 'Progress cannot pass its total');
select throws_ok($$select public.set_bucket_idea(pg_temp.id('k4'), pg_temp.id('g1'), '   ')$$,
  'P0001', 'title_required', 'A blank title with no listing is refused');
select throws_ok($$select public.set_bucket_idea(pg_temp.id('k4'), pg_temp.id('g1'), null, pg_temp.id('removed'))$$,
  'P0001', 'experience_not_found', 'A removed listing cannot be added');
select throws_ok($$select public.set_bucket_idea(null, null, 'No key')$$, 'P0001', 'invalid_client_key', 'A missing client_key is refused');
select throws_ok(
  $$insert into bucket_ideas (owner_id, created_by, title) values (pg_temp.id('alice'), pg_temp.id('alice'), 'Direct')$$,
  '42501', null, 'Direct client insert is rejected');

-- Idempotent retry and conflicting reuse.
select is((public.set_bucket_idea(pg_temp.id('k1'), null, 'Learn to surf', null, 2500) ->> 'id'),
  (select id::text from bucket_ideas where title = 'Learn to surf'), 'The same request again returns the same idea');
select is((select count(*) from bucket_ideas where created_by = pg_temp.id('alice')), 3::bigint, 'A retry creates no second row');
select throws_ok($$select public.set_bucket_idea(pg_temp.id('k1'), null, 'Learn to surf', null, 9900)$$,
  'P0001', 'client_key_conflict', 'The same key with a different payload is refused');
select throws_ok($$select public.set_bucket_idea(pg_temp.id('k1'), pg_temp.id('g1'), 'Learn to surf', null, 2500)$$,
  'P0001', 'client_key_conflict', 'The same key aimed at a different scope is refused');

-- Reads: new entry first among To do, scopes stay apart.
select is((public.list_bucket_ideas('group', pg_temp.id('g1')) -> 'items' -> 0 ->> 'title'), 'Pumpkin patch',
  'The newest group idea is first');
select is(jsonb_array_length(public.list_bucket_ideas('group', pg_temp.id('g1')) -> 'items'), 2, 'The group list holds the two group ideas');
select is(jsonb_array_length(public.list_bucket_ideas('mine') -> 'items'), 1, 'Mine holds only the personal idea');
select is((public.list_bucket_ideas('mine') -> 'items' -> 0 ->> 'cost_cents')::int, 2500, 'The cost detail comes back');
select is((public.list_bucket_ideas('group', pg_temp.id('g1')) -> 'items' -> 0 ->> 'expired')::boolean, false, 'A future end date is not expired');
select throws_ok($$select public.list_bucket_ideas('everyone')$$, '22023', 'invalid_scope', 'An unknown scope is refused');
select throws_ok($$select public.list_bucket_ideas('mine', pg_temp.id('g1'))$$, '22023', 'invalid_scope', 'Mine takes no group id');
select throws_ok($$select public.list_bucket_ideas('group')$$, '42501', 'not_a_member', 'A group list needs a group');
select throws_ok($$select public.list_bucket_ideas('mine', null, null, 0)$$, '22023', 'invalid_limit', 'Limit 0 is refused');
select throws_ok($$select public.list_bucket_ideas('mine', null, null, 51)$$, '22023', 'invalid_limit', 'Limit over 50 is refused');
select throws_ok($$select public.list_bucket_ideas('mine', null, '{"id":"x"}')$$, '22023', 'invalid_cursor', 'A bad cursor is refused');

-- Done once.
select is((public.set_bucket_idea(pg_temp.id('k5'), null, null, null, null, null, null, null,
    (select id from bucket_ideas where title = 'Kayak'), 1, true) ->> 'version')::int, 2, 'Marking done bumps the version');
select isnt((select done_at from bucket_ideas where title = 'Kayak'), null, 'Done is recorded');
select is((select (public.set_bucket_idea(pg_temp.id('k6'), null, null, null, null, null, null, null,
    (select id from bucket_ideas where title = 'Kayak'), null, true) ->> 'version')::int), 2,
  'Marking done again changes nothing, not even the version');
select is((select (public.set_bucket_idea(pg_temp.id('k6b'), null, null, null, null, null, null, null,
    (select id from bucket_ideas where title = 'Kayak'), 1, true) ->> 'version')::int), 2,
  'Marking done from a list that has not seen it yet succeeds without changing anything');
select is((public.list_bucket_ideas('group', pg_temp.id('g1')) -> 'items' -> 1 ->> 'title'), 'Kayak', 'A done idea sorts after To do');
select throws_ok($$select public.set_bucket_idea(pg_temp.id('k7'), null, null, null, null, null, null, null,
    (select id from bucket_ideas where title = 'Pumpkin patch'), 7, true)$$, 'P0001', 'version_conflict', 'A stale version is refused');
select throws_ok($$select public.set_bucket_idea(pg_temp.id('k8'), null, 'Renamed', null, null, null, null, null,
    (select id from bucket_ideas where title = 'Kayak'))$$, 'P0001', 'idea_done', 'A done idea cannot be edited');

-- Changing detail replaces it (one detail at a time).
select is((public.set_bucket_idea(pg_temp.id('k9'), null, null, null, null, 1, 4, null,
    (select id from bucket_ideas where title = 'Pumpkin patch'), 1) ->> 'ends_on'), null, 'A new detail replaces the end date');
select is((select progress_total from bucket_ideas where title = 'Pumpkin patch'), 4, 'Progress is stored');

-- Bob (member): sees the group list, never Alice's Mine.
select pg_temp.as_user('bob');
select is(jsonb_array_length(public.list_bucket_ideas('group', pg_temp.id('g1')) -> 'items'), 2, 'Bob sees the group list');
select is(jsonb_array_length(public.list_bucket_ideas('mine') -> 'items'), 0, 'Bob''s Mine is empty, not Alice''s');
select is((select count(*) from bucket_ideas where owner_id is not null), 0::bigint, 'Bob cannot read Alice''s personal ideas through RLS');
select is((select count(*) from bucket_ideas), 2::bigint, 'Bob reads the group ideas through RLS');
select lives_ok($$select public.set_bucket_idea(pg_temp.id('b1'), pg_temp.id('g1'), 'Bob''s idea')$$, 'A member adds to the group list');
select throws_ok($$select public.set_bucket_idea(pg_temp.id('b2'), pg_temp.id('g2'), 'Wrong group')$$,
  '42501', 'not_a_member', 'Bob cannot add to a group he is not in');
select throws_ok($$select public.set_bucket_idea(pg_temp.id('b3'), null, null, null, null, null, null, null,
    (select id from bucket_ideas where title = 'Learn to surf' and false union all select '00000000-0000-0000-0000-000000000000'::uuid limit 1), null, true)$$,
  'P0001', 'idea_not_found', 'An unknown idea id is not found');
select throws_ok($$select public.set_bucket_idea(pg_temp.id('k1'), null, 'Learn to surf', null, 2500)$$,
  'P0001', 'client_key_conflict', 'Another person cannot replay Alice''s key');

-- Cross-group and cross-scope ids.
select pg_temp.as_user('carol');
select throws_ok($$select public.list_bucket_ideas('group', pg_temp.id('g1'))$$, '42501', 'not_a_member', 'Carol cannot list g1 ideas');
reset role;
select set_config('test.g1_idea', (select id::text from bucket_ideas where group_id = pg_temp.id('g1') and title = 'Bob''s idea'), true);
select set_config('test.alice_idea', (select id::text from bucket_ideas where title = 'Learn to surf'), true);
set local role authenticated;
select pg_temp.as_user('carol');
select throws_ok(format($f$select public.set_bucket_idea(%L, pg_temp.id('g2'), null, null, null, null, null, null, %L, null, true)$f$,
    pg_temp.id('c2'), current_setting('test.g1_idea')), 'P0001', 'idea_not_found',
  'Carol cannot change a g1 idea by id, even naming her own group');
select throws_ok(format($f$select public.set_bucket_idea(%L, null, null, null, null, null, null, null, %L, null, true)$f$,
    pg_temp.id('c3'), current_setting('test.alice_idea')), 'P0001', 'idea_not_found', 'Carol cannot change Alice''s personal idea by id');
select is((select count(*) from bucket_ideas), 0::bigint, 'Carol reads none of them');

-- Outsider and a profile with no name.
select pg_temp.as_user('outsider');
select throws_ok($$select public.list_bucket_ideas('group', pg_temp.id('g1'))$$, '42501', 'not_a_member', 'An outsider cannot list the group');
select throws_ok($$select public.set_bucket_idea(pg_temp.id('o1'), pg_temp.id('g1'), 'Sneaky')$$, '42501', 'not_a_member', 'An outsider cannot add');
select is((select count(*) from bucket_ideas), 0::bigint, 'An outsider reads nothing');
select pg_temp.as_user('nameless');
select throws_ok($$select public.list_bucket_ideas('mine')$$, 'P0001', 'profile_required', 'A profile with no name is refused');

-- Removed member loses access at once, and a replay no longer returns the idea.
reset role;
update group_members set removed_at = now() where group_id = pg_temp.id('g1') and user_id = pg_temp.id('bob');
set local role authenticated;
select pg_temp.as_user('bob');
select throws_ok($$select public.list_bucket_ideas('group', pg_temp.id('g1'))$$, '42501', 'not_a_member', 'A removed member cannot list the group ideas');
select throws_ok($$select public.set_bucket_idea(pg_temp.id('b4'), pg_temp.id('g1'), 'After removal')$$, '42501', 'not_a_member', 'A removed member cannot add');
select throws_ok($$select public.set_bucket_idea(pg_temp.id('b1'), pg_temp.id('g1'), 'Bob''s idea')$$, '42501', 'not_a_member',
  'A removed member replaying an old request gets nothing back');
select is((select count(*) from bucket_ideas where group_id is not null), 0::bigint, 'A removed member reads no group ideas through RLS');
select is(jsonb_array_length(public.list_bucket_ideas('mine') -> 'items'), 0, 'Mine still works for a removed member');
select lives_ok($$select public.set_bucket_idea(pg_temp.id('b5'), null, 'My own thing')$$, 'A removed member can still keep a personal list');

-- Blocked member too.
reset role;
update group_members set removed_at = null, blocked = true where group_id = pg_temp.id('g1') and user_id = pg_temp.id('bob');
set local role authenticated;
select pg_temp.as_user('bob');
select throws_ok($$select public.list_bucket_ideas('group', pg_temp.id('g1'))$$, '42501', 'not_a_member', 'A blocked member cannot list the group ideas');

-- Pagination: To do newest first then done, no repeats across pages.
select pg_temp.as_user('alice');
select public.set_bucket_idea(gen_random_uuid(), null, 'Mine ' || n) from generate_series(1, 5) n;
select is(jsonb_array_length(public.list_bucket_ideas('mine', null, null, 3) -> 'items'), 3, 'A page holds the limit');
select isnt(public.list_bucket_ideas('mine', null, null, 3) -> 'next_cursor', 'null'::jsonb, 'A full page with more behind it has a cursor');
select is((select count(distinct e ->> 'id')::int from (
    select jsonb_array_elements(public.list_bucket_ideas('mine', null, null, 3) -> 'items') e
    union all select jsonb_array_elements(public.list_bucket_ideas('mine', null, public.list_bucket_ideas('mine', null, null, 3) -> 'next_cursor', 3) -> 'items')) x), 6,
  'Two pages of three give six different ideas');
select is(public.list_bucket_ideas('mine', null, public.list_bucket_ideas('mine', null, null, 3) -> 'next_cursor', 3) -> 'next_cursor', 'null'::jsonb,
  'The last page has no cursor');

-- Expiry: an end date in the past shows expired until the idea is done.
reset role;
insert into bucket_ideas (owner_id, created_by, title, ends_on)
  values (pg_temp.id('alice'), pg_temp.id('alice'), 'Missed it', pg_temp.today() - 1),
         (pg_temp.id('alice'), pg_temp.id('alice'), 'Ends today', pg_temp.today());
set local role authenticated;
select pg_temp.as_user('alice');
select is((select (e ->> 'expired')::boolean from jsonb_array_elements(public.list_bucket_ideas('mine', null, null, 50) -> 'items') e
    where e ->> 'title' = 'Missed it'), true, 'A past end date is expired');
select is((select (e ->> 'expired')::boolean from jsonb_array_elements(public.list_bucket_ideas('mine', null, null, 50) -> 'items') e
    where e ->> 'title' = 'Ends today'), false, 'An idea ending today is still open');

-- Seasonal collections (X2): valid and empty are visible, expired and future are not.
select is((select count(*) from collections where id in (pg_temp.id('c-valid'), pg_temp.id('c-empty'))), 2::bigint,
  'In-season collections are readable, one with items and one empty');
select is((select count(*) from collection_items where collection_id = pg_temp.id('c-valid')), 1::bigint, 'A valid collection shows its items');
select is((select count(*) from collection_items where collection_id = pg_temp.id('c-empty')), 0::bigint, 'An empty collection has no items');
select is((select count(*) from collections where id = pg_temp.id('c-expired')), 0::bigint, 'An expired collection is not readable');
select is((select count(*) from collection_items where collection_id = pg_temp.id('c-expired')), 0::bigint, 'An expired collection''s items are not readable');
select is((select count(*) from collections where id = pg_temp.id('c-future')), 0::bigint, 'A collection that has not started is not readable');

-- Deleting an account detaches the creator from group ideas and removes only their own Mine.
select pg_temp.as_user('bob');
select lives_ok($$select public.delete_account()$$, 'A creator can delete their account');
reset role;
select is((select count(*) from bucket_ideas where title = 'Bob''s idea' and group_id = pg_temp.id('g1') and created_by is null),
  1::bigint, 'A group idea outlives its creator');
select is((select count(*) from bucket_ideas where title = 'Kayak'), 1::bigint, 'Other group ideas are untouched');

-- Replace or clear a detail. A lost response must not erase the next editor's change.
set local role authenticated;
select pg_temp.as_user('alice');
select set_config('test.bucket_edit_id', public.set_bucket_idea(pg_temp.id('edit-create'), null, 'Edit me', null, 1500) ->> 'id', true);
select is(public.edit_bucket_idea(current_setting('test.bucket_edit_id')::uuid, pg_temp.id('edit-clear'), 1, 'Renamed') -> 'cost_cents',
  'null'::jsonb, 'An edit can clear the prior detail');
select is(public.edit_bucket_idea(current_setting('test.bucket_edit_id')::uuid, pg_temp.id('edit-progress'), 2, 'Renamed', null, 1, 4) ->> 'progress_total',
  '4', 'A later edit adds progress');
select is(public.edit_bucket_idea(current_setting('test.bucket_edit_id')::uuid, pg_temp.id('edit-clear'), 1, 'Renamed') ->> 'progress_total',
  '4', 'Retrying the clear preserves a later edit');
select throws_ok($$select public.edit_bucket_idea(current_setting('test.bucket_edit_id')::uuid, pg_temp.id('edit-stale'), 1, 'Stale')$$,
  'P0001', 'version_conflict', 'Stale edits cannot overwrite a new title or detail');
select pg_temp.as_user('outsider');
select throws_ok($$select public.edit_bucket_idea(current_setting('test.bucket_edit_id')::uuid, pg_temp.id('edit-foreign'), 3, 'Foreign edit')$$,
  'P0001', 'idea_not_found', 'Another account cannot edit a private idea');
reset role;

select * from finish();
rollback;
