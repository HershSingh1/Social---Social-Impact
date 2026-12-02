-- TEC-174 (N1): the Activity feed, quiet hours and the sender's quiet-hours skip.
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
-- A user's feed as kinds in order, newest first.
create function pg_temp.kinds(u text, f text default 'all') returns text language sql as $$
  select coalesce(string_agg(i ->> 'kind', ',' order by ord), '')
  from jsonb_array_elements(public.list_activity(f) -> 'items') with ordinality t(i, ord) $$;

insert into auth.users (id) select pg_temp.id(n) from unnest(array['maya','jordan','sam','riley','pat']) n;
update profiles p set display_name = initcap(n) from unnest(array['maya','jordan','sam','riley','pat']) n where p.id = pg_temp.id(n);
insert into groups (id, name, owner_id, client_key) values
  (pg_temp.id('g'), 'Crew', pg_temp.id('maya'), pg_temp.id('g')),
  (pg_temp.id('g2'), 'Other crew', pg_temp.id('pat'), pg_temp.id('g2'));
insert into group_members (group_id, user_id, role)
  select pg_temp.id('g'), pg_temp.id(n), case when n = 'maya' then 'owner' else 'member' end from unnest(array['maya','jordan','sam','riley']) n;
insert into group_members (group_id, user_id, role) values (pg_temp.id('g2'), pg_temp.id('pat'), 'owner');
insert into experiences (id, name, category, price_kind, timing_kind, source) values
  (pg_temp.id('clay'), 'Clay and conversation', 'Arts', 'exact', 'flexible', 'PLACEHOLDER: test'),
  (pg_temp.id('sketch'), 'Sketch and stroll', 'Arts', 'free', 'flexible', 'PLACEHOLDER: test');

-- Shape: clients cannot touch the table, only the two RPCs and the quiet-hours table are open to them.
select ok(not has_table_privilege('authenticated', 'public.activity_items', 'SELECT')
  and not has_table_privilege('authenticated', 'public.activity_items', 'INSERT')
  and not has_table_privilege('authenticated', 'public.activity_items', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.activity_items', 'DELETE')
  and not has_table_privilege('anon', 'public.activity_items', 'SELECT'), 'Clients have no direct access to the feed table');
select ok((select relrowsecurity from pg_class where oid = 'public.activity_items'::regclass), 'RLS is on');
select ok(exists (select 1 from pg_constraint where conname = 'activity_items_event_recipient' and contype = 'u'), 'One row per (event, recipient)');
select ok(has_function_privilege('authenticated', 'public.list_activity(text,jsonb,integer)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.list_activity(text,jsonb,integer)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.mark_activity_read(uuid[],boolean)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.mark_activity_read(uuid[],boolean)', 'EXECUTE'), 'Only signed-in clients can use the feed RPCs');
select ok(not has_function_privilege('authenticated', 'private.write_activity(text,text,uuid[],uuid,uuid,uuid,uuid,uuid)', 'EXECUTE'),
  'Clients cannot write feed rows');

-- Jordan turns off pick results (push only), then Maya sends a plan and opens a pick.
set local role authenticated;
select pg_temp.as_user('jordan');
select lives_ok($$select public.set_notification_pref('pick_result', false)$$, 'Jordan turns off pick results');
select pg_temp.as_user('maya');
select lives_ok($$select public.send_plan(pg_temp.id('plan'), pg_temp.id('g'), pg_temp.id('sketch'),
  pg_temp.day(4, '14:00'), pg_temp.day(4, '16:00'), 'Park entrance', null,
  array[pg_temp.id('jordan'), pg_temp.id('sam')])$$, 'Maya sends a plan to Jordan and Sam');
select lives_ok($$select public.create_pick(pg_temp.id('g'),
  jsonb_build_array(jsonb_build_object('experience_id', pg_temp.id('clay')), jsonb_build_object('experience_id', pg_temp.id('sketch'))),
  now() + interval '2 hours', null, pg_temp.id('pickA'))$$, 'Maya opens a pick');
reset role;
create function pg_temp.planid() returns uuid language sql as $f$select id from plans where client_key = md5('plan')::uuid$f$;
create function pg_temp.pickid() returns uuid language sql as $f$select id from picks where client_key = md5('pickA')::uuid$f$;
set local role authenticated;
reset role;

-- Everything above ran in one transaction, so every row has the same created_at. Space them out.
update activity_items set created_at = now() - interval '2 hours' where kind = 'plan_sent';
update activity_items set created_at = now() - interval '1 hour' where kind = 'pick_opened';

-- Who has what, and in which segment.
set local role authenticated;
select pg_temp.as_user('jordan');
select is(pg_temp.kinds('jordan'), 'pick_opened,plan_sent', 'Jordan sees the invitation and the new pick under All');
select is((select string_agg(i ->> 'kind', ',') from jsonb_array_elements(public.list_activity('invites') -> 'items') i), 'plan_sent',
  'Invites holds only the plan invitation');
select is((select jsonb_array_length(public.list_activity('reminders') -> 'items')), 0, 'Reminders is empty until a reminder exists');
select pg_temp.as_user('maya');
select is(pg_temp.kinds('maya'), '', 'The organizer is not told about her own plan or pick');
select pg_temp.as_user('pat');
select is(pg_temp.kinds('pat'), '', 'An outsider has an empty feed');
reset role;

-- The item carries what the screen needs, looked up at read time.
set local role authenticated;
select pg_temp.as_user('jordan');
create temp table jordan_plan_item as
  select i as item from jsonb_array_elements(public.list_activity('invites') -> 'items') i;
create temp table jordan_ids as
  select (i ->> 'id')::uuid as id from jsonb_array_elements(public.list_activity('all') -> 'items') i;
reset role;
select is((select item ->> 'subject' from jordan_plan_item), 'Sketch and stroll', 'The plan item names the activity');
select is((select item ->> 'actor_name' from jordan_plan_item), 'Maya', 'The plan item names the inviter');
select is((select item ->> 'group_name' from jordan_plan_item), 'Crew', 'The plan item names the group');
select is((select item ->> 'my_status' from jordan_plan_item), 'awaiting', 'The plan item shows the caller''s own reply');
select is((select item ->> 'available' from jordan_plan_item), 'true', 'The plan item is available');
select is((select item ->> 'time_zone' from jordan_plan_item), 'America/Chicago', 'The plan item carries the outing zone');
select is((select item ->> 'read_at' from jordan_plan_item), null, 'The item starts unread');

-- A preference turns off the push, not the feed row.
delete from notification_log where kind = 'pick_result';
select is(private.write_notifications('pick_result:x', 'pick_result', array[pg_temp.id('jordan'), pg_temp.id('sam')], null, pg_temp.pickid()),
  array[pg_temp.id('sam')], 'Jordan has no push row for pick results');
select is((select count(*) from activity_items where kind = 'pick_result' and recipient_id = pg_temp.id('jordan')), 1::bigint,
  'Jordan still has the feed row');
-- A retry of the same event never duplicates, in the feed or the outbox.
select is(private.write_notifications('pick_result:x', 'pick_result', array[pg_temp.id('jordan'), pg_temp.id('sam')], null, pg_temp.pickid()),
  '{}'::uuid[], 'The same event again writes no push row');
select is((select count(*) from activity_items where event_key = 'pick_result:x'), 2::bigint, 'The same event again writes no feed row');
select is(private.write_activity('pick_result:x', 'pick_result', array[pg_temp.id('jordan')], null, pg_temp.pickid()), 0,
  'write_activity reports zero new rows on a retry');

-- Reminders: the pick reminder and a nudge land under Reminders and All.
select private.write_notifications('pick_closing:x', 'pick_closing', array[pg_temp.id('jordan')], null, pg_temp.pickid());
select private.write_notifications('nudge:x', 'organizer_nudge', array[pg_temp.id('sam')], pg_temp.planid(), null);
set local role authenticated;
select pg_temp.as_user('jordan');
select is((select string_agg(i ->> 'kind', ',') from jsonb_array_elements(public.list_activity('reminders') -> 'items') i), 'pick_closing',
  'Reminders holds the closing reminder');
select is((select jsonb_array_length(public.list_activity('all') -> 'items')), 4, 'All holds every segment');
select is((select public.list_activity('all') ->> 'unread_count'), '4', 'Four unread');
select is((select (i ->> 'my_status') from jsonb_array_elements(public.list_activity('reminders') -> 'items') i), 'not_voted',
  'The closing reminder shows the caller has not voted');

-- Paging: stable sort, no overlap, no gaps, a cursor only while more remain.
reset role;
update activity_items set created_at = now() - interval '1 hour'
  where recipient_id = pg_temp.id('jordan') and kind in ('plan_sent', 'pick_opened'); -- two rows share a timestamp
set local role authenticated;
select pg_temp.as_user('jordan');
create temp table page1 as select public.list_activity('all', null, 3) as r;
create temp table page2 as select public.list_activity('all', (select r -> 'next_cursor' from page1), 3) as r;
select is((select jsonb_array_length(r -> 'items') from page1), 3, 'First page holds three');
select is((select jsonb_array_length(r -> 'items') from page2), 1, 'Second page holds the rest');
select is((select r -> 'next_cursor' from page2), 'null'::jsonb, 'No cursor after the last page');
select is((select count(distinct i ->> 'id') from (select jsonb_array_elements(r -> 'items') i from page1
  union all select jsonb_array_elements(r -> 'items') from page2) x), 4::bigint, 'The two pages cover four distinct rows');
select ok((select bool_and((a.i ->> 'created_at')::timestamptz > (b.i ->> 'created_at')::timestamptz
    or ((a.i ->> 'created_at')::timestamptz = (b.i ->> 'created_at')::timestamptz and (a.i ->> 'id')::uuid > (b.i ->> 'id')::uuid))
  from (select i from jsonb_array_elements((select r -> 'items' from page1)) i offset 2 limit 1) a,
       (select i from jsonb_array_elements((select r -> 'items' from page2)) i limit 1) b),
  'Order is created_at then id, descending, across the page boundary');
select throws_ok($$select public.list_activity('all', null, 0)$$, '22023', 'invalid_limit', 'Limit below 1 is rejected');
select throws_ok($$select public.list_activity('all', null, 51)$$, '22023', 'invalid_limit', 'Limit above 50 is rejected');
select throws_ok($$select public.list_activity('nope')$$, '22023', 'invalid_filter', 'Unknown filter is rejected');
select throws_ok($$select public.list_activity('all', '{"created_at":"junk","id":"x"}'::jsonb)$$, '22023', 'invalid_cursor', 'A garbled cursor is rejected');
select throws_ok($$select public.list_activity('all', '{}'::jsonb)$$, '22023', 'invalid_cursor', 'An empty cursor is rejected');

-- Reading: the caller's own rows only. Another person's ids do nothing.
select pg_temp.as_user('sam');
select is(public.mark_activity_read((select array_agg(id) from (select (i ->> 'id')::uuid as id from jsonb_array_elements(public.list_activity('all') -> 'items') i) s)), 4,
  'Sam marks his four items read');
select pg_temp.as_user('pat');
select is(public.mark_activity_read(array(select id from jordan_ids)), 0,
  'Substituting another person''s ids marks nothing');
select pg_temp.as_user('jordan');
select is((select public.list_activity('all') ->> 'unread_count'), '4', 'Jordan''s items are still unread');
select throws_ok($$select public.mark_activity_read(null)$$, '22023', 'invalid_ids', 'No ids and no mark_all is rejected');
select throws_ok($$select public.mark_activity_read('{}'::uuid[])$$, '22023', 'invalid_ids', 'An empty list is rejected');
select is(public.mark_activity_read(array[(select (item ->> 'id')::uuid from jordan_plan_item)]), 1, 'Jordan marks one item read');
select is(public.mark_activity_read(array[(select (item ->> 'id')::uuid from jordan_plan_item)]), 0, 'Marking it again changes nothing');
select is((select public.list_activity('all') ->> 'unread_count'), '3', 'Three unread now');

-- Answering settles the items that asked: Jordan goes, so the pick and the nudge style items stay but the invite is read.
select pg_temp.as_user('sam');
select lives_ok($$select public.respond(pg_temp.planid(), 1, 'going')$$, 'Sam accepts');
select is((select i ->> 'my_status' from jsonb_array_elements(public.list_activity('invites') -> 'items') i), 'going',
  'The feed shows the new answer');
select is((select count(*) from jsonb_array_elements(public.list_activity('all') -> 'items') i where i ->> 'read_at' is null
  and i ->> 'kind' in ('plan_sent', 'organizer_nudge')), 0::bigint, 'Answering settles the invitation and the nudge');
select pg_temp.as_user('jordan');
select lives_ok($$select public.cast_vote((select id from pick_options where pick_id = pg_temp.pickid() and position = 1), 'yes')$$, 'Jordan votes on one option');
select is((select count(*) from jsonb_array_elements(public.list_activity('all') -> 'items') i where i ->> 'kind' in ('pick_opened', 'pick_closing') and i ->> 'read_at' is null),
  2::bigint, 'A partial ballot leaves the pick items unread');
select lives_ok($$select public.cast_vote((select id from pick_options where pick_id = pg_temp.pickid() and position = 2), 'no')$$, 'Jordan finishes the ballot');
select is((select count(*) from jsonb_array_elements(public.list_activity('all') -> 'items') i where i ->> 'kind' in ('pick_opened', 'pick_closing') and i ->> 'read_at' is null),
  0::bigint, 'A complete ballot settles the pick items');
select is((select i ->> 'my_status' from jsonb_array_elements(public.list_activity('reminders') -> 'items') i), 'voted', 'The reminder shows the vote');
select is(public.mark_activity_read(null, true), 1, 'Mark all reads what is left');
select is((select public.list_activity('all') ->> 'unread_count'), '0', 'Nothing is unread');

-- Removed and blocked members: the row stays, the target does not leak.
reset role;
set local role authenticated;
select pg_temp.as_user('maya');
select lives_ok($$select public.remove_member(pg_temp.id('g'), pg_temp.id('sam'))$$, 'Maya removes Sam');
select pg_temp.as_user('sam');
create temp table sam_after as select i as item from jsonb_array_elements(public.list_activity('all') -> 'items') i;
select is((select count(*) from sam_after), 4::bigint, 'Sam''s feed keeps all four rows');
select is((select count(*) from sam_after where item ->> 'available' = 'false'), 4::bigint, 'Every row is marked no longer available');
select is((select count(*) from sam_after where item ?| array['plan_id', 'pick_id', 'group_id', 'round_id', 'subject', 'group_name', 'actor_name', 'at_time', 'my_status']),
  0::bigint, 'An unavailable row leaks no target id, name or time');
select is((select count(*) from sam_after where item ?& array['id', 'kind', 'category', 'created_at', 'read_at']), 4::bigint,
  'It still has what the app needs to show and clear it');
select lives_ok($$select public.mark_activity_read(null, true)$$, 'A removed member can still clear the feed');
select pg_temp.as_user('maya');
select lives_ok($$select public.allow_back(pg_temp.id('g'), pg_temp.id('sam'))$$, 'Maya allows Sam back');
select pg_temp.as_user('sam');
select is((select count(*) from jsonb_array_elements(public.list_activity('all') -> 'items') i where i ->> 'available' = 'true'), 0::bigint,
  'Allowed back but not rejoined: still unavailable');

-- A member who leaves loses the pick and group targets too.
select pg_temp.as_user('jordan');
select is((select count(*) from jsonb_array_elements(public.list_activity('all') -> 'items') i where i ->> 'available' = 'true'), 4::bigint, 'Jordan still has all four');
select lives_ok($$select public.leave_group(pg_temp.id('g'))$$, 'Jordan leaves the group');
select is((select count(*) from jsonb_array_elements(public.list_activity('all') -> 'items') i where i ->> 'available' = 'true'), 0::bigint,
  'After leaving, none of the four open');

-- Cross-group substitution: a feed row pointing at another group's pick or plan never opens for Riley.
reset role;
insert into picks (id, group_id, organizer_id, client_key, title, deadline)
  values (pg_temp.id('pick2'), pg_temp.id('g2'), pg_temp.id('pat'), pg_temp.id('pick2'), 'Secret plans', now() + interval '1 day');
insert into plans (id, group_id, organizer_id, experience_name, experience_category, state, current_revision, client_key)
  values (pg_temp.id('plan2'), pg_temp.id('g2'), pg_temp.id('pat'), 'Secret outing', 'Arts', 'sent', 1, pg_temp.id('plan2'));
insert into plan_revisions (plan_id, revision, start_at, end_at, meeting_point, price_snapshot, booking_required)
  values (pg_temp.id('plan2'), 1, now() + interval '3 days', now() + interval '3 days 2 hours', 'Hidden', '{}', false);
select private.write_activity('forged:pick', 'pick_opened', array[pg_temp.id('riley')], null, pg_temp.id('pick2'));
select private.write_activity('forged:plan', 'plan_sent', array[pg_temp.id('riley')], pg_temp.id('plan2'));
select private.write_activity('forged:group', 'group_invite', array[pg_temp.id('riley')], null, null, null, pg_temp.id('g2'));
set local role authenticated;
select pg_temp.as_user('riley');
select is((select count(*) from jsonb_array_elements(public.list_activity('all') -> 'items') i where i ->> 'kind' in ('pick_opened','plan_sent','group_invite')
  and i ->> 'available' = 'false' and not i ? 'subject'), 3::bigint,
  'Rows aimed at another group''s pick, plan or group come back unavailable and empty');
select is((select count(*) from jsonb_array_elements(public.list_activity('all') -> 'items') i where i::text like '%Secret%' or i::text like '%Hidden%'),
  0::bigint, 'No title or place from the other group appears');

-- A plan the caller was never invited to, in a group they belong to, is also closed.
reset role;
insert into plans (id, group_id, organizer_id, experience_name, experience_category, state, current_revision, client_key)
  values (pg_temp.id('plan3'), pg_temp.id('g'), pg_temp.id('maya'), 'Private surprise', 'Arts', 'sent', 1, pg_temp.id('plan3'));
insert into plan_revisions (plan_id, revision, start_at, end_at, meeting_point, price_snapshot, booking_required)
  values (pg_temp.id('plan3'), 1, now() + interval '3 days', now() + interval '3 days 2 hours', 'Roof', '{}', false);
select private.write_activity('forged:plan3', 'plan_sent', array[pg_temp.id('riley')], pg_temp.id('plan3'));
set local role authenticated;
select pg_temp.as_user('riley');
select is((select count(*) from jsonb_array_elements(public.list_activity('all') -> 'items') i where i::text like '%Private surprise%'), 0::bigint,
  'A plan the caller is not invited to does not open, even inside the group');

-- Quiet hours: saving, validation, privacy.
select throws_ok($$select public.set_quiet_hours(true, '22:00', '22:00', 'America/Chicago')$$, '22023', 'empty_window', 'An empty window is rejected');
select throws_ok($$select public.set_quiet_hours(true, '22:00', '08:00', 'Mars/Olympus')$$, '22023', 'invalid_time_zone', 'An unknown zone is rejected');
select throws_ok($$select public.set_quiet_hours(null, '22:00', '08:00', 'America/Chicago')$$, '22023', 'invalid_window', 'A missing flag is rejected');
select throws_ok($$select public.set_quiet_hours(true, '22:00', '08:00', null)$$, '22023', 'invalid_time_zone', 'A missing zone is rejected');
select lives_ok($$select public.set_quiet_hours(true, '22:00', '08:00', 'America/Chicago')$$, 'Riley sets 10 PM to 8 AM');
select lives_ok($$select public.set_quiet_hours(false, '23:00', '07:30', 'America/New_York')$$, 'Riley turns it off with new times');
select is((select enabled::text || '|' || start_time::text || '|' || end_time::text || '|' || time_zone from quiet_hours), 'false|23:00:00|07:30:00|America/New_York',
  'Turning it off keeps the times and zone');
select is((select count(*) from quiet_hours), 1::bigint, 'Riley sees only her own window');
select pg_temp.as_user('maya');
select is((select count(*) from quiet_hours), 0::bigint, 'Another person cannot read it');
select throws_ok($$insert into quiet_hours values (public.require_profile(), true, '22:00', '08:00', 'UTC')$$, '42501', null, 'A client cannot write the table');
reset role;

-- The window follows the wall clock in the person's zone: across midnight, and across daylight saving.
select lives_ok($$insert into quiet_hours (user_id, enabled, start_time, end_time, time_zone) values
  (pg_temp.id('maya'), true, '22:00', '08:00', 'America/Chicago'),
  (pg_temp.id('pat'), true, '01:30', '03:30', 'America/Chicago')$$, 'Windows saved for the clock tests');
select is(private.in_quiet_hours(pg_temp.id('maya'), '2026-12-05 04:30+00'), true, '10:30 PM Chicago is inside 10 PM to 8 AM');
select is(private.in_quiet_hours(pg_temp.id('maya'), '2026-12-05 07:00+00'), true, '1 AM Chicago is inside, after midnight');
select is(private.in_quiet_hours(pg_temp.id('maya'), '2026-12-05 13:59+00'), true, '7:59 AM Chicago is still inside');
select is(private.in_quiet_hours(pg_temp.id('maya'), '2026-12-05 14:00+00'), false, '8:00 AM Chicago is outside');
select is(private.in_quiet_hours(pg_temp.id('maya'), '2026-12-05 03:59+00'), false, '9:59 PM Chicago is outside');
select is(private.in_quiet_hours(pg_temp.id('maya'), '2026-07-05 03:30+00'), true, 'Summer: 10:30 PM CDT is inside (zone, not a fixed offset)');
select is(private.in_quiet_hours(pg_temp.id('maya'), '2026-07-05 02:59+00'), false, 'Summer: 9:59 PM CDT is outside');
select is(private.in_quiet_hours(pg_temp.id('pat'), '2026-03-08 07:29+00'), false, 'Spring forward: 1:29 AM CST is before 1:30');
select is(private.in_quiet_hours(pg_temp.id('pat'), '2026-03-08 07:59+00'), true, 'Spring forward: 1:59 AM CST is inside');
select is(private.in_quiet_hours(pg_temp.id('pat'), '2026-03-08 08:29+00'), true, 'Spring forward: 3:29 AM CDT is inside (2 AM never happened)');
select is(private.in_quiet_hours(pg_temp.id('pat'), '2026-03-08 08:30+00'), false, 'Spring forward: 3:30 AM CDT is outside');
select is(private.in_quiet_hours(pg_temp.id('pat'), '2026-11-01 06:30+00'), true, 'Fall back: the first 1:30 AM CDT is inside');
select is(private.in_quiet_hours(pg_temp.id('pat'), '2026-11-01 07:30+00'), true, 'Fall back: the repeated 1:30 AM CST is inside too');
select is(private.in_quiet_hours(pg_temp.id('pat'), '2026-11-01 09:30+00'), false, 'Fall back: 3:30 AM CST is outside');
select is(private.in_quiet_hours(pg_temp.id('sam'), '2026-12-05 04:30+00'), false, 'No row means never quiet');
select is(private.in_quiet_hours(pg_temp.id('riley'), '2026-12-05 04:30+00'), false, 'A disabled window means never quiet');

-- The sender: quiet hours hold the push, the feed row is already there, the push goes out when the window closes.
delete from notification_log;
delete from activity_items;
delete from quiet_hours;
update picks set state = 'open', closed_at = null where id = pg_temp.pickid();
insert into push_tokens (user_id, token, platform) values
  (pg_temp.id('jordan'), 'ExponentPushToken[j]', 'ios'), (pg_temp.id('riley'), 'ExponentPushToken[r]', 'ios');
-- Riley's window is open right now, in UTC: an hour either side of the current wall clock (may cross midnight).
insert into quiet_hours (user_id, enabled, start_time, end_time, time_zone) values
  (pg_temp.id('riley'), true, ((now() at time zone 'UTC') - interval '1 hour')::time, ((now() at time zone 'UTC') + interval '1 hour')::time, 'UTC');
select is(private.in_quiet_hours(pg_temp.id('riley')), true, 'Riley is in quiet hours right now');
select private.write_notifications('pick_opened:q', 'pick_opened', array[pg_temp.id('jordan'), pg_temp.id('riley')], null, pg_temp.pickid());
select is((select count(*) from activity_items where event_key = 'pick_opened:q'), 2::bigint, 'Both people have the feed row');
select is((select count(*) from notification_log where event_key = 'pick_opened:q'), 2::bigint, 'Both have an outbox row');
create temp table claim1 as select * from public.claim_notifications(100);
select is((select array_agg(user_id) from claim1), array[pg_temp.id('jordan')], 'Only Jordan''s push is claimed; Riley''s waits');
select is((select sent_at is null and claimed_at is null from notification_log where user_id = pg_temp.id('riley')), true,
  'Riley''s outbox row is untouched: not sent, not leased');
select is((select count(*) from activity_items where recipient_id = pg_temp.id('riley')), 1::bigint, 'Riley''s feed row is still there');
select lives_ok($$select private.invoke_notify()$$, 'The wake-up job still runs with a window open');
update quiet_hours set enabled = false where user_id = pg_temp.id('riley');
select is((select array_agg(user_id) from public.claim_notifications(100)), array[pg_temp.id('riley')], 'When the window closes Riley''s push goes out');

-- A one-hour pick reminder held back by quiet hours is moot once the deadline passes: settled, not sent late.
select private.write_notifications('pick_closing:q', 'pick_closing', array[pg_temp.id('jordan')], null, pg_temp.pickid());
update picks set deadline = now() - interval '1 minute' where id = pg_temp.pickid();
select is((select count(*) from public.claim_notifications(100) where kind = 'pick_closing'), 0::bigint, 'A reminder past its deadline is not sent');
select is((select sent_at is not null from notification_log where event_key = 'pick_closing:q'), true, 'It is settled, not retried forever');
select is((select count(*) from activity_items where event_key = 'pick_closing:q'), 1::bigint, 'The feed keeps it');

select * from finish();
rollback;
