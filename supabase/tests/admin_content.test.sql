-- Admin content dashboard backend: catalog CRUD, statuses, collections, moderation reads, audit log.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();
create function pg_temp.id(text) returns uuid language sql immutable as 'select md5($1)::uuid';
create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.id(u)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(u), 'is_anonymous', false)::text, true) $$;
create function pg_temp.pl(o jsonb default '{}') returns jsonb language sql as $$
  select '{"name":"Zilker Kayak Rental","description":"Rent a kayak by the hour on Lady Bird Lake, with life jackets included.","category":"Outdoors",
           "address":"2 Barton Springs Rd","timing_kind":"flexible","hours_text":"Daily 9 to 6","duration_min":90,
           "price_kind":"exact","price_min":25,"price_max":40,"source":"PLACEHOLDER: test","area":"Zilker","provider_name":"Rental Co"}'::jsonb || o $$;
create function pg_temp.errs(o text) returns jsonb language plpgsql as $$
declare d text;
begin
  perform admin_save_experience(gen_random_uuid(), pg_temp.pl(o::jsonb));
  raise exception 'rolled_back'; -- a valid payload must not leave a row behind
exception when others then
  if sqlerrm = 'rolled_back' then return null; end if;
  get stacked diagnostics d = pg_exception_detail;
  return d::jsonb;
end $$;
create function pg_temp.set_id(s text, v uuid) returns uuid language sql as $$ select set_config('t.' || s, v::text, true)::uuid $$;
create function pg_temp.get(s text) returns uuid language sql as $$ select current_setting('t.' || s)::uuid $$;

insert into auth.users (id) select pg_temp.id(n) from unnest(array['adm','usr','author']) n;
update profiles set display_name = initcap(split_part(id::text, '-', 1)) where true;
update profiles set display_name = 'Ann Author' where id = pg_temp.id('author');
insert into private.reviewers (user_id) values (pg_temp.id('adm'));
insert into experiences (id, name, category, price_kind, timing_kind, source, status, origin, added_by) values
  (pg_temp.id('e_pub'), 'Live Listing', 'Outdoors', 'free', 'unknown', 'https://example.com/live', 'published', 'catalog', null),
  (pg_temp.id('e_rem'), 'Gone Listing', 'Outdoors', 'free', 'unknown', 'https://example.com/gone', 'removed', 'catalog', null),
  (pg_temp.id('e_spot'), 'Local Spot', 'Outdoors', 'free', 'unknown', 'https://example.com/spot', 'published', 'local_spot', pg_temp.id('author'));

-- Existence and grants
select has_function('public', 'admin_whoami', array[]::text[], 'admin_whoami exists');
select has_function('public', 'admin_list_experiences', array['text','text','boolean','integer','integer'], 'admin_list_experiences exists');
select has_function('public', 'admin_get_experience', array['uuid'], 'admin_get_experience exists');
select has_function('public', 'admin_save_experience', array['uuid','jsonb','uuid','integer'], 'admin_save_experience exists');
select has_function('public', 'admin_set_experience_status', array['uuid','text','integer'], 'admin_set_experience_status exists');
select has_function('public', 'admin_list_collections', array[]::text[], 'admin_list_collections exists');
select has_function('public', 'admin_save_collection', array['uuid','text','text','date','date','date','uuid'], 'admin_save_collection exists');
select has_function('public', 'admin_delete_collection', array['uuid'], 'admin_delete_collection exists');
select has_function('public', 'admin_set_collection_items', array['uuid','uuid[]'], 'admin_set_collection_items exists');
select has_function('public', 'admin_list_submissions', array['text','integer'], 'admin_list_submissions exists');
select has_function('public', 'admin_list_listing_reports', array['integer'], 'admin_list_listing_reports exists');
select has_function('public', 'admin_list_removal_requests', array[]::text[], 'admin_list_removal_requests exists');
select has_function('public', 'admin_list_public_reviews', array['boolean','integer'], 'admin_list_public_reviews exists');
select is((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like 'admin\_%' and (has_function_privilege('anon', p.oid, 'EXECUTE') or not has_function_privilege('authenticated', p.oid, 'EXECUTE'))),
  0::bigint, 'Every admin function is closed to anon and open to signed-in callers');
select is((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
  and p.proname in ('admin_whoami', 'admin_list_experiences', 'admin_get_experience', 'admin_save_experience', 'admin_set_experience_status',
    'admin_list_collections', 'admin_save_collection', 'admin_delete_collection', 'admin_set_collection_items', 'admin_list_submissions',
    'admin_list_listing_reports', 'admin_list_removal_requests', 'admin_list_public_reviews')), 13::bigint, 'Thirteen content admin functions, one overload each');
select ok(not has_table_privilege('authenticated', 'private.admin_content_log', 'SELECT')
  and not has_table_privilege('authenticated', 'private.admin_requests', 'SELECT')
  and not has_table_privilege('anon', 'private.admin_content_log', 'SELECT'), 'Clients have no access to the private tables');
select throws_ok($$insert into experiences (name, category, price_kind, timing_kind, source, status) values ('x', 'Outdoors', 'free', 'unknown', 's', 'archived')$$,
  '23514', null, 'Only the four statuses are accepted');

-- Non-admins are refused everywhere
set local role authenticated;
select pg_temp.as_user('usr');
select is(admin_whoami(), false, 'An ordinary user is not an admin');
select throws_ok($$select * from admin_list_experiences()$$, '42501', 'not_reviewer', 'list_experiences refused');
select throws_ok($$select admin_get_experience(pg_temp.id('e_pub'))$$, '42501', 'not_reviewer', 'get_experience refused');
select throws_ok($$select admin_save_experience(gen_random_uuid(), pg_temp.pl())$$, '42501', 'not_reviewer', 'save_experience refused');
select throws_ok($$select admin_set_experience_status(pg_temp.id('e_pub'), 'hidden', 1)$$, '42501', 'not_reviewer', 'set_status refused');
select throws_ok($$select admin_list_collections()$$, '42501', 'not_reviewer', 'list_collections refused');
select throws_ok($$select admin_save_collection(gen_random_uuid(), 'n', 'c', current_date, current_date, current_date)$$, '42501', 'not_reviewer', 'save_collection refused');
select throws_ok($$select admin_delete_collection(gen_random_uuid())$$, '42501', 'not_reviewer', 'delete_collection refused');
select throws_ok($$select admin_set_collection_items(gen_random_uuid(), '{}')$$, '42501', 'not_reviewer', 'set_collection_items refused');
select throws_ok($$select admin_list_submissions()$$, '42501', 'not_reviewer', 'list_submissions refused');
select throws_ok($$select admin_list_listing_reports()$$, '42501', 'not_reviewer', 'list_listing_reports refused');
select throws_ok($$select admin_list_removal_requests()$$, '42501', 'not_reviewer', 'list_removal_requests refused');
select throws_ok($$select admin_list_public_reviews()$$, '42501', 'not_reviewer', 'list_public_reviews refused');
select throws_ok($$select * from private.admin_content_log$$, '42501', null, 'The log is not readable by clients');
reset role;
select is((select count(*) from private.admin_content_log), 0::bigint, 'Refused calls wrote no log rows');

-- Creating
set local role authenticated;
select pg_temp.as_user('adm');
select is(admin_whoami(), true, 'An admin is recognised');
select pg_temp.set_id('k1', gen_random_uuid());
select pg_temp.set_id('kayak', ((select admin_save_experience(pg_temp.get('k1'), pg_temp.pl())) ->> 'id')::uuid);
select is((select admin_save_experience(pg_temp.get('k1'), pg_temp.pl())), jsonb_build_object('id', pg_temp.get('kayak'), 'version', 1), 'Retrying with the same key returns the same row');
select throws_ok($$select admin_save_experience(pg_temp.get('k1'), pg_temp.pl('{"name":"Other"}'))$$, 'P0001', 'client_key_reused', 'The same key with another payload is refused');
select throws_ok($$select admin_save_experience(null, pg_temp.pl())$$, 'P0001', 'invalid_client_key', 'A create needs a key');
select throws_ok($$select admin_save_experience(gen_random_uuid(), '[]')$$, 'P0001', 'invalid_payload', 'The payload must be an object');
reset role;
select is((select count(*) from experiences where name = 'Zilker Kayak Rental'), 1::bigint, 'The retry did not duplicate it');
select is((select status || ':' || origin || ':' || coalesce(added_by::text, '-') from experiences where id = pg_temp.get('kayak')), 'draft:catalog:-', 'A create is a draft catalog row');
select is((select area || '/' || provider_name || '/' || price_min || '-' || price_max from experiences where id = pg_temp.get('kayak')), 'Zilker/Rental Co/25-40', 'Admin fields and price are stored');

-- Field errors
set local role authenticated;
select pg_temp.as_user('adm');
select is(pg_temp.errs('{"name":"","category":"Nope","price_kind":"bogus"}'), '{"name":"required","category":"invalid","price":"invalid"}'::jsonb, 'Every field error comes back together');
select is(pg_temp.errs('{"source":""}'), '{"source":"required"}'::jsonb, 'Source is required');
select is(pg_temp.errs('{"source":"just words"}'), '{"source":"invalid"}'::jsonb, 'Source is a URL or PLACEHOLDER:');
select is(pg_temp.errs('{"source":"https://example.com/x"}'), null, 'A URL source is fine');
select is(pg_temp.errs('{"status":"removed"}'), '{"status":"invalid"}'::jsonb, 'Removed cannot be set here');
select is(pg_temp.errs('{"booking_url":"ftp://x","booking_required":"yes","checked_on":"2026-13-40"}'),
  '{"booking_url":"invalid","booking_required":"invalid","checked_on":"invalid"}'::jsonb, 'Booking and date fields are checked');
select is(pg_temp.errs('{"duration_min":null,"booking_required":null,"image_url":"","lat":null}'), null, 'Nulls and blanks are accepted as not given');
select is(pg_temp.errs('{"timing_kind":"fixed","sessions":[{"start_local":"2026-12-12T10:00","end_local":"2026-12-12T11:00"}]}'), null, 'Fixed sessions are accepted');

-- Updating
select throws_ok($$select admin_save_experience(null, pg_temp.pl(), pg_temp.get('kayak'))$$, 'P0001', 'expected_version_required', 'An update needs the version');
select throws_ok($$select admin_save_experience(null, pg_temp.pl(), pg_temp.id('nope'), 1)$$, 'P0002', 'not_found', 'Unknown id');
select throws_ok($$select admin_save_experience(null, pg_temp.pl(), pg_temp.get('kayak'), 7)$$, '40001', 'version_conflict', 'A stale version conflicts');
select throws_ok($$select admin_save_experience(null, pg_temp.pl(), pg_temp.id('e_rem'), 1)$$, 'P0001', 'experience_removed', 'Removed rows are not editable');
select is((select admin_save_experience(null, pg_temp.pl('{"name":"Zilker Kayaks","price_kind":"free"}'), pg_temp.get('kayak'), 1)),
  jsonb_build_object('id', pg_temp.get('kayak'), 'version', 2), 'An update bumps the version');
select is((select name || ':' || status || ':' || price_min || ':' || price_max from admin_get_experience(pg_temp.get('kayak'))), 'Zilker Kayaks:draft:0:0', 'Free is normalised and status is kept');
select is((select version from admin_get_experience(pg_temp.id('e_spot')) where origin = 'local_spot' and added_by = pg_temp.id('author')), 1, 'Local spot origin and author are visible');
select is((select admin_save_experience(null, pg_temp.pl('{"name":"Local Spot Renamed","source":"https://example.com/spot"}'), pg_temp.id('e_spot'), 1) ->> 'version'), '2', 'A local spot can be edited');
select throws_ok($$select admin_get_experience(pg_temp.id('nope'))$$, 'P0002', 'not_found', 'get of an unknown id');
reset role;
select is((select origin || ':' || added_by::text from experiences where id = pg_temp.id('e_spot')), 'local_spot:' || pg_temp.id('author')::text, 'Editing leaves origin and added_by alone');

-- Status
set local role authenticated;
select pg_temp.as_user('adm');
select throws_ok($$select admin_set_experience_status(pg_temp.get('kayak'), 'removed', 2)$$, 'P0001', 'invalid_status', 'Removed is not a target');
select throws_ok($$select admin_set_experience_status(pg_temp.get('kayak'), 'published', 1)$$, '40001', 'version_conflict', 'Stale version conflicts');
select throws_ok($$select admin_set_experience_status(pg_temp.id('e_rem'), 'published', 1)$$, 'P0001', 'experience_removed', 'A removed row stays removed');
select is(admin_set_experience_status(pg_temp.get('kayak'), 'published', 2), 3, 'Publishing bumps the version');
select is(admin_set_experience_status(pg_temp.get('kayak'), 'published', 2), 3, 'Asking again is a no-op');
select pg_temp.set_id('k2', gen_random_uuid());
select pg_temp.set_id('hid', ((select admin_save_experience(pg_temp.get('k2'), pg_temp.pl('{"name":"Hidden Thing","status":"hidden"}'))) ->> 'id')::uuid);
select pg_temp.set_id('dra', ((select admin_save_experience(gen_random_uuid(), pg_temp.pl('{"name":"Draft Thing","source":"PLACEHOLDER: draft"}'))) ->> 'id')::uuid);

-- Listing: filters, clamp, order
select is((select count(*) from admin_list_experiences()), 6::bigint, 'The admin sees every status');
select is((select count(*) from admin_list_experiences(status => 'hidden')), 1::bigint, 'Status filter');
select is((select count(*) from admin_list_experiences(search => 'KAYAK')), 1::bigint, 'Name search is case-insensitive');
select is((select count(*) from admin_list_experiences(search => 'outdoors')), 6::bigint, 'Search also matches category');
select is((select count(*) from admin_list_experiences(search => 'zilk')), 4::bigint, 'Search also matches area');
select is((select count(*) from admin_list_experiences(search => '%')), 0::bigint, 'Wildcards in the search are literal');
select is((select count(*) from admin_list_experiences(placeholder_only => true)), 3::bigint, 'Placeholder filter');
select is((select count(*) from admin_list_experiences(lim => 0)), 1::bigint, 'Limit is clamped up to 1');
select is((select count(*) from admin_list_experiences(lim => 2, off => 4)), 2::bigint, 'Offset and limit page through the rows');
select is((select array_agg(name) from admin_list_experiences(lim => 3)), array['Draft Thing','Gone Listing','Hidden Thing'], 'Ordered by name');
select throws_ok($$select * from admin_list_experiences(status => 'bogus')$$, 'P0001', 'invalid_status', 'Bad status filter');

-- Draft and hidden stay invisible to users
reset role;
insert into groups (id, name, owner_id, client_key) values (pg_temp.id('g'), 'Crew', pg_temp.id('usr'), pg_temp.id('g'));
insert into group_members (group_id, user_id, role) values (pg_temp.id('g'), pg_temp.id('usr'), 'owner');
set local role authenticated;
select pg_temp.as_user('usr');
select is((select count(*) from experiences where id in (pg_temp.get('hid'), pg_temp.get('dra'), pg_temp.id('e_rem'))), 0::bigint, 'Users do not read draft, hidden or removed rows');
select is((select array_agg(name order by name) from experiences), array['Live Listing','Local Spot Renamed','Zilker Kayaks'], 'Users read only published rows');
select throws_ok($$select set_save(pg_temp.get('dra'), null, true)$$, 'P0001', null, 'A draft cannot be saved');
select throws_ok($$select set_save(pg_temp.get('hid'), null, true)$$, 'P0001', null, 'A hidden listing cannot be saved');
select throws_ok($$select set_bucket_item(pg_temp.get('hid'), pg_temp.id('g'), true)$$, 'P0001', 'experience_not_found', 'Or put on a bucket list');
select throws_ok($$select report_listing(pg_temp.get('dra'), 'Wrong hours')$$, 'P0001', 'experience_not_found', 'Or reported');
select throws_ok($$select create_pick(pg_temp.id('g'), jsonb_build_array(jsonb_build_object('experience_id', pg_temp.id('e_pub')), jsonb_build_object('experience_id', pg_temp.get('hid'))), now() + interval '1 day', null, gen_random_uuid())$$,
  'P0001', 'experience_not_found', 'Or offered in a pick');
select is((select count(*) from get_profile_cards(array[pg_temp.id('author')])), 1::bigint, 'The published spot still shows its author');

-- Collections
select pg_temp.as_user('adm');
select pg_temp.set_id('kc', gen_random_uuid());
select pg_temp.set_id('col', admin_save_collection(pg_temp.get('kc'), 'Summer', 'Ann', current_date - 1, current_date + 30, current_date + 20));
select is(admin_save_collection(pg_temp.get('kc'), 'Summer', 'Ann', current_date - 1, current_date + 30, current_date + 20), pg_temp.get('col'), 'Collection create is idempotent');
select throws_ok($$select admin_save_collection(pg_temp.get('kc'), 'Winter', 'Ann', current_date - 1, current_date + 30, current_date + 20)$$, 'P0001', 'client_key_reused', 'Reused key refused');
select throws_ok($$select admin_save_collection(gen_random_uuid(), '', 'Ann', current_date, current_date - 1, null)$$, 'P0001', 'invalid_collection', 'Bad collection');
select is((select count(*) from admin_list_collections() j, jsonb_array_elements(j)), 1::bigint, 'One collection');
select pg_temp.set_id('col2', admin_save_collection(gen_random_uuid(), 'Old season', 'Bob', current_date - 100, current_date - 50, current_date - 60));
select is((select (j -> 0 ->> 'name') || '/' || (j -> 1 ->> 'name') from (select admin_list_collections() j) s), 'Summer/Old season', 'Newest season first, ended seasons included');
select is(admin_save_collection(null, 'Summer 2', 'Ann', current_date - 1, current_date + 30, current_date + 20, pg_temp.get('col')), pg_temp.get('col'), 'Update keeps the id');
select throws_ok($$select admin_save_collection(null, 'x', 'y', current_date, current_date, current_date, pg_temp.id('nope'))$$, 'P0002', 'not_found', 'Update of unknown id');
select lives_ok($$select admin_set_collection_items(pg_temp.get('col'), array[pg_temp.id('e_pub'), pg_temp.get('hid'), pg_temp.id('e_pub')])$$, 'Items set, duplicates and drafts allowed');
select is((select jsonb_array_length(j -> 0 -> 'experience_ids') || ':' || (j -> 0 ->> 'item_count') from (select admin_list_collections() j) s), '2:2', 'item_count and ids');
select throws_ok($$select admin_set_collection_items(pg_temp.get('col'), array[pg_temp.id('e_rem')])$$, 'P0001', 'experience_unavailable', 'Removed refused');
select throws_ok($$select admin_set_collection_items(pg_temp.get('col'), array[pg_temp.id('nope')])$$, 'P0001', 'experience_unavailable', 'Unknown refused');
select is((select (j -> 0 ->> 'item_count') from (select admin_list_collections() j) s), '2', 'A refused replace changes nothing');
select lives_ok($$select admin_set_collection_items(pg_temp.get('col'), array[pg_temp.id('e_spot')])$$, 'Replace the set');
select is((select (j -> 0 ->> 'experience_ids') from (select admin_list_collections() j) s), '["' || pg_temp.id('e_spot')::text || '"]', 'Only the new item remains');
select admin_set_collection_items(pg_temp.get('col'), array[pg_temp.id('e_spot'), pg_temp.get('hid')]);
select pg_temp.as_user('usr');
select is((select count(*) from collection_items), 1::bigint, 'Readers see items only for published experiences');
select throws_ok($$select admin_delete_collection(pg_temp.get('col'))$$, '42501', 'not_reviewer', 'Delete refused for users');
select pg_temp.as_user('adm');
select lives_ok($$select admin_delete_collection(pg_temp.get('col2'))$$, 'Delete a collection');
select throws_ok($$select admin_delete_collection(pg_temp.get('col2'))$$, 'P0002', 'not_found', 'Deleting twice reports not_found');
select lives_ok($$select admin_delete_collection(pg_temp.get('col'))$$, 'Delete one with items');
reset role;
select is((select count(*) from collection_items), 0::bigint, 'Its items went with it');
select is((select count(*) from experiences where id = pg_temp.get('hid')), 1::bigint, 'The experiences stay');

-- Moderation reads
insert into submissions (id, author_id, payload, state, client_key, created_at, kind) values
  (pg_temp.id('s1'), pg_temp.id('author'), '{"name":"Newer"}', 'pending', gen_random_uuid(), now(), 'listing'),
  (pg_temp.id('s2'), pg_temp.id('author'), '{"name":"Older"}', 'pending', gen_random_uuid(), now() - interval '2 days', 'local_spot'),
  (pg_temp.id('s3'), pg_temp.id('author'), '{"name":"Done"}', 'rejected', gen_random_uuid(), now(), 'listing');
insert into listing_reports (experience_id, version, user_id, issue) values (pg_temp.id('e_pub'), 1, pg_temp.id('author'), 'Closed on Mondays');
insert into local_spot_removal_requests (experience_id, requested_by) values (pg_temp.id('e_spot'), pg_temp.id('author'));
set local role authenticated;
select pg_temp.as_user('adm');
select is((select j -> 0 ->> 'id' from (select admin_list_submissions() j) s), pg_temp.id('s2')::text, 'Pending submissions come oldest first');
select is((select jsonb_array_length(admin_list_submissions())), 2, 'Default is pending only');
select is((select j -> 0 ->> 'author' from (select admin_list_submissions('all') j) s), 'Ann Author', 'The author is a display name');
select is((select jsonb_array_length(admin_list_submissions('all'))), 3, 'All states');
select is((select not (j -> 0 ? 'author_id') from (select admin_list_submissions() j) s), true, 'No author id is returned');
select throws_ok($$select admin_list_submissions('bogus')$$, 'P0001', 'invalid_state', 'Bad state');
select is((select j -> 0 ->> 'issue' || '/' || (j -> 0 ->> 'reporter') || '/' || (j -> 0 ->> 'current_version') from (select admin_list_listing_reports() j) s),
  'Closed on Mondays/Ann Author/1', 'Reports carry the listing and the reporter name');
select is((select j -> 0 ->> 'experience_name' from (select admin_list_removal_requests() j) s), 'Local Spot Renamed', 'Removal requests list the spot');
select is(admin_list_removal_requests() -> 0 ->> 'requested_by', 'Ann Author', 'Requester is a display name');
reset role;

-- Public reviews (rows inserted directly: the publishing path has its own tests)
insert into plans (id, group_id, organizer_id, experience_id, experience_name, experience_category, state, current_revision, client_key)
  values (pg_temp.id('plan'), pg_temp.id('g'), pg_temp.id('usr'), pg_temp.id('e_pub'), 'Plan', 'Outdoors', 'sent', 1, gen_random_uuid());
insert into public_reviews (id, author_id, plan_id, experience_id, client_key, stars, comment, consent, published_at, expires_at)
  select pg_temp.id('r_' || n), pg_temp.id(n), pg_temp.id('plan'), pg_temp.id('e_pub'), gen_random_uuid(), 4, 'Comment ' || n, true,
    now() - interval '1 hour', now() - interval '1 hour' + interval '672 hours' from unnest(array['author', 'usr', 'adm']) n;
update public_reviews set hidden_at = now() where author_id = pg_temp.id('usr');
update public_reviews set retracted_at = now() where author_id = pg_temp.id('adm');
set local role authenticated;
select pg_temp.as_user('adm');
select is((select jsonb_array_length(admin_list_public_reviews())), 1, 'Hidden and retracted reviews are left out by default');
select is((select jsonb_array_length(admin_list_public_reviews(true))), 2, 'include_hidden adds the hidden one');
select is((select j -> 0 ->> 'author' || '/' || (j -> 0 ->> 'experience_name') from (select admin_list_public_reviews() j) s), 'Ann Author/Live Listing', 'Display name only');
select is((select not (j -> 0 ? 'author_id') and not (j -> 0 ? 'plan_id') from (select admin_list_public_reviews() j) s), true, 'No identifiers beyond the review id');
reset role;

-- Audit log
select is((select count(*) from private.admin_content_log where entity = 'experience' and action = 'create'), 3::bigint, 'Each experience create logged once (retry did not log)');
select is((select count(*) from private.admin_content_log where entity = 'experience' and action = 'update'), 2::bigint, 'Each update logged');
select is((select detail -> 'changed' from private.admin_content_log where action = 'update' and detail ->> 'name' = 'Zilker Kayaks'),
  '["name", "price_kind", "price_max", "price_min"]'::jsonb, 'An update logs which fields changed, not their content');
select is((select count(*) from private.admin_content_log where action = 'status'), 1::bigint, 'The status change was logged; the no-op was not');
select is((select count(*) from private.admin_content_log where entity = 'collection'), 8::bigint, 'Collection writes are logged');
select is((select count(distinct actor_id) from private.admin_content_log), 1::bigint, 'The actor is recorded');
select * from finish();
rollback;
