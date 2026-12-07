-- TEC-171 (A2 QA): cases group_management.test.sql leaves out. Refused calls leave state unchanged, a plain
-- member leaves, transfer keeps exactly one owner, revoked and replaced codes fail for outsiders while members
-- keep access, and a stale owner sheet (caller no longer owner) is refused by the server.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();
create function pg_temp.id(text) returns uuid language sql immutable as 'select md5($1)::uuid';
create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.id(u)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(u), 'is_anonymous', false)::text, true) $$;

insert into auth.users (id) select pg_temp.id(n)
  from unnest(array['qa-owner','qa-m1','qa-m2','qa-out','qa-blk','qa-left','qa-never','qa-o2','qa-m3','qa-b3','qa-o3','qa-m4']) n;
update profiles set display_name = id::text where id in (select id from auth.users);
insert into groups (id, name, owner_id, client_key) values
  (pg_temp.id('qa-g'), 'QA group', pg_temp.id('qa-owner'), pg_temp.id('qa-g-key')),
  (pg_temp.id('qa-g2'), 'QA group two', pg_temp.id('qa-o2'), pg_temp.id('qa-g2-key')),
  (pg_temp.id('qa-g3'), 'QA group three', pg_temp.id('qa-o3'), pg_temp.id('qa-g3-key'));
insert into group_members (group_id, user_id, role) values
  (pg_temp.id('qa-g'), pg_temp.id('qa-owner'), 'owner'),
  (pg_temp.id('qa-g'), pg_temp.id('qa-m1'), 'member'),
  (pg_temp.id('qa-g'), pg_temp.id('qa-m2'), 'member'),
  (pg_temp.id('qa-g'), pg_temp.id('qa-blk'), 'member'),
  (pg_temp.id('qa-g'), pg_temp.id('qa-left'), 'member'),
  (pg_temp.id('qa-g2'), pg_temp.id('qa-o2'), 'owner'),
  (pg_temp.id('qa-g2'), pg_temp.id('qa-m3'), 'member'),
  (pg_temp.id('qa-g2'), pg_temp.id('qa-b3'), 'member'),
  (pg_temp.id('qa-g3'), pg_temp.id('qa-o3'), 'owner'),
  (pg_temp.id('qa-g3'), pg_temp.id('qa-m4'), 'member');
insert into picks (id, group_id, organizer_id, client_key, deadline) values
  (pg_temp.id('qa-p'), pg_temp.id('qa-g'), pg_temp.id('qa-owner'), pg_temp.id('qa-p-key'), now() + interval '1 day'),
  (pg_temp.id('qa-p3'), pg_temp.id('qa-g3'), pg_temp.id('qa-o3'), pg_temp.id('qa-p3-key'), now() + interval '1 day');
-- qa-blk / qa-b3 were removed by the owner (blocked); qa-left left on their own (not blocked).
update group_members set removed_at = now(), blocked = true
  where user_id in (pg_temp.id('qa-blk'), pg_temp.id('qa-b3'));
update group_members set removed_at = now() where user_id = pg_temp.id('qa-left');
insert into join_codes (code, group_id, expires_at) values
  ('QAA234', pg_temp.id('qa-g'), now() + interval '14 days'),
  ('QBB234', pg_temp.id('qa-g2'), now() + interval '14 days'),
  ('QCC234', pg_temp.id('qa-g3'), now() + interval '14 days');

create function pg_temp.owners(g text) returns bigint language sql as
  $$select count(*) from public.group_members where group_id = pg_temp.id(g) and role = 'owner'$$;
create function pg_temp.active(g text, u text) returns boolean language sql as
  $$select exists (select 1 from public.group_members where group_id = pg_temp.id(g) and user_id = pg_temp.id(u)
    and removed_at is null and not blocked)$$;

-- Transfer goes only to an active member; refused transfers change nothing.
set local role authenticated;
select pg_temp.as_user('qa-owner');
select throws_ok($$select public.transfer_owner(pg_temp.id('qa-g'), pg_temp.id('qa-never'))$$, 'P0001', 'member_not_found',
  'Transfer to someone never in the group is refused');
select throws_ok($$select public.transfer_owner(pg_temp.id('qa-g'), pg_temp.id('qa-left'))$$, 'P0001', 'member_not_found',
  'Transfer to someone who left is refused');
select throws_ok($$select public.transfer_owner(pg_temp.id('qa-g'), pg_temp.id('qa-blk'))$$, 'P0001', 'member_not_found',
  'Transfer to a removed (blocked) member is refused');
select throws_ok($$select public.transfer_owner(pg_temp.id('qa-g'), pg_temp.id('qa-owner'))$$, 'P0001', 'already_owner',
  'Owner cannot transfer to themself');
reset role;
select is((select owner_id from groups where id = pg_temp.id('qa-g')), pg_temp.id('qa-owner'), 'Refused transfers keep the owner');
select is(pg_temp.owners('qa-g'), 1::bigint, 'Refused transfers leave exactly one owner role');

-- A plain member can leave; the group and its owner are untouched and the member loses read access.
set local role authenticated;
select pg_temp.as_user('qa-m2');
select lives_ok($$select public.leave_group(pg_temp.id('qa-g'))$$, 'A plain member can leave');
select is((select count(*) from groups where id = pg_temp.id('qa-g')), 0::bigint, 'After leaving, RLS hides the group');
select is((select count(*) from group_members where group_id = pg_temp.id('qa-g')), 0::bigint, 'After leaving, RLS hides the roster');
select throws_ok($$select public.leave_group(pg_temp.id('qa-g'))$$, '42501', 'not_a_member', 'Leaving twice is refused');
reset role;
select ok((select removed_at is not null and not blocked from group_members
  where group_id = pg_temp.id('qa-g') and user_id = pg_temp.id('qa-m2')), 'Member who left can rejoin later');
select ok((select archived_at is null and owner_id = pg_temp.id('qa-owner') from groups where id = pg_temp.id('qa-g')),
  'A member leaving does not archive the group or change the owner');

-- Owner with active members must transfer first; the refusal changes nothing.
set local role authenticated;
select pg_temp.as_user('qa-owner');
select throws_ok($$select public.leave_group(pg_temp.id('qa-g'))$$, 'P0001', 'owner_must_transfer',
  'Owner with active members cannot leave');
reset role;
select ok(pg_temp.active('qa-g', 'qa-owner'), 'Refused leave keeps the owner in the group');
select ok((select archived_at is null and owner_id = pg_temp.id('qa-owner') from groups where id = pg_temp.id('qa-g')),
  'Refused leave neither archives the group nor clears the owner');
select ok((select revoked_at is null from join_codes where code = 'QAA234'), 'Refused leave keeps the code active');

-- Removed and departed people have no authority.
set local role authenticated;
select pg_temp.as_user('qa-blk');
select throws_ok($$select public.revoke_code(pg_temp.id('qa-g'))$$, '42501', 'not_owner', 'A removed member cannot revoke');
select throws_ok($$select public.leave_group(pg_temp.id('qa-g'))$$, '42501', 'not_a_member', 'A removed member cannot leave again');
reset role;

-- Revoked codes fail for outsiders (preview and join); current members keep access.
set local role authenticated;
select pg_temp.as_user('qa-owner');
select lives_ok($$select public.revoke_code(pg_temp.id('qa-g'))$$, 'Owner revokes the code');
select pg_temp.as_user('qa-out');
select is(public.preview_group_code('QAA234') ->> 'error', 'expired', 'Revoked code fails preview');
select is(public.join_group('QAA234') ->> 'error', 'expired', 'Revoked code fails join for an outsider');
select pg_temp.as_user('qa-m1');
select is((select count(*) from groups where id = pg_temp.id('qa-g')), 1::bigint, 'Current member still reads the group after revoke');
select ok((select count(*) from group_members where group_id = pg_temp.id('qa-g') and removed_at is null) >= 2,
  'Current member still reads the roster after revoke');
reset role;
select ok(not exists (select 1 from group_members where group_id = pg_temp.id('qa-g') and user_id = pg_temp.id('qa-out')),
  'Revoked code added no membership');

-- Regenerating retires the previous code.
set local role authenticated;
select pg_temp.as_user('qa-owner');
create temp table qa_first as select public.regenerate_code(pg_temp.id('qa-g')) ->> 'code' as code;
create temp table qa_second as select public.regenerate_code(pg_temp.id('qa-g')) ->> 'code' as code;
grant select on qa_first, qa_second to authenticated;
select pg_temp.as_user('qa-out');
select is(public.join_group((select code from qa_first)) ->> 'error', 'expired', 'A replaced code fails');
select is(public.join_group((select code from qa_second)) ->> 'ok', 'true', 'The current code works');
reset role;

-- Transfer is all-or-nothing: one owner, the former owner stays an active member.
set local role authenticated;
select pg_temp.as_user('qa-owner');
select lives_ok($$select public.transfer_owner(pg_temp.id('qa-g'), pg_temp.id('qa-m1'))$$, 'Owner transfers to an active member');
reset role;
select is(pg_temp.owners('qa-g'), 1::bigint, 'Exactly one owner role after transfer');
select is((select user_id from group_members where group_id = pg_temp.id('qa-g') and role = 'owner'), pg_temp.id('qa-m1'),
  'The owner role and groups.owner_id agree');
select ok(pg_temp.active('qa-g', 'qa-owner'), 'Former owner is still an active member');
set local role authenticated;
select pg_temp.as_user('qa-owner');
select is((select count(*) from groups where id = pg_temp.id('qa-g')), 1::bigint, 'Former owner still reads the group');

-- Stale sheet: the former owner calls every owner RPC; the server refuses each and nothing changes.
select throws_ok($$select public.revoke_code(pg_temp.id('qa-g'))$$, '42501', 'not_owner', 'Stale revoke is refused');
select throws_ok($$select public.regenerate_code(pg_temp.id('qa-g'))$$, '42501', 'not_owner', 'Stale regenerate is refused');
select throws_ok($$select public.remove_member(pg_temp.id('qa-g'), pg_temp.id('qa-out'))$$, '42501', 'not_owner',
  'Stale remove is refused');
select throws_ok($$select public.allow_back(pg_temp.id('qa-g'), pg_temp.id('qa-blk'))$$, '42501', 'not_owner',
  'Stale allow back is refused');
select throws_ok($$select public.transfer_owner(pg_temp.id('qa-g'), pg_temp.id('qa-out'))$$, '42501', 'not_owner',
  'Stale transfer is refused');
reset role;
select is((select code from join_codes where group_id = pg_temp.id('qa-g') and revoked_at is null), (select code from qa_second),
  'Stale calls leave the current code active');
select ok(pg_temp.active('qa-g', 'qa-out'), 'Stale remove left the member in place');
select ok((select blocked from group_members where group_id = pg_temp.id('qa-g') and user_id = pg_temp.id('qa-blk')),
  'Stale allow back left the block in place');
select is((select owner_id from groups where id = pg_temp.id('qa-g')), pg_temp.id('qa-m1'), 'Stale transfer left the owner in place');

set local role authenticated;
select pg_temp.as_user('qa-m1');
select lives_ok($$select public.regenerate_code(pg_temp.id('qa-g'))$$, 'The new owner can manage the code');
reset role;

-- Cross-group ID substitution. qa-m1 owns qa-g only; every call that names qa-g3 or a qa-g3 member is refused.
set local role authenticated;
select pg_temp.as_user('qa-m1');
select throws_ok($$select public.revoke_code(pg_temp.id('qa-g3'))$$, '42501', 'not_owner', 'Owner of one group cannot revoke another group''s code');
select throws_ok($$select public.regenerate_code(pg_temp.id('qa-g3'))$$, '42501', 'not_owner', 'Owner of one group cannot regenerate another group''s code');
select throws_ok($$select public.remove_member(pg_temp.id('qa-g3'), pg_temp.id('qa-m4'))$$, '42501', 'not_owner',
  'Owner of one group cannot remove from another group');
select throws_ok($$select public.transfer_owner(pg_temp.id('qa-g3'), pg_temp.id('qa-m1'))$$, '42501', 'not_owner',
  'Owner of one group cannot take over another group');
select throws_ok($$select public.remove_member(pg_temp.id('qa-g'), pg_temp.id('qa-m4'))$$, 'P0001', 'member_not_found',
  'A member id from another group does not match in this group');
select throws_ok($$select public.transfer_owner(pg_temp.id('qa-g'), pg_temp.id('qa-m4'))$$, 'P0001', 'member_not_found',
  'Ownership cannot go to a member of a different group');
select is((select count(*) from groups where id = pg_temp.id('qa-g3')), 0::bigint, 'Non-members cannot read another group');
select is((select count(*) from picks where group_id = pg_temp.id('qa-g3')), 0::bigint, 'Non-members cannot read another group''s picks');
select is((select count(*) from join_codes where group_id = pg_temp.id('qa-g3')), 0::bigint, 'Non-members cannot read another group''s codes');
select pg_temp.as_user('qa-o3');
select throws_ok($$select public.remove_member(pg_temp.id('qa-g3'), pg_temp.id('qa-owner'))$$, 'P0001', 'member_not_found',
  'Removing someone who is not in the group changes nothing');
reset role;
select ok(pg_temp.active('qa-g3', 'qa-m4'), 'Cross-group calls left the other group''s member in place');
select is((select owner_id from groups where id = pg_temp.id('qa-g3')), pg_temp.id('qa-o3'), 'Cross-group calls left the other group''s owner');
select is((select count(*) from join_codes where group_id = pg_temp.id('qa-g3') and revoked_at is null), 1::bigint,
  'Cross-group calls left the other group''s code active');

-- A removed member loses access to the group's rows at once: read policies drop them without any cache or delay.
set local role authenticated;
select pg_temp.as_user('qa-out');
select is((select count(*) from groups where id = pg_temp.id('qa-g')), 1::bigint, 'Before removal the member reads the group');
select is((select count(*) from picks where group_id = pg_temp.id('qa-g')), 1::bigint, 'Before removal the member reads its picks');
select pg_temp.as_user('qa-m1');
select lives_ok($$select public.remove_member(pg_temp.id('qa-g'), pg_temp.id('qa-out'))$$, 'Owner removes a member');
select pg_temp.as_user('qa-out');
select is((select count(*) from groups where id = pg_temp.id('qa-g')), 0::bigint, 'Removed member no longer reads the group');
select is((select count(*) from group_members where group_id = pg_temp.id('qa-g')), 0::bigint, 'Removed member no longer reads the roster');
select is((select count(*) from join_codes where group_id = pg_temp.id('qa-g')), 0::bigint, 'Removed member no longer reads the code');
select is((select count(*) from picks where group_id = pg_temp.id('qa-g')), 0::bigint, 'Removed member no longer reads the group''s picks');
select throws_ok($$select public.revoke_code(pg_temp.id('qa-g'))$$, '42501', 'not_owner', 'Removed member cannot manage the group');
select throws_ok($$select public.leave_group(pg_temp.id('qa-g'))$$, '42501', 'not_a_member', 'Removed member cannot leave');
select is(public.join_group((select code from qa_second)) ->> 'error', 'expired', 'The retired code is no way back in');
reset role;

-- Inactive members don't block the owner: once the only active member leaves, the owner leaves and archives.
set local role authenticated;
select pg_temp.as_user('qa-m3');
select lives_ok($$select public.leave_group(pg_temp.id('qa-g2'))$$, 'Last other member leaves');
select pg_temp.as_user('qa-o2');
select lives_ok($$select public.leave_group(pg_temp.id('qa-g2'))$$, 'Owner with only removed or departed members can leave');
reset role;
select ok((select archived_at is not null from groups where id = pg_temp.id('qa-g2')), 'That departure archives the group');
set local role authenticated;
select pg_temp.as_user('qa-out');
select is(public.join_group('QBB234') ->> 'error', 'expired', 'An archived group’s code fails');
select pg_temp.as_user('qa-o2');
select throws_ok($$select public.regenerate_code(pg_temp.id('qa-g2'))$$, 'P0001', 'group_not_found',
  'Archived groups cannot be managed');
reset role;

select * from finish();
rollback;
