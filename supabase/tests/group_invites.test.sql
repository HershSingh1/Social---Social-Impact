begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();
create function pg_temp.id(text) returns uuid language sql immutable as 'select md5($1)::uuid';
create function pg_temp.as_user(u text, anon boolean default false) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.id(u)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(u), 'is_anonymous', anon)::text, true) $$;

insert into auth.users (id) select pg_temp.id(n) from unnest(array['owner','member','outsider','sam','priya','alex','lee','blocked','stranger','boss2']) n;
update profiles set display_name = initcap(replace(id::text, '-', '')) ;
update profiles set display_name = n.name from (values (pg_temp.id('sam'), 'Sam Patel'), (pg_temp.id('priya'), 'Priya Nair')) n(id, name)
  where profiles.id = n.id;
insert into groups (id, name, owner_id, client_key) values (pg_temp.id('g'), 'Friday Crew', pg_temp.id('owner'), pg_temp.id('g-key'));
insert into group_members (group_id, user_id, role, blocked, removed_at) values
  (pg_temp.id('g'), pg_temp.id('owner'), 'owner', false, null),
  (pg_temp.id('g'), pg_temp.id('member'), 'member', false, null),
  (pg_temp.id('g'), pg_temp.id('blocked'), 'member', true, now());
insert into join_codes (code, group_id, expires_at) values ('AAA234', pg_temp.id('g'), now() + interval '14 days');
-- A second group: owner shares it with Sam, Priya, Alex and Lee, so the owner may see and invite them. 'stranger' shares nothing.
-- boss2 owns it, owner and member of g are also in it, and it will hold invites of its own for cross-group checks.
insert into groups (id, name, owner_id, client_key) values (pg_temp.id('h'), 'Sunday Crew', pg_temp.id('boss2'), pg_temp.id('h-key'));
insert into group_members (group_id, user_id, role) select pg_temp.id('h'), pg_temp.id(n), case when n = 'boss2' then 'owner' else 'member' end
  from unnest(array['boss2','owner','sam','priya','alex','lee','member']) n;

select has_function('public', 'invite_to_group', array['uuid', 'uuid', 'uuid'], 'invite_to_group exists');
select has_function('public', 'remind_recipients', array['uuid', 'text', 'uuid[]', 'boolean', 'uuid'], 'remind_recipients exists');
select ok((select relrowsecurity from pg_class where oid = 'public.group_invites'::regclass), 'group_invites has RLS');
select ok((select relrowsecurity from pg_class where oid = 'private.remind_requests'::regclass), 'remind_requests has RLS');
select is((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('invite_to_group', 'remind_recipients', 'revoke_group_invite', 'decline_group_invite', 'list_group_invites')
    and (p.prosecdef is false or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))), 0::bigint, 'every new function is security definer with a fixed search_path');

-- Inviting
set local role authenticated;
select pg_temp.as_user('owner');
select lives_ok($$select public.invite_to_group(pg_temp.id('g'), pg_temp.id('sam'), pg_temp.id('k-sam'))$$, 'Owner invites Sam');
select is((select public.invite_to_group(pg_temp.id('g'), pg_temp.id('sam'), pg_temp.id('k-sam')) ->> 'status'), 'pending', 'Retry with the same key returns the same invite');
select is((select public.invite_to_group(pg_temp.id('g'), pg_temp.id('sam'), pg_temp.id('k-sam-2')) ->> 'status'), 'pending', 'A second key for a pending person returns the pending invite');
select lives_ok($$select public.invite_to_group(pg_temp.id('g'), pg_temp.id('priya'), pg_temp.id('k-priya'))$$, 'Owner invites Priya');
select lives_ok($$select public.invite_to_group(pg_temp.id('g'), pg_temp.id('alex'), pg_temp.id('k-alex'))$$, 'Owner invites Alex');
select lives_ok($$select public.invite_to_group(pg_temp.id('g'), pg_temp.id('lee'), pg_temp.id('k-lee'))$$, 'Owner invites Lee');
select throws_ok($$select public.invite_to_group(pg_temp.id('g'), pg_temp.id('owner'), pg_temp.id('k-self'))$$, 'P0001', 'cannot_invite_self', 'No self invite');
select throws_ok($$select public.invite_to_group(pg_temp.id('g'), pg_temp.id('member'), pg_temp.id('k-mem'))$$, 'P0001', 'already_member', 'No invite for a member');
select throws_ok($$select public.invite_to_group(pg_temp.id('g'), pg_temp.id('blocked'), pg_temp.id('k-blk'))$$, 'P0001', 'recipient_blocked', 'No invite for someone removed from the group');
select throws_ok($$select public.invite_to_group(pg_temp.id('g'), pg_temp.id('lee'), pg_temp.id('k-sam'))$$, 'P0001', 'client_key_reused', 'A key cannot be reused for another person');
reset role;
select is((select count(*) from group_invites where group_id = pg_temp.id('g') and recipient_id = pg_temp.id('sam')), 1::bigint, 'Sam has exactly one invite row');
select is((select count(*) from group_invites where status = 'pending'), 4::bigint, 'Four pending invites');

set local role authenticated;
select pg_temp.as_user('outsider');
select throws_ok($$select public.invite_to_group(pg_temp.id('g'), pg_temp.id('sam'), pg_temp.id('k-out'))$$, '42501', 'not_member', 'A non-member cannot invite');
select is((select count(*) from public.list_group_invites(pg_temp.id('g'))), 0::bigint, 'A non-member sees no invites');
select is((select count(*) from public.group_invites), 0::bigint, 'A non-member cannot read invite rows');
select pg_temp.as_user('sam');
select is((select count(*) from public.group_invites), 1::bigint, 'Sam sees only their own invite');
select is((select count(*) from public.list_group_invites(pg_temp.id('g'))), 0::bigint, 'Sam is not a member, so no lobby list');
select pg_temp.as_user('member');
select is((select array_agg(display_name order by display_name) filter (where display_name in ('Sam Patel', 'Priya Nair')) from public.list_group_invites(pg_temp.id('g'))),
  array['Priya Nair', 'Sam Patel'], 'A member sees pending names for the lobby');
select is((select count(*) from public.list_group_invites(pg_temp.id('g')) where can_remind), 0::bigint, 'A member did not send these, so cannot remind them');
select is((select public.remind_recipients(pg_temp.id('g'), 'group_invite', array[pg_temp.id('sam')], false, pg_temp.id('r0'))),
  '{"sent_count": 0, "skipped_count": 1}'::jsonb, 'A member cannot remind an invite they did not send: skipped');
reset role;
select is((select last_reminded_at from group_invites where recipient_id = pg_temp.id('sam')), null, 'Nothing was recorded for that skipped reminder');

-- Remind one
set local role authenticated;
select pg_temp.as_user('owner');
select is((select count(*) from public.list_group_invites(pg_temp.id('g')) where can_remind), 4::bigint, 'The owner can remind all four');
select is((select public.remind_recipients(pg_temp.id('g'), 'group_invite', array[pg_temp.id('sam')], false, pg_temp.id('r1'))),
  '{"sent_count": 1, "skipped_count": 0}'::jsonb, 'Remind Sam reminds one person');
reset role;
select is((select count(*) from group_invites where last_reminded_at is not null), 1::bigint, 'Only Sam''s invite was touched');
select is((select remind_count from group_invites where recipient_id = pg_temp.id('sam')), 1, 'Sam''s count is 1');
set local role authenticated;
select pg_temp.as_user('owner');
select is((select public.remind_recipients(pg_temp.id('g'), 'group_invite', array[pg_temp.id('sam')], false, pg_temp.id('r1'))),
  '{"sent_count": 1, "skipped_count": 0}'::jsonb, 'A retry with the same key returns the first answer');
select is((select public.remind_recipients(pg_temp.id('g'), 'group_invite', array[pg_temp.id('sam')], false, pg_temp.id('r2'))),
  '{"sent_count": 0, "skipped_count": 1}'::jsonb, 'A new tap within 24 hours is rate limited and skipped');
reset role;
select is((select remind_count from group_invites where recipient_id = pg_temp.id('sam')), 1, 'Neither the retry nor the new tap reminded Sam again');

-- Answered invites cannot be reminded
set local role authenticated;
select pg_temp.as_user('priya');
select lives_ok($$select public.decline_group_invite((select id from public.group_invites where recipient_id = pg_temp.id('priya')))$$, 'Priya declines');
select pg_temp.as_user('alex');
select is((select public.join_group('AAA234') ->> 'ok'), 'true', 'Alex joins with the code');
select pg_temp.as_user('owner');
select lives_ok($$select public.revoke_group_invite((select id from public.group_invites where recipient_id = pg_temp.id('lee')))$$, 'Owner revokes Lee''s invite');
select lives_ok($$select public.revoke_group_invite((select id from public.group_invites where recipient_id = pg_temp.id('lee')))$$, 'Revoking twice is harmless');
reset role;
select is((select status from group_invites where recipient_id = pg_temp.id('alex')), 'accepted', 'Joining accepted Alex''s invite');
select is((select status from group_invites where recipient_id = pg_temp.id('priya')), 'declined', 'Declined');
select is((select status from group_invites where recipient_id = pg_temp.id('lee')), 'revoked', 'Revoked');

set local role authenticated;
select pg_temp.as_user('owner');
select is((select public.remind_recipients(pg_temp.id('g'), 'group_invite',
    array[pg_temp.id('priya'), pg_temp.id('alex'), pg_temp.id('lee'), pg_temp.id('outsider')], false, pg_temp.id('r3'))),
  '{"sent_count": 0, "skipped_count": 4}'::jsonb, 'Declined, accepted, revoked and never-invited people cannot be reminded');
select throws_ok($$select public.revoke_group_invite((select id from public.group_invites where recipient_id = pg_temp.id('alex')))$$, 'P0001', 'invite_not_pending', 'An accepted invite cannot be revoked');
select is((select count(*) from public.list_group_invites(pg_temp.id('g'))), 1::bigint, 'The lobby lists only Sam now');
reset role;
select is((select count(*) from group_invites where recipient_id in (pg_temp.id('priya'), pg_temp.id('alex'), pg_temp.id('lee')) and last_reminded_at is not null),
  0::bigint, 'No answered invite was touched');

-- Declined people can be invited again
set local role authenticated;
select pg_temp.as_user('owner');
select lives_ok($$select public.invite_to_group(pg_temp.id('g'), pg_temp.id('priya'), pg_temp.id('k-priya-2'))$$, 'A declined person can be invited again');
select is((select public.remind_recipients(pg_temp.id('g'), 'group_invite', null, true, pg_temp.id('r4'))),
  '{"sent_count": 1, "skipped_count": 1}'::jsonb, 'Remind all returns the actual count: Priya reminded, Sam rate limited');
select is((select public.remind_recipients(pg_temp.id('g'), 'group_invite', null, true, pg_temp.id('r4'))),
  '{"sent_count": 1, "skipped_count": 1}'::jsonb, 'Retrying Remind all does not remind again');
select throws_ok($$select public.remind_recipients(pg_temp.id('g'), 'group_invite', null, false, pg_temp.id('r5'))$$, '22023', 'invalid_recipients', 'Name people or pass all_pending');
select throws_ok($$select public.remind_recipients(pg_temp.id('g'), 'group_invite', array[pg_temp.id('sam')], true, pg_temp.id('r5'))$$, '22023', 'invalid_recipients', 'Not both');
select throws_ok($$select public.remind_recipients(pg_temp.id('g'), 'plan', null, true, pg_temp.id('r5'))$$, 'P0001', 'unsupported_kind', 'Only group invites for now');
reset role;
select is((select remind_count from group_invites where recipient_id = pg_temp.id('priya') and status = 'pending'), 1, 'Priya''s new invite was reminded once');

-- Access
set local role authenticated;
select pg_temp.as_user('outsider');
select throws_ok($$select public.remind_recipients(pg_temp.id('g'), 'group_invite', null, true, pg_temp.id('r6'))$$, '42501', 'not_member', 'A non-member cannot remind');
select throws_ok($$select public.revoke_group_invite((select id from public.group_invites limit 1))$$, 'P0001', 'invite_not_found', 'A stranger cannot revoke');
select pg_temp.as_user('anon-user', true);
select throws_ok($$select public.remind_recipients(pg_temp.id('g'), 'group_invite', null, true, pg_temp.id('r7'))$$, '28000', 'not_authenticated', 'Anonymous callers are refused');
select throws_ok($$insert into public.group_invites (group_id, recipient_id, inviter_id, client_key) values (pg_temp.id('g'), pg_temp.id('lee'), pg_temp.id('owner'), gen_random_uuid())$$,
  '42501', null, 'Clients cannot write the table directly');
reset role;

-- Only people the caller already knows can be invited; a guessed id learns nothing
set local role authenticated;
select pg_temp.as_user('owner');
select throws_ok($$select public.invite_to_group(pg_temp.id('g'), pg_temp.id('stranger'), pg_temp.id('k-str'))$$, 'P0001', 'recipient_not_found', 'A person the caller cannot see cannot be invited');
select throws_ok($$select public.invite_to_group(pg_temp.id('g'), gen_random_uuid(), pg_temp.id('k-rnd'))$$, 'P0001', 'recipient_not_found', 'A made-up id gives the same answer');
select throws_ok($$select public.invite_to_group(pg_temp.id('g'), null, pg_temp.id('k-null'))$$, '22023', 'invalid_request', 'A missing recipient is refused');
reset role;

-- Conflicting reuse of a reminder key, cross-group substitution, removed members
-- Fresh state: Sam (pending, reminded above, owner's), Priya (pending, reminded above, owner's).
-- Member invites Alex-like person 'lee' in g; member then loses membership.
set local role authenticated;
select pg_temp.as_user('member');
select lives_ok($$select public.invite_to_group(pg_temp.id('g'), pg_temp.id('lee'), pg_temp.id('k-lee-m'))$$, 'A member invites Lee');
select is((select count(*) from public.list_group_invites(pg_temp.id('g')) where can_remind), 1::bigint, 'The member can remind only the invite they sent');
select is((select public.remind_recipients(pg_temp.id('g'), 'group_invite', array[pg_temp.id('lee')], false, pg_temp.id('r10'))),
  '{"sent_count": 1, "skipped_count": 0}'::jsonb, 'An inviting member can remind their own invite');
select throws_ok($$select public.remind_recipients(pg_temp.id('g'), 'group_invite', array[pg_temp.id('sam')], false, pg_temp.id('r10'))$$,
  'P0001', 'client_key_reused', 'The same key with a different recipient is refused');
select throws_ok($$select public.remind_recipients(pg_temp.id('g'), 'group_invite', null, true, pg_temp.id('r10'))$$,
  'P0001', 'client_key_reused', 'The same key with all_pending instead of a person is refused');
select throws_ok($$select public.remind_recipients(pg_temp.id('h'), 'group_invite', array[pg_temp.id('lee')], false, pg_temp.id('r10'))$$,
  'P0001', 'client_key_reused', 'The same key for another group is refused');
select is((select public.remind_recipients(pg_temp.id('g'), 'group_invite', array[pg_temp.id('lee'), pg_temp.id('lee')], false, pg_temp.id('r10'))),
  '{"sent_count": 1, "skipped_count": 0}'::jsonb, 'The same request with a duplicate id is still the same request and returns the first answer');
-- Cross-group substitution: g's invite ids and people addressed through group h reach nobody
select pg_temp.as_user('boss2');
select is((select public.remind_recipients(pg_temp.id('h'), 'group_invite', array[pg_temp.id('lee'), pg_temp.id('sam')], false, pg_temp.id('r11'))),
  '{"sent_count": 0, "skipped_count": 2}'::jsonb, 'Naming g''s pending invitees through group h reminds nobody');
select throws_ok($$select public.remind_recipients(pg_temp.id('g'), 'group_invite', array[pg_temp.id('lee')], false, pg_temp.id('r12'))$$,
  '42501', 'not_member', 'Another group''s owner cannot use g as the context');
select is((select count(*) from public.list_group_invites(pg_temp.id('g'))), 0::bigint, 'Nor read its invites');
reset role;
select is((select remind_count from group_invites where group_id = pg_temp.id('g') and recipient_id = pg_temp.id('lee') and status = 'pending'), 1, 'Lee was reminded exactly once');

-- Removed member: the invite stays pending, but its inviter can no longer manage it
update group_members set removed_at = now() where group_id = pg_temp.id('g') and user_id = pg_temp.id('member');
set local role authenticated;
select pg_temp.as_user('member');
select throws_ok($$select public.remind_recipients(pg_temp.id('g'), 'group_invite', array[pg_temp.id('lee')], false, pg_temp.id('r13'))$$,
  '42501', 'not_member', 'A removed member cannot remind');
select is((select count(*) from public.list_group_invites(pg_temp.id('g'))), 0::bigint, 'A removed member sees no invites');
select pg_temp.as_user('owner');
select is((select public.remind_recipients(pg_temp.id('g'), 'group_invite', array[pg_temp.id('lee')], false, pg_temp.id('r14'))),
  '{"sent_count": 0, "skipped_count": 1}'::jsonb, 'The owner can manage it, but it was reminded a minute ago: rate limited');
reset role;

-- The rate limit lifts after 24 hours
update group_invites set last_reminded_at = now() - interval '25 hours' where recipient_id = pg_temp.id('lee') and status = 'pending';
set local role authenticated;
select pg_temp.as_user('owner');
select is((select public.remind_recipients(pg_temp.id('g'), 'group_invite', array[pg_temp.id('lee')], false, pg_temp.id('r15'))),
  '{"sent_count": 1, "skipped_count": 0}'::jsonb, 'After 24 hours the owner can remind again');
select throws_ok($$select public.remind_recipients(pg_temp.id('g'), 'group_invite', '{}', false, pg_temp.id('r16'))$$,
  '22023', 'invalid_recipients', 'An empty list is refused, not answered with zero');
reset role;

-- Delivery: Activity items are ids only and one per reminder
select is((select count(*) from activity_items where kind = 'group_invite' and recipient_id = pg_temp.id('lee')), 2::bigint, 'Lee has one item per invite (the owner''s revoked one and the member''s)');
select is((select count(*) from activity_items where kind = 'group_invite_reminder' and recipient_id = pg_temp.id('lee')), 2::bigint, 'Lee has one item per reminder, not per retry');
select is((select category from activity_items where kind = 'group_invite_reminder' limit 1), 'reminders', 'Reminders sit under Reminders');
select is((select actor_id from activity_items where kind = 'group_invite_reminder' and recipient_id = pg_temp.id('lee') order by created_at desc, id limit 1)::text is not null, true, 'The item names who reminded');

-- The invitee sees the item while pending, and loses it once they decline
set local role authenticated;
select pg_temp.as_user('lee');
select is((select jsonb_array_length(public.list_activity('all', null, 20) -> 'items')), 4, 'Lee, not yet a member, sees both invites and both reminders');
select is((select count(*) from jsonb_array_elements(public.list_activity('all', null, 20) -> 'items') i where i ->> 'available' = 'true' and i ->> 'group_name' = 'Friday Crew'), 4::bigint, 'All four are available and name the group');
select is((select public.list_activity('reminders', null, 20) -> 'items' -> 0 ->> 'kind'), 'group_invite_reminder', 'The Reminders filter shows the reminder');
select lives_ok($$select public.decline_group_invite((select id from public.group_invites where recipient_id = pg_temp.id('lee') and status = 'pending'))$$, 'Lee declines');
select is((select count(*) from jsonb_array_elements(public.list_activity('all', null, 20) -> 'items') i where i ->> 'available' = 'true'), 0::bigint, 'After declining the items say no longer available');
select is((select (public.list_activity('all', null, 20) ->> 'unread_count')::int), 0, 'Declining settles the items');
select pg_temp.as_user('stranger');
select is((select jsonb_array_length(public.list_activity('all', null, 20) -> 'items')), 0, 'A stranger sees none of it');
reset role;

-- Blocking or removing someone revokes their pending invite; the lobby stops listing them
set local role authenticated;
select pg_temp.as_user('owner');
select lives_ok($$select public.invite_to_group(pg_temp.id('g'), pg_temp.id('lee'), pg_temp.id('k-lee-3'))$$, 'Lee is invited again after declining');
reset role;
insert into group_members (group_id, user_id, role, blocked, removed_at) values (pg_temp.id('g'), pg_temp.id('lee'), 'member', true, now())
  on conflict (group_id, user_id) do update set blocked = true, removed_at = now();
select is((select status from group_invites where client_key = pg_temp.id('k-lee-3')), 'revoked', 'Being blocked revokes a pending invite');

-- Table privileges
select is((select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name = 'group_invites'
  and grantee in ('anon', 'authenticated') and privilege_type <> 'SELECT'), 0::bigint, 'Clients hold no write privilege on group_invites');
select is((select count(*) from information_schema.role_table_grants where table_schema = 'private' and table_name = 'remind_requests'
  and grantee in ('anon', 'authenticated', 'public')), 0::bigint, 'Clients hold no privilege on remind_requests');
select is((select has_function_privilege('anon', 'public.remind_recipients(uuid,text,uuid[],boolean,uuid)', 'execute')), false, 'anon cannot run remind_recipients');
select is((select has_function_privilege('authenticated', 'private.enqueue_group_invite_reminders(uuid[],uuid)', 'execute')), false, 'Clients cannot call the delivery function');

select * from finish();
rollback;
