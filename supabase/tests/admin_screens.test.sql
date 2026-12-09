-- Admin Screens studio: view-as reads for Home, Activity, Profile, Bucket and Album, and the demo controls.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();
create function pg_temp.id(text) returns uuid language sql immutable as 'select md5($1)::uuid';
create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.id(u)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(u), 'is_anonymous', false)::text, true) $$;
-- Reads a single value as the table owner, whatever role the test is in.
create function pg_temp.q(sql text) returns text language plpgsql security definer as $$
declare r text; begin execute sql into r; return r; end $$;
-- Runs a statement and returns "sqlstate:message" when it fails, 'ok' when it does not.
create function pg_temp.fails(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate || ':' || sqlerrm; end $$;

insert into auth.users (id) select pg_temp.id(n) from unnest(array['adm','bob','cat','dan','eve','fay']) n;
update profiles set display_name = initcap(n) from (select pg_temp.id(x) i, x n from unnest(array['adm','bob','cat','dan','eve','fay']) x) s where profiles.id = s.i;
update profiles set budget_cap = 4242.5, city = 'Austin', age = 29, username = 'bobby_b' where id = pg_temp.id('bob');
insert into private.reviewers (user_id) values (pg_temp.id('adm'));
insert into experiences (id, name, category, price_kind, timing_kind, source, status, image_url) values
  (pg_temp.id('e1'), 'Alpha Climb', 'Active', 'free', 'flexible', 'https://example.com/a', 'published', 'https://img.example/a.jpg'),
  (pg_temp.id('e2'), 'Beta Walk', 'Outdoors', 'free', 'flexible', 'https://example.com/b', 'published', null),
  (pg_temp.id('e3'), 'Gamma Show', 'Music', 'free', 'fixed', 'https://example.com/c', 'published', null),
  (pg_temp.id('e4'), 'Draft Thing', 'Music', 'free', 'flexible', 'https://example.com/d', 'draft', null);

insert into groups (id, name, owner_id, client_key) values
  (pg_temp.id('g1'), 'Real Crew', pg_temp.id('bob'), pg_temp.id('g1k')),
  (pg_temp.id('g2'), 'Old Crew', pg_temp.id('cat'), pg_temp.id('g2k'));
insert into group_members (group_id, user_id, role) values
  (pg_temp.id('g1'), pg_temp.id('bob'), 'owner'), (pg_temp.id('g1'), pg_temp.id('cat'), 'member'),
  (pg_temp.id('g1'), pg_temp.id('eve'), 'member'), (pg_temp.id('g2'), pg_temp.id('cat'), 'owner');
insert into group_members (group_id, user_id, role, removed_at, blocked) values (pg_temp.id('g1'), pg_temp.id('dan'), 'member', now(), true);
update groups set archived_at = now() where id = pg_temp.id('g2');

insert into plans (id, group_id, organizer_id, experience_id, experience_name, experience_category, state, current_revision, client_key) values
  (pg_temp.id('p1'), pg_temp.id('g1'), pg_temp.id('bob'), pg_temp.id('e1'), 'Alpha Climb', 'Active', 'sent', 1, pg_temp.id('p1k')),
  (pg_temp.id('p2'), pg_temp.id('g1'), pg_temp.id('bob'), pg_temp.id('e2'), 'Beta Walk', 'Outdoors', 'sent', 1, pg_temp.id('p2k')),
  (pg_temp.id('p3'), pg_temp.id('g1'), pg_temp.id('bob'), pg_temp.id('e2'), 'Beta Walk', 'Outdoors', 'draft', 1, pg_temp.id('p3k')),
  (pg_temp.id('p4'), pg_temp.id('g1'), pg_temp.id('bob'), pg_temp.id('e3'), 'Gamma Show', 'Music', 'sent', 1, pg_temp.id('p4k')),
  (pg_temp.id('p5'), pg_temp.id('g1'), pg_temp.id('bob'), pg_temp.id('e2'), 'Beta Walk', 'Outdoors', 'cancelled', 1, pg_temp.id('p5k'));
insert into plan_revisions (plan_id, revision, start_at, end_at, meeting_point, note, price_snapshot, booking_required) values
  (pg_temp.id('p1'), 1, now() + interval '3 days', now() + interval '3 days 2 hours', 'The gate', 'SECRETNOTE text', '{}', false),
  (pg_temp.id('p2'), 1, now() - interval '3 days', now() - interval '3 days' + interval '2 hours', 'The gate', null, '{}', false),
  (pg_temp.id('p3'), 1, now() + interval '3 days', now() + interval '3 days 2 hours', 'The gate', null, '{}', false),
  (pg_temp.id('p4'), 1, now() + interval '6 days', now() + interval '6 days 2 hours', 'The gate', null, '{}', false),
  (pg_temp.id('p5'), 1, now() + interval '8 days', now() + interval '8 days 2 hours', 'The gate', null, '{}', false);
insert into rsvps (plan_id, user_id, status, revision) values
  (pg_temp.id('p1'), pg_temp.id('bob'), 'going', 1), (pg_temp.id('p1'), pg_temp.id('cat'), 'awaiting', 1),
  (pg_temp.id('p1'), pg_temp.id('dan'), 'going', 1), (pg_temp.id('p1'), pg_temp.id('eve'), 'going', 1),
  (pg_temp.id('p2'), pg_temp.id('bob'), 'going', 1), (pg_temp.id('p2'), pg_temp.id('cat'), 'going', 1),
  (pg_temp.id('p4'), pg_temp.id('bob'), 'going', 1), (pg_temp.id('p4'), pg_temp.id('cat'), 'needs_reconfirm', 1),
  (pg_temp.id('p5'), pg_temp.id('bob'), 'going', 1), (pg_temp.id('p5'), pg_temp.id('eve'), 'going', 1);
insert into attendance (plan_id, user_id, attended) values
  (pg_temp.id('p2'), pg_temp.id('bob'), 'yes'), (pg_temp.id('p2'), pg_temp.id('cat'), 'no');
insert into outing_reports (plan_id, organizer_status) values (pg_temp.id('p2'), 'happened');
insert into picks (id, group_id, organizer_id, client_key, title, deadline) values
  (pg_temp.id('pk'), pg_temp.id('g1'), pg_temp.id('bob'), pg_temp.id('pkk'), 'Saturday plan', now() + interval '1 day');
insert into pick_voter_status (pick_id, user_id, complete) values (pg_temp.id('pk'), pg_temp.id('bob'), true);
insert into interests (user_id, category, answer) values (pg_temp.id('bob'), 'brunch', 'yes'), (pg_temp.id('bob'), 'film', 'maybe');
insert into bucket_items (group_id, experience_id, user_id) values
  (pg_temp.id('g1'), pg_temp.id('e1'), pg_temp.id('bob')), (pg_temp.id('g1'), pg_temp.id('e1'), pg_temp.id('cat')),
  (pg_temp.id('g1'), pg_temp.id('e2'), pg_temp.id('bob'));
insert into saves (experience_id, user_id, group_id) values (pg_temp.id('e3'), pg_temp.id('bob'), null);
insert into push_tokens (user_id, token, platform) values (pg_temp.id('bob'), 'TOKENSECRET1', 'ios');
insert into album_items (plan_id, user_id, kind, storage_path, note, reported_count, client_key) values
  (pg_temp.id('p2'), pg_temp.id('bob'), 'photo', pg_temp.id('p2') || '/' || pg_temp.id('bob') || '/x1.jpg', 'SECRETCAPTION', 1, pg_temp.id('a1k')),
  (pg_temp.id('p2'), pg_temp.id('cat'), 'note', null, 'SECRETNOTE2', 0, pg_temp.id('a2k'));
update album_items set created_at = now() - interval '1 hour' where kind = 'photo';
insert into album_reports (item_id, user_id) select i.id, pg_temp.id('cat') from album_items i where i.reported_count = 1;
insert into storage.objects (id, bucket_id, name) select gen_random_uuid(), 'album', i.storage_path from album_items i where i.storage_path is not null;
-- The fixtures above fired the real triggers; start the feed and the outbox from a clean slate.
delete from activity_items;
delete from notification_log;

-- Existence and privileges
create temp table fn (sig text);
insert into fn values ('admin_screen_home(uuid)'), ('admin_screen_activity(uuid,text,integer)'), ('admin_screen_profile(uuid)'),
  ('admin_screen_bucket(uuid,uuid)'), ('admin_screen_album(uuid)'), ('admin_add_activity_item(uuid,uuid,text,uuid,uuid,uuid,uuid)'),
  ('admin_delete_activity_item(uuid)'), ('admin_set_activity_read(uuid,boolean)'), ('admin_set_user_interests(uuid,jsonb)'),
  ('admin_set_bucket_item(uuid,uuid,boolean,uuid)'), ('admin_screen_plan(uuid)'),
  ('admin_screen_group(uuid,uuid)'), ('admin_screen_album_viewer(uuid,uuid)'),
  ('admin_set_rsvp(uuid,uuid,integer,text)'),
  ('admin_set_bucket_idea(uuid,uuid,uuid,text,uuid,integer,integer,integer,date,uuid,integer,boolean)');
grant select on fn to authenticated;
select is((select count(*) from fn where to_regprocedure('public.' || sig) is not null), 15::bigint, 'All admin screen functions exist');
select is((select count(*) from fn where has_function_privilege('anon', 'public.' || sig, 'EXECUTE')), 0::bigint, 'Signed-out clients cannot execute any of them');
select is((select count(*) from fn where has_function_privilege('authenticated', 'public.' || sig, 'EXECUTE')), 15::bigint, 'Signed-in clients can call them');
select is((select count(*) from fn where has_function_privilege('public', 'public.' || sig, 'EXECUTE')), 0::bigint, 'Nothing is granted to public');
select is((select count(*) from fn f join pg_proc p on p.oid = to_regprocedure('public.' || f.sig) where not p.prosecdef or p.proconfig is distinct from array['search_path=""']), 0::bigint, 'All are security definer with an empty search_path');
select ok(not has_function_privilege('authenticated', 'private.admin_hub_plans(uuid)', 'EXECUTE'), 'The helper is not callable by clients');

-- Non-admins: every function refuses with not_reviewer
set local role authenticated;
select pg_temp.as_user('bob');
select is(pg_temp.fails(q), '42501:not_reviewer', 'Non-admin refused: ' || q) from (values
  ('select admin_screen_home(pg_temp.id(''bob''))'), ('select admin_screen_activity(pg_temp.id(''bob''))'),
  ('select admin_screen_profile(pg_temp.id(''bob''))'), ('select admin_screen_bucket(pg_temp.id(''bob''))'),
  ('select admin_screen_album(pg_temp.id(''p2''))'),
  ('select admin_add_activity_item(gen_random_uuid(), pg_temp.id(''bob''), ''plan_sent'', pg_temp.id(''p1''))'),
  ('select admin_delete_activity_item(gen_random_uuid())'), ('select admin_set_activity_read(pg_temp.id(''bob''), true)'),
  ('select admin_set_user_interests(pg_temp.id(''bob''), ''{}'')'),
  ('select admin_set_bucket_item(pg_temp.id(''bob''), pg_temp.id(''e1''), true, pg_temp.id(''g1''))'),
  ('select admin_screen_plan(pg_temp.id(''p1''))'),
  ('select admin_screen_group(pg_temp.id(''g1''), pg_temp.id(''bob''))'),
  ('select admin_screen_album_viewer(pg_temp.id(''p2''), pg_temp.id(''bob''))'),
  ('select admin_set_rsvp(pg_temp.id(''cat''), pg_temp.id(''p1''), 1, ''going'')'),
  ('select admin_set_bucket_idea(pg_temp.id(''bob''), gen_random_uuid(), title => ''Kayak'')')) v(q);

-- Home
select pg_temp.as_user('adm');
select is(admin_screen_home(pg_temp.id('bob')) ->> 'display_name', 'Bob', 'Home names the user');
select is(admin_screen_home(pg_temp.id('bob')) #>> '{up_next,id}', pg_temp.id('p1')::text, 'Up next is the soonest plan the user is going to');
select is(admin_screen_home(pg_temp.id('bob')) #>> '{up_next,group_name}', 'Real Crew', 'Up next carries the group name');
select is(admin_screen_home(pg_temp.id('bob')) #>> '{up_next,image_url}', 'https://img.example/a.jpg', 'Up next carries the photo');
select is(admin_screen_home(pg_temp.id('bob')) #>> '{up_next,going_count}', '3', 'Going count');
select is(admin_screen_home(pg_temp.id('bob')) #>> '{up_next,awaiting_count}', '1', 'Awaiting count');
select is(jsonb_array_length(admin_screen_home(pg_temp.id('bob')) #> '{up_next,going}'), 3, 'Up to four faces are listed');
select is(admin_screen_home(pg_temp.id('bob')) #>> '{up_next,viewer_status}', 'going', 'The viewer''s own answer');
select is(admin_screen_home(pg_temp.id('bob')) ->> 'needs_input_count', '0', 'Bob voted and answered, so nothing needs him');
select is(jsonb_array_length(admin_screen_home(pg_temp.id('bob')) -> 'groups'), 1, 'The archived group is not listed');
select is(admin_screen_home(pg_temp.id('bob')) #>> '{groups,0,role}', 'owner', 'Role in the group');
select is(admin_screen_home(pg_temp.id('bob')) #>> '{groups,0,member_count}', '3', 'Member count excludes removed people');
select is(admin_screen_home(pg_temp.id('bob')) #>> '{groups,0,state}', 'vote_open', 'An open vote leads the group line');
select is(admin_screen_home(pg_temp.id('bob')) #>> '{groups,0,open_pick,title}', 'Saturday plan', 'Open pick title');
select is(admin_screen_home(pg_temp.id('bob')) #>> '{groups,0,next_plan,id}', pg_temp.id('p1')::text, 'Next plan in the group');
select is(jsonb_array_length(admin_screen_home(pg_temp.id('bob')) -> 'upcoming_plans'), 3, 'Upcoming: p1, p4 and the cancelled p5, but not the draft or the past plan');
select is(admin_screen_home(pg_temp.id('bob')) #>> '{upcoming_plans,0,id}', pg_temp.id('p1')::text, 'Soonest first');
select is(admin_screen_home(pg_temp.id('bob')) #>> '{upcoming_plans,2,state}', 'cancelled', 'Cancelled plans show as the Plans tab shows them');
-- Cat owes a vote and two answers
select is(admin_screen_home(pg_temp.id('cat')) ->> 'needs_input_count', '3', 'Cat owes a vote, a reconfirmation and an RSVP');
select is(admin_screen_home(pg_temp.id('cat')) #>> '{needs_input,0,kind}', 'vote', 'Votes come first');
select is(admin_screen_home(pg_temp.id('cat')) #>> '{needs_input,1,viewer_status}', 'needs_reconfirm', 'Reconfirm before awaiting');
select is(admin_screen_home(pg_temp.id('cat')) #>> '{needs_input,2,href}', '/plan/' || pg_temp.id('p1'), 'The row opens its plan');
select is(admin_screen_home(pg_temp.id('cat')) #>> '{needs_input,0,href}', '/pick/' || pg_temp.id('pk'), 'The vote row opens its pick');
select is(admin_screen_home(pg_temp.id('cat')) -> 'up_next', 'null'::jsonb, 'Cat said nothing, so there is no Up next');
select is(jsonb_array_length(admin_screen_home(pg_temp.id('cat')) -> 'groups'), 1, 'Cat''s archived group is hidden');
-- Dan was removed from the group but still holds an RSVP
select is(jsonb_array_length(admin_screen_home(pg_temp.id('dan')) -> 'groups'), 0, 'A removed member has no groups');
select is(admin_screen_home(pg_temp.id('dan')) #>> '{up_next,group_name}', 'No group', 'A plan outside the user''s groups shows No group');
select is(jsonb_array_length(admin_screen_home(pg_temp.id('dan')) -> 'open_picks'), 0, 'And sees no picks');
select is(admin_screen_home(pg_temp.id('fay')) -> 'up_next', 'null'::jsonb, 'A user with nothing has no Up next');
select is(admin_screen_home(pg_temp.id('fay')) -> 'groups', '[]'::jsonb, 'No groups');
select is(pg_temp.fails('select admin_screen_home(gen_random_uuid())'), 'P0002:user_not_found', 'Unknown user');
select is(pg_temp.fails('select admin_screen_home(null)'), 'P0002:user_not_found', 'Null user');
select ok(admin_screen_home(pg_temp.id('bob'))::text !~ 'SECRETNOTE', 'Plan notes are not returned');

-- Profile
select is(admin_screen_profile(pg_temp.id('bob')) ->> 'username', 'bobby_b', 'Username');
select is(admin_screen_profile(pg_temp.id('bob')) ->> 'city', 'Austin', 'City');
select is(admin_screen_profile(pg_temp.id('bob')) ->> 'age', '29', 'Age');
select is(admin_screen_profile(pg_temp.id('bob')) #>> '{interests,0,category}', 'brunch', 'Interests are listed in order');
select is(jsonb_array_length(admin_screen_profile(pg_temp.id('bob')) -> 'interests'), 2, 'Both interests');
select is(jsonb_array_length(admin_screen_profile(pg_temp.id('bob')) -> 'interest_vocabulary'), 17, 'The vocabulary comes with it');
select is(admin_screen_profile(pg_temp.id('bob')) #>> '{stats,plans_done}', '1', 'Confirmed attendance counts');
select is(admin_screen_profile(pg_temp.id('bob')) #>> '{stats,places_visited}', '1', 'Distinct places');
select is(admin_screen_profile(pg_temp.id('cat')) #>> '{stats,plans_done}', '0', 'Saying no does not count');
select is(admin_screen_profile(pg_temp.id('bob')) #>> '{stats,groups}', '1', 'Groups');
select is(admin_screen_profile(pg_temp.id('bob')) #>> '{stats,plans_organized}', '4', 'Organized plans exclude drafts');
select is(admin_screen_profile(pg_temp.id('bob')) -> 'level', '1'::jsonb, 'Uses the mobile level thresholds');
select is(admin_screen_profile(pg_temp.id('bob')) #>> '{bucket,group_items}', '2', 'Bucket count');
select is(admin_screen_profile(pg_temp.id('bob')) #>> '{bucket,personal_saves}', '1', 'Personal saves');
select ok(admin_screen_profile(pg_temp.id('bob'))::text !~ '4242', 'The budget value is not returned');
select ok(admin_screen_profile(pg_temp.id('bob'))::text !~ 'budget', 'No budget key either');
select is(pg_temp.fails('select admin_screen_profile(gen_random_uuid())'), 'P0002:user_not_found', 'Unknown user');

-- Bucket
select is(admin_screen_bucket(pg_temp.id('bob'), pg_temp.id('g1')) ->> 'scope', 'group', 'Group scope');
select is(admin_screen_bucket(pg_temp.id('bob'), pg_temp.id('g1')) #>> '{items,0,name}', 'Alpha Climb', 'Most wanted first');
select is(admin_screen_bucket(pg_temp.id('bob'), pg_temp.id('g1')) #>> '{items,0,want_count}', '2', 'Want count');
select is(jsonb_array_length(admin_screen_bucket(pg_temp.id('bob'), pg_temp.id('g1')) #> '{items,0,added_by}'), 2, 'Who added it');
select is(admin_screen_bucket(pg_temp.id('cat'), pg_temp.id('g1')) #>> '{items,1,wanted_by_user}', 'false', 'Whether this user wants it');
select is(admin_screen_bucket(pg_temp.id('bob'), pg_temp.id('g1')) ->> 'total_wants', '3', 'Total wants');
select is(admin_screen_bucket(pg_temp.id('dan'), pg_temp.id('g1')) ->> 'is_member', 'false', 'A removed member is not a member');
select is(admin_screen_bucket(pg_temp.id('dan'), pg_temp.id('g1')) -> 'items', '[]'::jsonb, 'And sees nothing');
select is(admin_screen_bucket(pg_temp.id('bob')) ->> 'scope', 'personal', 'Personal scope');
select is(admin_screen_bucket(pg_temp.id('bob')) ->> 'total_items', '2', 'Personal items span groups');
select is(admin_screen_bucket(pg_temp.id('bob')) #>> '{saved,0,name}', 'Gamma Show', 'Private saves are listed');
select is(pg_temp.fails('select admin_screen_bucket(pg_temp.id(''bob''), gen_random_uuid())'), 'P0002:group_not_found', 'Unknown group');
select is(pg_temp.fails('select admin_screen_bucket(gen_random_uuid())'), 'P0002:user_not_found', 'Unknown user');

-- Album
select is(admin_screen_album(pg_temp.id('p2')) #>> '{plan,group_name}', 'Real Crew', 'Album plan');
select is(admin_screen_album(pg_temp.id('p2')) #>> '{counts,items}', '2', 'Item count');
select is(admin_screen_album(pg_temp.id('p2')) #>> '{counts,photos}', '1', 'Photo count');
select is(admin_screen_album(pg_temp.id('p2')) #>> '{counts,reported_items}', '1', 'Reported items');
select is(admin_screen_album(pg_temp.id('p2')) #>> '{outing,organizer_status}', 'happened', 'Organizer status');
select is(admin_screen_album(pg_temp.id('p2')) #>> '{outing,attended_yes}', '1', 'Attendance is a count');
select is(admin_screen_album(pg_temp.id('p2')) #>> '{items,0,uploader_name}', 'Bob', 'Uploader name');
select is(admin_screen_album(pg_temp.id('p2')) #>> '{items,0,reports,0,display_name}', 'Cat', 'Who reported');
select is(admin_screen_album(pg_temp.id('p2')) #>> '{items,1,has_note}', 'true', 'Whether there is a note');
select ok(admin_screen_album(pg_temp.id('p2'))::text !~ 'SECRET', 'No note or caption text');
select ok(admin_screen_album(pg_temp.id('p2'))::text !~ 'x1.jpg', 'No storage path');
select is(admin_screen_album(pg_temp.id('p1')) #>> '{counts,items}', '0', 'An empty album');
select is(pg_temp.fails('select admin_screen_album(gen_random_uuid())'), 'P0002:plan_not_found', 'Unknown plan');

-- Add activity items
create temp table added (k text, id uuid);
grant select, insert on added to authenticated;
insert into added select 'sent', admin_add_activity_item(pg_temp.id('k1'), pg_temp.id('cat'), 'plan_sent', pg_temp.id('p1'));
insert into added select 'pick', admin_add_activity_item(pg_temp.id('k2'), pg_temp.id('cat'), 'pick_opened', null, null, pg_temp.id('pk'));
insert into added select 'again', admin_add_activity_item(pg_temp.id('k3'), pg_temp.id('cat'), 'plan_again', pg_temp.id('p2'), pg_temp.id('g1'), null, pg_temp.id('eve'));
insert into added select 'invite', admin_add_activity_item(pg_temp.id('k4'), pg_temp.id('eve'), 'group_invite', null, pg_temp.id('g1'));
insert into added select 'nudge', admin_add_activity_item(pg_temp.id('k5'), pg_temp.id('bob'), 'organizer_nudge', pg_temp.id('p1'));
select is((select count(*) from added), 5::bigint, 'Five items were added');
select is(admin_add_activity_item(pg_temp.id('k1'), pg_temp.id('cat'), 'plan_sent', pg_temp.id('p1')), (select id from added where k = 'sent'), 'The same key and payload returns the same id');
select is(pg_temp.q('select count(*) from activity_items where event_key like ''admin:%'''), '5'::text, 'The retry added nothing');
select is(pg_temp.fails('select admin_add_activity_item(pg_temp.id(''k1''), pg_temp.id(''cat''), ''plan_again'', pg_temp.id(''p1''))'), 'P0001:client_key_conflict', 'A reused key with another kind');
select is(pg_temp.fails('select admin_add_activity_item(pg_temp.id(''k1''), pg_temp.id(''eve''), ''plan_sent'', pg_temp.id(''p1''))'), 'P0001:client_key_conflict', 'A reused key for another person');
select is(pg_temp.fails('select admin_add_activity_item(null, pg_temp.id(''cat''), ''plan_sent'', pg_temp.id(''p1''))'), 'P0001:invalid_client_key', 'A key is required');
select is(pg_temp.fails('select admin_add_activity_item(gen_random_uuid(), pg_temp.id(''cat''), ''bogus'', pg_temp.id(''p1''))'), 'P0001:invalid_kind', 'Unknown kind');
select is(pg_temp.fails('select admin_add_activity_item(gen_random_uuid(), pg_temp.id(''cat''), ''plan_sent'', null, null, pg_temp.id(''pk''))'), 'P0001:invalid_target', 'A plan kind needs a plan, not a pick');
select is(pg_temp.fails('select admin_add_activity_item(gen_random_uuid(), pg_temp.id(''cat''), ''pick_opened'')'), 'P0001:invalid_target', 'A pick kind needs a pick');
select is(pg_temp.fails('select admin_add_activity_item(gen_random_uuid(), pg_temp.id(''cat''), ''group_invite'', pg_temp.id(''p1''))'), 'P0001:invalid_target', 'A group invite needs a group');
select is(pg_temp.fails('select admin_add_activity_item(gen_random_uuid(), pg_temp.id(''cat''), ''plan_sent'', pg_temp.id(''p1''), pg_temp.id(''g2''))'), 'P0001:invalid_target', 'A group that is not the plan''s group');
select is(pg_temp.fails('select admin_add_activity_item(gen_random_uuid(), gen_random_uuid(), ''plan_sent'', pg_temp.id(''p1''))'), 'P0002:user_not_found', 'Unknown recipient');
select is(pg_temp.fails('select admin_add_activity_item(gen_random_uuid(), pg_temp.id(''cat''), ''plan_sent'', pg_temp.id(''p1''), null, null, gen_random_uuid())'), 'P0002:user_not_found', 'Unknown actor');
select is(pg_temp.fails('select admin_add_activity_item(gen_random_uuid(), pg_temp.id(''cat''), ''plan_sent'', gen_random_uuid())'), 'P0002:plan_not_found', 'Unknown plan');
select is(pg_temp.fails('select admin_add_activity_item(gen_random_uuid(), pg_temp.id(''cat''), ''pick_opened'', null, null, gen_random_uuid())'), 'P0002:pick_not_found', 'Unknown pick');
select is(pg_temp.fails('select admin_add_activity_item(gen_random_uuid(), pg_temp.id(''cat''), ''group_invite'', null, gen_random_uuid())'), 'P0002:group_not_found', 'Unknown group');
select is(pg_temp.fails('select admin_add_activity_item(gen_random_uuid(), pg_temp.id(''cat''), ''plan_sent'', pg_temp.id(''p3''))'), 'P0001:target_not_visible', 'A draft the recipient cannot open');
select is(pg_temp.fails('select admin_add_activity_item(gen_random_uuid(), pg_temp.id(''fay''), ''plan_sent'', pg_temp.id(''p1''))'), 'P0001:target_not_visible', 'A plan the recipient is not invited to');
select is(pg_temp.fails('select admin_add_activity_item(gen_random_uuid(), pg_temp.id(''dan''), ''plan_sent'', pg_temp.id(''p1''))'), 'P0001:target_not_visible', 'A plan in a group the recipient was removed from');
select is(pg_temp.fails('select admin_add_activity_item(gen_random_uuid(), pg_temp.id(''fay''), ''pick_opened'', null, null, pg_temp.id(''pk''))'), 'P0001:target_not_visible', 'A pick in a group the recipient is not in');
select is(pg_temp.fails('select admin_add_activity_item(gen_random_uuid(), pg_temp.id(''dan''), ''group_invite'', null, pg_temp.id(''g1''))'), 'P0001:target_not_visible', 'A group the recipient was removed from');
select is(pg_temp.q('select count(*) from activity_items'), '5', 'Refusals left no rows behind');
select is(pg_temp.q('select count(*) from notification_log'), '0', 'No push was queued for any of it');
select is(pg_temp.q('select actor_id::text from activity_items where id = ''' || (select id from added where k = 'sent') || ''''), pg_temp.id('bob')::text, 'The actor defaults to the organizer');
select is(pg_temp.q('select actor_id::text from activity_items where id = ''' || (select id from added where k = 'again') || ''''), pg_temp.id('eve')::text, 'A named actor is kept');
select is(pg_temp.q('select actor_id is null from activity_items where id = ''' || (select id from added where k = 'nudge') || ''''), 'true', 'The actor is left out when it is the recipient');
select is(pg_temp.q('select category from activity_items where id = ''' || (select id from added where k = 'invite') || ''''), 'invites', 'Category comes from the app''s mapping');

-- Activity feed
select is(admin_screen_activity(pg_temp.id('cat')) ->> 'unread_count', '3', 'Unread count');
select is(admin_screen_activity(pg_temp.id('cat')) #>> '{counts,all}', '3', 'Counts per category: all');
select is(admin_screen_activity(pg_temp.id('cat')) #>> '{counts,invites}', '1', 'Counts per category: invites');
select is(admin_screen_activity(pg_temp.id('cat')) #>> '{counts,reminders}', '1', 'Counts per category: reminders');
select is(admin_screen_activity(pg_temp.id('cat')) #>> '{counts,updates}', '1', 'Counts per category: updates');
select is(jsonb_array_length(admin_screen_activity(pg_temp.id('cat')) -> 'items'), 3, 'Three items');
select is(jsonb_array_length(admin_screen_activity(pg_temp.id('cat'), 'invites') -> 'items'), 1, 'Filtered to invites');
select is(admin_screen_activity(pg_temp.id('cat'), 'invites') #>> '{items,0,kind}', 'plan_sent', 'It is the invitation');
select is(admin_screen_activity(pg_temp.id('cat'), 'invites') #>> '{items,0,subject}', 'Alpha Climb', 'Subject comes from the plan');
select is(admin_screen_activity(pg_temp.id('cat'), 'invites') #>> '{items,0,actor_name}', 'Bob', 'Actor display name');
select is(admin_screen_activity(pg_temp.id('cat'), 'invites') #>> '{items,0,group_name}', 'Real Crew', 'Group name');
select is(admin_screen_activity(pg_temp.id('cat'), 'invites') #>> '{items,0,my_status}', 'awaiting', 'The user''s own RSVP');
select is(admin_screen_activity(pg_temp.id('cat'), 'invites') #>> '{items,0,target_state}', 'sent', 'Target state');
select is(admin_screen_activity(pg_temp.id('cat'), 'invites') #>> '{items,0,available}', 'true', 'Available');
select is(admin_screen_activity(pg_temp.id('cat'), 'reminders') #>> '{items,0,kind}', 'plan_again', 'Plan again is a reminder');
select is(admin_screen_activity(pg_temp.id('cat'), 'reminders') #>> '{items,0,subject}', 'Beta Walk', 'Reminders read the plan name');
select is((select x ->> 'subject' from jsonb_array_elements(admin_screen_activity(pg_temp.id('cat')) -> 'items') x where x ->> 'kind' = 'pick_opened'), 'Saturday plan', 'A pick item reads the pick title');
select is((select x ->> 'my_status' from jsonb_array_elements(admin_screen_activity(pg_temp.id('cat')) -> 'items') x where x ->> 'kind' = 'pick_opened'), 'not_voted', 'Pick vote status');
select is(jsonb_array_length(admin_screen_activity(pg_temp.id('cat'), 'all', 2) -> 'items'), 2, 'Limit applies');
select is(admin_screen_activity(pg_temp.id('cat')) #>> '{items,0,id}', pg_temp.q('select id::text from activity_items where recipient_id = ''' || pg_temp.id('cat') || ''' order by created_at desc, id desc limit 1'), 'Newest first, ties by id like list_activity');
select is(pg_temp.fails('select admin_screen_activity(pg_temp.id(''cat''), ''updates'')'), '22023:invalid_filter', 'Only the app''s three filters');
select is(pg_temp.fails('select admin_screen_activity(gen_random_uuid())'), 'P0002:user_not_found', 'Unknown user');
-- An item whose target the user lost reads as unavailable, with the ids kept for the admin
reset role;
insert into activity_items (event_key, recipient_id, kind, category, plan_id, group_id)
  values ('test:gone', pg_temp.id('dan'), 'plan_sent', 'invites', pg_temp.id('p1'), pg_temp.id('g1'));
set local role authenticated;
select pg_temp.as_user('adm');
select is(admin_screen_activity(pg_temp.id('dan')) #>> '{items,0,available}', 'false', 'A lost target reads as no longer available');
select is(admin_screen_activity(pg_temp.id('dan')) #>> '{items,0,subject}', null, 'And leaks no subject');
select is(admin_screen_activity(pg_temp.id('dan')) #>> '{items,0,admin_target,plan_id}', pg_temp.id('p1')::text, 'The admin still sees the target id');
select is(admin_screen_activity(pg_temp.id('eve')) #>> '{items,0,group_name}', 'Real Crew', 'Group invites read the group name');
select is(admin_screen_activity(pg_temp.id('eve')) #>> '{items,0,available}', 'true', 'And are available to a member');

-- Read state and delete
select is(admin_set_activity_read(pg_temp.id('cat'), true), 3, 'Three items marked read');
select is(admin_screen_activity(pg_temp.id('cat')) ->> 'unread_count', '0', 'None unread');
select is(admin_set_activity_read(pg_temp.id('cat'), true), 0, 'Marking again changes nothing');
select is(admin_set_activity_read(pg_temp.id('cat'), false), 3, 'Marked unread again');
select is(admin_screen_activity(pg_temp.id('cat')) #>> '{unread_counts,invites}', '1', 'Unread per category');
select is(pg_temp.fails('select admin_set_activity_read(pg_temp.id(''cat''), null)'), 'P0001:invalid_read', 'Read must be true or false');
select is(pg_temp.fails('select admin_set_activity_read(gen_random_uuid(), true)'), 'P0002:user_not_found', 'Unknown user');
select admin_delete_activity_item((select id from added where k = 'again'));
select is(pg_temp.q('select count(*) from activity_items where recipient_id = ''' || pg_temp.id('cat') || ''''), '2', 'An item is deleted');
select is(pg_temp.fails('select admin_delete_activity_item(gen_random_uuid())'), 'P0002:activity_item_not_found', 'Unknown item');

-- Interests
select admin_set_user_interests(pg_temp.id('eve'), '{"coffee":"yes","hiking":"no","film":"maybe"}');
select is(pg_temp.q('select string_agg(category || '':'' || answer, '','' order by category) from interests where user_id = ''' || pg_temp.id('eve') || ''''), 'coffee:yes,film:maybe,hiking:no', 'Interests are replaced');
select admin_set_user_interests(pg_temp.id('eve'), '{"coffee":"no"}');
select is(pg_temp.q('select count(*) from interests where user_id = ''' || pg_temp.id('eve') || ''''), '1', 'A second call replaces the first');
select is(pg_temp.fails('select admin_set_user_interests(pg_temp.id(''eve''), ''{"surfing":"yes"}'')'), '22023:unknown_category', 'Vocabulary is enforced');
select is(pg_temp.fails('select admin_set_user_interests(pg_temp.id(''eve''), ''{"coffee":"love"}'')'), '22023:invalid_answer', 'Answers are enforced');
select is(pg_temp.fails('select admin_set_user_interests(pg_temp.id(''eve''), ''["coffee"]'')'), '22023:invalid_answers', 'An object is required');
select is(pg_temp.fails('select admin_set_user_interests(pg_temp.id(''eve''), null)'), '22023:invalid_answers', 'Null is refused');
select is(pg_temp.fails('select admin_set_user_interests(gen_random_uuid(), ''{}'')'), 'P0002:user_not_found', 'Unknown user');
select is(pg_temp.q('select count(*) from interests where user_id = ''' || pg_temp.id('eve') || ''''), '1', 'Failed calls left the interests alone');
select admin_set_user_interests(pg_temp.id('eve'), '{}');
select is(pg_temp.q('select count(*) from interests where user_id = ''' || pg_temp.id('eve') || ''''), '0', '{} clears them');

-- Bucket writes
select admin_set_bucket_item(pg_temp.id('eve'), pg_temp.id('e3'), true, pg_temp.id('g1'));
select admin_set_bucket_item(pg_temp.id('eve'), pg_temp.id('e3'), true, pg_temp.id('g1'));
select is(pg_temp.q('select count(*) from bucket_items where user_id = ''' || pg_temp.id('eve') || ''''), '1', 'Added once, and adding again changes nothing');
select is((select x #>> '{added_by,0,display_name}' from jsonb_array_elements(admin_screen_bucket(pg_temp.id('eve'), pg_temp.id('g1')) -> 'items') x where x ->> 'name' = 'Gamma Show'), 'Eve', 'The screen shows it');
select admin_set_bucket_item(pg_temp.id('eve'), pg_temp.id('e3'), false, pg_temp.id('g1'));
select admin_set_bucket_item(pg_temp.id('eve'), pg_temp.id('e3'), false, pg_temp.id('g1'));
select is(pg_temp.q('select count(*) from bucket_items where user_id = ''' || pg_temp.id('eve') || ''''), '0', 'Removed, and removing again is fine');
select is(pg_temp.fails('select admin_set_bucket_item(pg_temp.id(''eve''), pg_temp.id(''e4''), true, pg_temp.id(''g1''))'), 'P0002:experience_not_found', 'Only published experiences');
select is(pg_temp.fails('select admin_set_bucket_item(pg_temp.id(''eve''), gen_random_uuid(), true, pg_temp.id(''g1''))'), 'P0002:experience_not_found', 'Unknown experience');
select is(pg_temp.fails('select admin_set_bucket_item(pg_temp.id(''fay''), pg_temp.id(''e1''), true, pg_temp.id(''g1''))'), 'P0001:not_a_member', 'Only active members');
select is(pg_temp.fails('select admin_set_bucket_item(pg_temp.id(''dan''), pg_temp.id(''e1''), true, pg_temp.id(''g1''))'), 'P0001:not_a_member', 'A removed member is refused');
select is(pg_temp.fails('select admin_set_bucket_item(pg_temp.id(''eve''), pg_temp.id(''e1''), true)'), 'P0001:group_required', 'A group is required');
select is(pg_temp.fails('select admin_set_bucket_item(pg_temp.id(''eve''), pg_temp.id(''e1''), true, gen_random_uuid())'), 'P0002:group_not_found', 'Unknown group');
select is(pg_temp.fails('select admin_set_bucket_item(pg_temp.id(''eve''), pg_temp.id(''e1''), null, pg_temp.id(''g1''))'), 'P0001:invalid_wanted', 'wanted must be true or false');
select is(pg_temp.fails('select admin_set_bucket_item(gen_random_uuid(), pg_temp.id(''e1''), true, pg_temp.id(''g1''))'), 'P0002:user_not_found', 'Unknown user');
-- A removed listing is not revived by removing it
select admin_set_bucket_item(pg_temp.id('bob'), pg_temp.id('e2'), false, pg_temp.id('g1'));
select is(pg_temp.q('select count(*) from bucket_items where user_id = ''' || pg_temp.id('bob') || ''''), '1', 'Only the named row is removed');

-- Nothing else moved
reset role;
select is((select count(*) from notification_log), 0::bigint, 'The whole run queued no push');
select is((select count(*) from rsvps), 10::bigint, 'No RSVP changed');

-- Audit
select is((select count(*) from private.admin_content_log where entity = 'activity_item' and action = 'add'), 5::bigint, 'Each new item is logged once, retries are not');
select is((select count(*) from private.admin_content_log where entity = 'activity_item' and action = 'delete'), 1::bigint, 'Delete is logged');
select is((select count(*) from private.admin_content_log where action = 'set_activity_read'), 3::bigint, 'Read changes are logged');
select is((select count(*) from private.admin_content_log where action = 'set_interests'), 3::bigint, 'Interest changes are logged');
select is((select count(*) from private.admin_content_log where action = 'set_bucket_item'), 5::bigint, 'Bucket changes are logged');
select is((select count(distinct actor_id) from private.admin_content_log), 1::bigint, 'All by the admin');
select ok((select count(*) from private.admin_content_log where detail::text ~ '(SECRET|TOKENSECRET|4242|brunch|coffee|hiking)') = 0, 'No note, token, budget or interest in the log');
-- Viewer-specific previews and edits share the mobile rules.
set local role authenticated;
select pg_temp.as_user('adm');
select is(admin_screen_plan(pg_temp.id('p1')) ->> 'is_round', 'false', 'A legacy plan has no Maybe action');
select is(admin_screen_group(pg_temp.id('g1'), pg_temp.id('dan')) ->> 'is_member', 'false', 'Removed member cannot see the group hub');
select is(jsonb_array_length(admin_screen_group(pg_temp.id('g1'), pg_temp.id('eve')) -> 'upcoming'), 1, 'Group hub excludes plans this member was not invited to');
select is(admin_screen_album_viewer(pg_temp.id('p1'), pg_temp.id('bob')) ->> 'status', 'upcoming', 'Album opens after the plan ends');
select is(admin_screen_album_viewer(pg_temp.id('p2'), pg_temp.id('fay')) ->> 'status', 'unavailable', 'Album is unavailable to an outsider');
select is(admin_screen_album_viewer(pg_temp.id('p2'), pg_temp.id('bob')) ->> 'can_add', 'true', 'Only a live invitee who attended can add photos');
select is(admin_screen_album_viewer(pg_temp.id('p2'), pg_temp.id('cat')) ->> 'can_add', 'false', 'An invitee who did not attend cannot add photos');
select is(jsonb_array_length(admin_screen_album_viewer(pg_temp.id('p2'), pg_temp.id('cat')) #> '{album,items}'), 1, 'Album preview hides items the viewer reported');

select is(admin_set_rsvp(pg_temp.id('cat'), pg_temp.id('p1'), 1, 'maybe') #>> '{counts,maybe}', '1', 'Maybe works on a plan no round made (decision P3-1)');
select is(pg_temp.fails($$select admin_set_rsvp(pg_temp.id('cat'), pg_temp.id('p1'), 2, 'going')$$), 'P0001:stale_revision', 'RSVP uses the existing revision guard');
select is(pg_temp.fails($$select admin_set_rsvp(pg_temp.id('bob'), pg_temp.id('p1'), 1, 'cant_go')$$), 'P0001:organizer_cannot_decline', 'Organizer stays Going');
select is(pg_temp.fails($$select admin_set_rsvp(pg_temp.id('cat'), pg_temp.id('p2'), 1, 'cant_go')$$), 'P0001:answers_locked', 'Past plan cannot change');
select is(pg_temp.fails($$select admin_set_rsvp(pg_temp.id('fay'), pg_temp.id('p1'), 1, 'going')$$), '42501:not_invited', 'Editing never creates an RSVP');
select is(admin_set_rsvp(pg_temp.id('cat'), pg_temp.id('p1'), 1, 'cant_go') #>> '{counts,cant_go}', '1', 'Updates and returns the new tally');

select is(admin_set_bucket_idea(pg_temp.id('bob'), pg_temp.id('kayak-request'), title => 'Go kayaking', cost_cents => 2500) ->> 'title', 'Go kayaking', 'Admin adds a real personal idea');
select is(admin_set_bucket_idea(pg_temp.id('bob'), pg_temp.id('kayak-request'), title => 'Go kayaking', cost_cents => 2500) ->> 'id',
  admin_screen_bucket(pg_temp.id('bob')) #>> '{ideas,0,id}', 'Retry returns the same idea');
select is(jsonb_array_length(admin_screen_bucket(pg_temp.id('bob')) -> 'ideas'), 1, 'Retry leaves one idea');
select is(jsonb_array_length(admin_screen_bucket(pg_temp.id('cat')) -> 'ideas'), 0, 'Personal ideas stay in the selected list');
select is(admin_set_bucket_idea(pg_temp.id('bob'), gen_random_uuid(),
  idea_id => (admin_screen_bucket(pg_temp.id('bob')) #>> '{ideas,0,id}')::uuid,
  expected_version => 1, done => true) ->> 'version', '2', 'Completing an idea goes through the version check');
select is(pg_temp.fails($$select admin_set_bucket_idea(pg_temp.id('fay'), gen_random_uuid(), pg_temp.id('g1'), 'Outside idea')$$),
  '42501:not_a_member', 'An outsider cannot change the group list');
select is(admin_set_bucket_idea(pg_temp.id('cat'), gen_random_uuid(), pg_temp.id('g1'), 'Group idea') ->> 'title', 'Group idea', 'Group member can add a group idea');
select is(admin_screen_bucket(pg_temp.id('eve'), pg_temp.id('g1')) #>> '{ideas,0,title}', 'Group idea', 'Another group member sees the same shared idea');
select is(jsonb_array_length(admin_screen_bucket(pg_temp.id('dan'), pg_temp.id('g1')) -> 'ideas'), 0, 'A removed member sees no shared ideas');

reset role;
select is((select distinct actor_id from private.admin_content_log where action = 'set_rsvp'), pg_temp.id('adm'), 'RSVP edits record the actual administrator');
select ok(not has_function_privilege('authenticated', 'private.respond_v2_for(uuid,uuid,integer,text)', 'EXECUTE'), 'The shared actor-aware RSVP helper is private');

select * from finish();
rollback;
