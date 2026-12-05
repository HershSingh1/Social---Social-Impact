-- Admin dashboard, people side: users, groups, plans, picks, album, notifications, demo data.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();
create function pg_temp.id(text) returns uuid language sql immutable as 'select md5($1)::uuid';
create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.id(u)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(u), 'is_anonymous', false)::text, true) $$;
-- Runs a statement and returns "sqlstate:message" when it fails, 'ok' when it does not.
-- Reads a single value as the table owner, whatever role the test is in.
create function pg_temp.q(sql text) returns text language plpgsql security definer as $$
declare r text; begin execute sql into r; return r; end $$;
create function pg_temp.fails(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate || ':' || sqlerrm; end $$;

insert into auth.users (id) select pg_temp.id(n) from unnest(array['adm','bob','cat','dan','eve','fay']) n;
update profiles set display_name = initcap(n) from (select pg_temp.id(x) i, x n from unnest(array['adm','bob','cat','dan','eve','fay']) x) s where profiles.id = s.i;
update profiles set budget_cap = 4242.5, city = 'Austin' where id = pg_temp.id('bob');
insert into private.reviewers (user_id) values (pg_temp.id('adm'));
insert into experiences (name, category, price_kind, timing_kind, source, status) values
  ('Alpha Climb', 'Active', 'free', 'flexible', 'https://example.com/a', 'published'),
  ('Beta Walk', 'Outdoors', 'free', 'flexible', 'https://example.com/b', 'published'),
  ('Fixed Show', 'Music', 'free', 'fixed', 'https://example.com/c', 'published');

-- Real (non-demo) data
insert into groups (id, name, owner_id, client_key) values
  (pg_temp.id('g1'), 'Real Crew', pg_temp.id('bob'), pg_temp.id('g1k')),
  (pg_temp.id('g2'), 'Old Crew', pg_temp.id('cat'), pg_temp.id('g2k'));
insert into group_members (group_id, user_id, role) values
  (pg_temp.id('g1'), pg_temp.id('bob'), 'owner'), (pg_temp.id('g1'), pg_temp.id('cat'), 'member'),
  (pg_temp.id('g2'), pg_temp.id('cat'), 'owner');
insert into group_members (group_id, user_id, role, removed_at, blocked) values (pg_temp.id('g1'), pg_temp.id('dan'), 'member', now(), true);
update groups set archived_at = now() where id = pg_temp.id('g2');
insert into join_codes (code, group_id, expires_at) values ('QWERTY', pg_temp.id('g1'), now() + interval '5 days');
insert into plans (id, group_id, organizer_id, experience_name, experience_category, state, current_revision, client_key)
  values (pg_temp.id('p1'), pg_temp.id('g1'), pg_temp.id('bob'), 'Alpha Climb', 'Active', 'sent', 1, pg_temp.id('p1k')),
         (pg_temp.id('p2'), pg_temp.id('g1'), pg_temp.id('bob'), 'Beta Walk', 'Outdoors', 'sent', 1, pg_temp.id('p2k')),
         (pg_temp.id('p3'), pg_temp.id('g1'), pg_temp.id('bob'), 'Beta Walk', 'Outdoors', 'draft', 1, pg_temp.id('p3k'));
insert into plan_revisions (plan_id, revision, start_at, end_at, meeting_point, note, price_snapshot, booking_required) values
  (pg_temp.id('p1'), 1, now() + interval '3 days', now() + interval '3 days 2 hours', 'The gate', 'SECRETNOTE text', '{}', false),
  (pg_temp.id('p2'), 1, now() - interval '3 days', now() - interval '3 days' + interval '2 hours', 'The gate', null, '{}', false),
  (pg_temp.id('p3'), 1, now() + interval '3 days', now() + interval '3 days 2 hours', 'The gate', null, '{}', false);
insert into rsvps (plan_id, user_id, status, revision) values
  (pg_temp.id('p1'), pg_temp.id('bob'), 'going', 1), (pg_temp.id('p1'), pg_temp.id('cat'), 'awaiting', 1);
insert into push_tokens (user_id, token, platform) values (pg_temp.id('bob'), 'TOKENSECRET1', 'ios');
insert into notification_prefs (user_id, kind, enabled) values (pg_temp.id('bob'), 'plan_sent', false);
insert into album_items (plan_id, user_id, kind, storage_path, note, reported_count, client_key) values
  (pg_temp.id('p2'), pg_temp.id('bob'), 'photo', pg_temp.id('p2') || '/' || pg_temp.id('bob') || '/x1.jpg', 'SECRETCAPTION', 2, pg_temp.id('a1k')),
  (pg_temp.id('p2'), pg_temp.id('cat'), 'note', null, 'SECRETNOTE2', 0, pg_temp.id('a2k'));
insert into album_reports (item_id, user_id) select i.id, pg_temp.id('cat') from album_items i where i.reported_count = 2;
insert into storage.objects (id, bucket_id, name) select gen_random_uuid(), 'album', i.storage_path from album_items i where i.storage_path is not null;
insert into picks (id, group_id, organizer_id, client_key, deadline) values (pg_temp.id('pk'), pg_temp.id('g1'), pg_temp.id('bob'), pg_temp.id('pkk'), now() + interval '1 day');
insert into pick_options (id, pick_id, experience_id, position) select pg_temp.id('po'), pg_temp.id('pk'), e.id, 1 from experiences e where e.name = 'Alpha Climb';
insert into option_tallies (option_id, yes, maybe) values (pg_temp.id('po'), 3, 1) on conflict (option_id) do update set yes = 3, maybe = 1;
insert into notification_log (event_key, user_id, kind, plan_id) values ('plan_sent:x', pg_temp.id('cat'), 'plan_sent', pg_temp.id('p1'));

-- Existence and privileges
create temp table fn (sig text);
insert into fn values ('admin_list_users(text,integer,integer)'), ('admin_get_user(uuid)'), ('admin_update_user(uuid,text)'),
  ('admin_set_admin(uuid,boolean)'), ('admin_list_groups(text,boolean,integer,integer)'), ('admin_get_group(uuid)'),
  ('admin_update_group(uuid,text)'), ('admin_set_group_archived(uuid,boolean)'), ('admin_add_group_member(uuid,uuid,text)'),
  ('admin_remove_group_member(uuid,uuid)'), ('admin_transfer_group_owner(uuid,uuid)'), ('admin_list_plans(uuid,text,integer,integer)'),
  ('admin_get_plan(uuid)'), ('admin_cancel_plan(uuid,text)'), ('admin_list_picks(uuid)'),
  ('admin_list_album_items(uuid,boolean,integer,integer)'), ('admin_remove_album_item(uuid)'), ('admin_list_notifications(uuid,integer)'),
  ('admin_seed_demo(uuid,uuid[],text)'), ('admin_reset_demo()');
grant select on fn to authenticated;
select is((select count(*) from fn where to_regprocedure('public.' || sig) is not null), 20::bigint, 'All twenty admin_people functions exist');
select is((select count(*) from fn where has_function_privilege('anon', 'public.' || sig, 'EXECUTE')), 0::bigint, 'Signed-out clients cannot execute any of them');
select is((select count(*) from fn where has_function_privilege('authenticated', 'public.' || sig, 'EXECUTE')), 20::bigint, 'Signed-in clients can call them');
select ok(not has_table_privilege('authenticated', 'private.demo_entities', 'SELECT'), 'demo_entities is not readable by clients');
select ok((select relrowsecurity from pg_class where oid = 'private.demo_entities'::regclass), 'RLS is on for demo_entities');

-- Non-admins: every function refuses with not_reviewer
set local role authenticated;
select pg_temp.as_user('bob');
select is(pg_temp.fails(q), '42501:not_reviewer', 'Non-admin refused: ' || q) from (values
  ('select admin_list_users()'), ('select admin_get_user(pg_temp.id(''bob''))'), ('select admin_update_user(pg_temp.id(''bob''), ''X'')'),
  ('select admin_set_admin(pg_temp.id(''bob''), true)'), ('select admin_list_groups()'), ('select admin_get_group(pg_temp.id(''g1''))'),
  ('select admin_update_group(pg_temp.id(''g1''), ''X'')'), ('select admin_set_group_archived(pg_temp.id(''g1''), true)'),
  ('select admin_add_group_member(pg_temp.id(''g1''), pg_temp.id(''eve''))'), ('select admin_remove_group_member(pg_temp.id(''g1''), pg_temp.id(''cat''))'),
  ('select admin_transfer_group_owner(pg_temp.id(''g1''), pg_temp.id(''cat''))'), ('select admin_list_plans()'),
  ('select admin_get_plan(pg_temp.id(''p1''))'), ('select admin_cancel_plan(pg_temp.id(''p1''), ''Weather'')'),
  ('select admin_list_picks(pg_temp.id(''g1''))'), ('select admin_list_album_items()'),
  ('select admin_remove_album_item(pg_temp.id(''p1''))'), ('select admin_list_notifications()'),
  ('select admin_seed_demo(gen_random_uuid(), array[pg_temp.id(''bob'')])'), ('select admin_reset_demo()')) v(q);

-- Users
select pg_temp.as_user('adm');
select is(jsonb_array_length(admin_list_users()), 6, 'Users are listed');
select is(jsonb_array_length(admin_list_users('bo')), 1, 'Search by name');
select is(jsonb_array_length(admin_list_users('%')), 0, 'Search text is not a pattern');
select is(jsonb_array_length(admin_list_users(null, 2, 0)), 2, 'Limit applies');
select is(admin_list_users('bob') -> 0 ->> 'group_count', '1', 'group_count counts active memberships');
select is(admin_list_users('adm') -> 0 ->> 'is_admin', 'true', 'is_admin shows for admins');
select ok(admin_list_users('bob') -> 0 ? 'email', 'email key is present (null where auth.users has none)');
select is(admin_get_user(pg_temp.id('bob')) ->> 'has_budget_cap', 'true', 'Budget is reported as set');
select ok(admin_get_user(pg_temp.id('bob'))::text !~ '4242', 'The budget value is not returned');
select ok(admin_get_user(pg_temp.id('bob'))::text !~ 'TOKENSECRET', 'Push token values are not returned');
select is(admin_get_user(pg_temp.id('bob')) ->> 'push_token_count', '1', 'Push tokens are counted');
select is(admin_get_user(pg_temp.id('bob')) #>> '{rsvp_counts,going}', '1', 'RSVP counts by status');
select is(jsonb_array_length(admin_get_user(pg_temp.id('bob')) -> 'plans_organized'), 3, 'Organized plans are listed');
select is(admin_get_user(pg_temp.id('bob')) #>> '{notification_prefs,0,kind}', 'plan_sent', 'Notification prefs are listed');
select is(admin_get_user(pg_temp.id('dan')) #>> '{memberships,0,blocked}', 'true', 'Memberships show blocked and removed people');
select is(pg_temp.fails('select admin_get_user(gen_random_uuid())'), 'P0002:user_not_found', 'Unknown user');
select is(pg_temp.fails('select admin_update_user(pg_temp.id(''eve''), ''   '')'), 'P0001:invalid_display_name', 'Blank name refused');
select is(pg_temp.fails('select admin_update_user(gen_random_uuid(), ''Zed'')'), 'P0002:user_not_found', 'Unknown user cannot be renamed');
select admin_update_user(pg_temp.id('eve'), '  Evelyn  ');
select is(pg_temp.q('select display_name from profiles where id = ''' || pg_temp.id('eve') || ''''), 'Evelyn', 'Name is trimmed and saved');
select is(pg_temp.fails('select admin_set_admin(pg_temp.id(''adm''), false)'), 'P0001:last_admin', 'The last admin cannot be removed');
select is(pg_temp.fails('select admin_set_admin(gen_random_uuid(), true)'), 'P0002:user_not_found', 'Unknown user cannot be made admin');
select admin_set_admin(pg_temp.id('fay'), true);
select admin_set_admin(pg_temp.id('fay'), true);
select is(admin_list_users('fay') -> 0 ->> 'is_admin', 'true', 'Admin granted, and granting twice is fine');
select admin_set_admin(pg_temp.id('adm'), false);
select pg_temp.as_user('fay');
select is(pg_temp.fails('select admin_list_users()'), 'ok', 'The new admin can work');
select admin_set_admin(pg_temp.id('adm'), true);
select pg_temp.as_user('adm');
select is(admin_list_users('adm') -> 0 ->> 'is_admin', 'true', 'Admin restored');
select admin_set_admin(pg_temp.id('fay'), false);

-- Groups
select is(jsonb_array_length(admin_list_groups()), 1, 'Archived groups are hidden by default');
select is(jsonb_array_length(admin_list_groups(null, true)), 2, 'They can be included');
select is(admin_list_groups('real') -> 0 ->> 'owner_name', 'Bob', 'Owner name is listed');
select is(admin_list_groups('real') -> 0 ->> 'member_count', '2', 'Member count excludes removed');
select is(admin_list_groups('real') -> 0 ->> 'plan_count', '3', 'Plan count');
select is(admin_get_group(pg_temp.id('g1')) #>> '{join_code,status}', 'active', 'Join code status');
select ok(admin_get_group(pg_temp.id('g1'))::text !~ 'QWERTY', 'The raw join code is never returned');
select ok(admin_get_group(pg_temp.id('g1')) #> '{join_code,expires_at}' is not null, 'Expiry is returned');
select is(jsonb_array_length(admin_get_group(pg_temp.id('g1')) -> 'members'), 3, 'Members include removed ones');
select is(admin_get_group(pg_temp.id('g1')) ->> 'pick_count', '1', 'Pick count');
select is(admin_get_group(pg_temp.id('g1')) ->> 'round_count', '0', 'Round count');
select is(admin_get_group(pg_temp.id('g1')) ->> 'bucket_item_count', '0', 'Bucket count');
select is(admin_get_group(pg_temp.id('g1')) ->> 'album_item_count', '2', 'Album count');
select is(admin_get_group(pg_temp.id('g2')) #>> '{join_code,status}', 'none', 'No code means none');
select is(pg_temp.fails('select admin_get_group(gen_random_uuid())'), 'P0002:group_not_found', 'Unknown group');
select is(pg_temp.fails('select admin_update_group(pg_temp.id(''g1''), '''')'), 'P0001:invalid_group_name', 'Blank group name refused');
select admin_update_group(pg_temp.id('g1'), ' Real Crew 2 ');
select is(pg_temp.q('select name from groups where id = ''' || pg_temp.id('g1') || ''''), 'Real Crew 2', 'Group renamed');
-- Members
select admin_add_group_member(pg_temp.id('g1'), pg_temp.id('eve'));
select is(pg_temp.q('select count(*) from group_members where group_id = ''' || pg_temp.id('g1') || ''' and removed_at is null and not blocked'), '3', 'Member added without being a member myself');
select admin_add_group_member(pg_temp.id('g1'), pg_temp.id('dan'));
select is(pg_temp.q('select blocked::text || '':'' || coalesce(removed_at::text, ''null'') from group_members where group_id = ''' || pg_temp.id('g1') || ''' and user_id = ''' || pg_temp.id('dan') || ''''), 'false:null', 'A removed, blocked person is restored');
select is(pg_temp.fails('select admin_add_group_member(pg_temp.id(''g1''), pg_temp.id(''fay''), ''boss'')'), 'P0001:invalid_role', 'Invalid role');
select is(pg_temp.fails('select admin_add_group_member(pg_temp.id(''g2''), pg_temp.id(''fay''))'), 'P0001:group_archived', 'Archived group takes no members');
select is(pg_temp.fails('select admin_add_group_member(pg_temp.id(''g1''), gen_random_uuid())'), 'P0002:user_not_found', 'Unknown user');
select is(pg_temp.fails('select admin_remove_group_member(pg_temp.id(''g1''), pg_temp.id(''bob''))'), 'P0001:owner_cannot_be_removed', 'The owner cannot be removed');
select is(pg_temp.fails('select admin_remove_group_member(pg_temp.id(''g1''), pg_temp.id(''fay''))'), 'P0002:member_not_found', 'Not a member');
select admin_remove_group_member(pg_temp.id('g1'), pg_temp.id('dan'));
select is(pg_temp.q('select blocked::text || '':'' || (removed_at is not null)::text from group_members where group_id = ''' || pg_temp.id('g1') || ''' and user_id = ''' || pg_temp.id('dan') || ''''), 'true:true', 'Soft removal, like remove_member');
select is(pg_temp.fails('select admin_transfer_group_owner(pg_temp.id(''g1''), pg_temp.id(''bob''))'), 'P0001:already_owner', 'Already the owner');
select is(pg_temp.fails('select admin_transfer_group_owner(pg_temp.id(''g1''), pg_temp.id(''dan''))'), 'P0002:member_not_found', 'New owner must be an active member');
select admin_transfer_group_owner(pg_temp.id('g1'), pg_temp.id('cat'));
select is(pg_temp.q('select owner_id from groups where id = ''' || pg_temp.id('g1') || ''''), pg_temp.id('cat')::text, 'Owner changed');
select is(pg_temp.q('select string_agg(user_id::text || role, '','') from group_members where group_id = ''' || pg_temp.id('g1') || ''' and role = ''owner'''), pg_temp.id('cat')::text || 'owner', 'Exactly one owner row');
select admin_set_group_archived(pg_temp.id('g1'), true);
select is(pg_temp.q('select (archived_at is not null)::text || '':'' || (select count(*) from join_codes where group_id = g.id and revoked_at is null)::text from groups g where id = ''' || pg_temp.id('g1') || ''''), 'true:0', 'Archiving revokes the code');
select admin_set_group_archived(pg_temp.id('g1'), false);
select is(pg_temp.q('select archived_at is null from groups where id = ''' || pg_temp.id('g1') || ''''), 'true', 'Unarchived');

-- Plans
select is(jsonb_array_length(admin_list_plans()), 3, 'Plans are listed');
select is(jsonb_array_length(admin_list_plans(pg_temp.id('g1'), 'draft')), 1, 'Filter by state');
select is(pg_temp.fails('select admin_list_plans(null, ''bogus'')'), 'P0001:invalid_state', 'Unknown state');
select is((select x ->> 'going' || '/' || (x ->> 'awaiting') from jsonb_array_elements(admin_list_plans(pg_temp.id('g1'), 'sent')) x where x ->> 'id' = pg_temp.id('p1')::text), '1/1', 'RSVP counts on the list');
select is(admin_get_plan(pg_temp.id('p1')) ->> 'organizer_name', 'Bob', 'Plan detail');
select ok(admin_get_plan(pg_temp.id('p1'))::text !~ 'SECRETNOTE', 'The note is never returned');
select is(jsonb_array_length(admin_get_plan(pg_temp.id('p1')) -> 'rsvps'), 2, 'RSVPs listed with names');
select is(pg_temp.fails('select admin_get_plan(gen_random_uuid())'), 'P0002:plan_not_found', 'Unknown plan');
select is(pg_temp.fails('select admin_cancel_plan(pg_temp.id(''p1''), ''Other'')'), 'P0001:invalid_reason', 'Bare Other refused');
select is(pg_temp.fails('select admin_cancel_plan(pg_temp.id(''p2''), ''Weather'')'), 'P0001:plan_ended', 'An ended plan stays');
select is(pg_temp.fails('select admin_cancel_plan(pg_temp.id(''p3''), ''Weather'')'), 'P0001:plan_is_draft', 'A draft is refused');
select admin_cancel_plan(pg_temp.id('p1'), 'weather');
select admin_cancel_plan(pg_temp.id('p1'), 'Venue closed');
select is(pg_temp.q('select state || '':'' || cancel_reason from plans where id = ''' || pg_temp.id('p1') || ''''), 'cancelled:Weather', 'Cancelled once, first reason kept');
reset role;
select is((select count(*) from notification_log where plan_id = pg_temp.id('p1') and kind = 'cancellation'), 1::bigint, 'Cancel side effects (invitee told) fire');
set local role authenticated;
select pg_temp.as_user('adm');

-- Picks
select is(admin_list_picks(pg_temp.id('g1')) #>> '{0,options,0,yes}', '3', 'Tallies are listed');
select is(admin_list_picks(pg_temp.id('g1')) #>> '{0,options,0,experience_name}', 'Alpha Climb', 'Option names');
select is(pg_temp.fails('select admin_list_picks(gen_random_uuid())'), 'P0002:group_not_found', 'Unknown group');

-- Album
select is(jsonb_array_length(admin_list_album_items()), 2, 'Album items listed');
select is(jsonb_array_length(admin_list_album_items(null, true)), 1, 'Reported only');
select is(admin_list_album_items(null, true) #>> '{0,report_count}', '2', 'Report count');
select is(admin_list_album_items(null, true) #>> '{0,uploader_name}', 'Bob', 'Uploader name');
select ok(admin_list_album_items()::text !~ 'SECRET', 'No note or caption text is returned');
select is(jsonb_array_length(admin_list_album_items(pg_temp.id('g2'))), 0, 'Filter by group');
select is(pg_temp.fails('select admin_remove_album_item(gen_random_uuid())'), 'P0002:album_item_not_found', 'Unknown item');
select admin_remove_album_item((admin_list_album_items(null, true) -> 0 ->> 'id')::uuid);
reset role;
select is((select count(*) from album_items), 1::bigint, 'The reported item is removed');
select is((select count(*) from album_reports), 0::bigint, 'Its reports go with it');
select is((select count(*) from storage.objects where bucket_id = 'album'), 0::bigint, 'Its file is removed');

-- Notifications
set local role authenticated;
select pg_temp.as_user('adm');
select ok(jsonb_array_length(admin_list_notifications()) >= 2, 'Notifications are listed');
select is(admin_list_notifications(pg_temp.id('cat'), 1) #>> '{0,user_name}', 'Cat', 'Filter by person');
select ok(not (admin_list_notifications() -> 0) ? 'event_key', 'No event key is returned');
select ok((select bool_and(x ->> 'status' in ('pending', 'claimed', 'sent', 'expired')) from jsonb_array_elements(admin_list_notifications()) x), 'Status is a word');

-- Demo seed and reset
select is(pg_temp.fails('select admin_seed_demo(null, array[pg_temp.id(''bob'')])'), 'P0001:invalid_client_key', 'A key is required');
select is(pg_temp.fails('select admin_seed_demo(gen_random_uuid(), array[]::uuid[])'), 'P0001:invalid_members', 'Members are required');
select is(pg_temp.fails('select admin_seed_demo(gen_random_uuid(), array[gen_random_uuid()])'), 'P0002:user_not_found', 'Members must exist');
select is(pg_temp.fails('select admin_seed_demo(gen_random_uuid(), array[pg_temp.id(''bob'')], '''')'), 'P0001:invalid_group_name', 'Group name checked');
create temp table seeded as select admin_seed_demo(pg_temp.id('dk'), array[pg_temp.id('bob'), pg_temp.id('cat'), pg_temp.id('dan'), pg_temp.id('eve')], 'Demo Gang') r;
grant select on seeded to authenticated;
select is((select r ->> 'created' from seeded), 'true', 'Seeded');
select is((select jsonb_array_length(r -> 'plan_ids') from seeded), 1, 'One plan');
select is(admin_seed_demo(pg_temp.id('dk'), array[pg_temp.id('fay')]) ->> 'group_id', (select r ->> 'group_id' from seeded), 'Same key returns the same group');
select is(admin_seed_demo(pg_temp.id('dk'), array[pg_temp.id('fay')]) -> 'plan_ids', (select r -> 'plan_ids' from seeded), 'And the same plans');
select is(pg_temp.fails('select admin_seed_demo(pg_temp.id(''g1k''), array[pg_temp.id(''bob'')])'), 'P0001:client_key_conflict', 'A key that belongs to real data is refused');
reset role;
select is((select count(*) from groups where client_key = pg_temp.id('dk')), 1::bigint, 'Seeding twice made one group');
select is((select owner_id from groups where client_key = pg_temp.id('dk')), pg_temp.id('bob'), 'First member owns it');
select is((select count(*) from group_members m join groups g on g.id = m.group_id where g.client_key = pg_temp.id('dk')), 4::bigint, 'Existing users are members');
select is((select count(*) from plans where group_id = (select id from groups where client_key = pg_temp.id('dk')) and state = 'sent'), 1::bigint, 'One sent plan');
select is((select string_agg(status, ',' order by user_id) from rsvps where plan_id = ((select r -> 'plan_ids' ->> 0 from seeded)::uuid)) is not null, true, 'RSVPs exist');
select is((select count(*) from rsvps where plan_id = ((select r -> 'plan_ids' ->> 0 from seeded)::uuid)), 4::bigint, 'An RSVP per member');
select ok((select v.start_at between now() + interval '3 days' and now() + interval '5 days 1 hour' from plan_revisions v where v.plan_id = ((select r -> 'plan_ids' ->> 0 from seeded)::uuid)), 'A few days out');
select is((select count(*) from notification_log where plan_id = ((select r -> 'plan_ids' ->> 0 from seeded)::uuid)), 0::bigint, 'Seeding sends no push');
select is((select count(*) from bucket_items where group_id = (select id from groups where client_key = pg_temp.id('dk'))), 2::bigint, 'Bucket items');
select is((select count(*) from private.demo_entities), 2::bigint, 'Group and plan are recorded');
-- Something non-demo hangs off the demo group: a real plan someone made there is not touched, and keeps the group.
insert into notification_log (event_key, user_id, kind, plan_id) values ('plan_sent:demo', pg_temp.id('cat'), 'plan_sent', ((select r -> 'plan_ids' ->> 0 from seeded)::uuid));
create temp table before_counts as select
  (select count(*) from groups) g, (select count(*) from plans) p, (select count(*) from rsvps) r,
  (select count(*) from group_members) m, (select count(*) from profiles) pr, (select count(*) from album_items) a,
  (select count(*) from join_codes) jc, (select count(*) from picks) pk, (select count(*) from bucket_items) b;
set local role authenticated;
select pg_temp.as_user('adm');
create temp table reset_out as select admin_reset_demo() r;
grant select on reset_out to authenticated;
select is((select r ->> 'groups' from reset_out), '1', 'One demo group deleted');
select is((select r ->> 'plans' from reset_out), '1', 'One demo plan deleted');
select is((select r ->> 'rsvps' from reset_out), '4', 'Its RSVPs deleted');
select is((select r ->> 'skipped' from reset_out), '0', 'Nothing skipped');
reset role;
select is((select count(*) from groups where client_key = pg_temp.id('dk')), 0::bigint, 'The demo group is gone');
select is((select count(*) from private.demo_entities), 0::bigint, 'The tracking rows are gone');
select is((select count(*) from notification_log where event_key = 'plan_sent:demo'), 0::bigint, 'Dependent outbox rows go with the plan');
select is((select count(*) from groups), (select g - 1 from before_counts), 'Only one group was deleted');
select is((select count(*) from plans), (select p - 1 from before_counts), 'Only one plan was deleted');
select is((select count(*) from rsvps), (select r - 4 from before_counts), 'Only the demo RSVPs were deleted');
select is((select count(*) from group_members), (select m - 4 from before_counts), 'Only the demo memberships were deleted');
select is((select count(*) from profiles), (select pr from before_counts), 'No person was deleted');
select is((select count(*) from album_items), (select a from before_counts), 'Album items untouched');
select is((select count(*) from join_codes), (select jc from before_counts), 'Real join codes untouched');
select is((select count(*) from picks), (select pk from before_counts), 'Picks untouched');
select is((select count(*) from bucket_items), (select b - 2 from before_counts), 'Only demo bucket items were deleted');
select is((select count(*) from groups where id in (pg_temp.id('g1'), pg_temp.id('g2'))), 2::bigint, 'The real groups remain');
select is((select count(*) from plans where id in (pg_temp.id('p1'), pg_temp.id('p2'), pg_temp.id('p3'))), 3::bigint, 'The real plans remain');
-- A second reset with nothing tracked is a no-op
set local role authenticated;
select pg_temp.as_user('adm');
select is(admin_reset_demo() ->> 'groups', '0', 'Resetting again deletes nothing');
-- A demo group that someone has started a pick in is kept, and reported as skipped
create temp table seeded2 as select admin_seed_demo(pg_temp.id('dk2'), array[pg_temp.id('bob'), pg_temp.id('cat')]) r;
reset role;
insert into picks (group_id, organizer_id, client_key, deadline, state)
  select (r ->> 'group_id')::uuid, pg_temp.id('bob'), pg_temp.id('pk2'), now() + interval '1 day', 'cancelled' from seeded2;
set local role authenticated;
select pg_temp.as_user('adm');
select is(admin_reset_demo() ->> 'skipped', '1', 'A demo group with a foreign pick is skipped, not force-deleted');
reset role;
select is((select count(*) from groups where client_key = pg_temp.id('dk2')), 1::bigint, 'It is still there');
select is((select count(*) from picks), 2::bigint, 'And so is the pick');

-- Audit
select is((select count(*) from private.admin_content_log where action = 'seed' and entity = 'demo'), 2::bigint, 'Seeds are logged once each');
select ok((select count(*) from private.admin_content_log where action in ('update','set_admin','archive','unarchive','add_member','remove_member','transfer_owner','cancel','remove','reset')) >= 14, 'Writes are logged');
select is((select count(*) from private.admin_content_log where action = 'cancel' and entity_id = pg_temp.id('p1')), 1::bigint, 'The repeated cancel logged once');
select ok((select count(*) from private.admin_content_log where detail::text ~ '(SECRET|QWERTY|TOKENSECRET|4242)') = 0, 'No note, code, token or budget in the log');
select * from finish();
rollback;
