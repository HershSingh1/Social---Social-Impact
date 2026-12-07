-- TEC-176 (D3 backend): opt-in group location, approximate pins and the midpoint.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();
create function pg_temp.id(text) returns uuid language sql immutable as 'select md5($1)::uuid';
create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.id(u)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(u), 'is_anonymous', false)::text, true) $$;
create function pg_temp.pins(g text) returns jsonb language sql as $$ select public.group_location_pins(pg_temp.id(g)) $$;
create function pg_temp.state(g text) returns text language sql as $$ select pg_temp.pins(g) ->> 'state' $$;
create function pg_temp.initials(g text) returns text language sql as $$
  select coalesce(string_agg(p ->> 'initial', ',' order by ord), '') from jsonb_array_elements(pg_temp.pins(g) -> 'pins') with ordinality t(p, ord) $$;
-- Superuser only: pretend the last On was a minute ago (the test transaction has one fixed now()).
create function pg_temp.age_marks() returns void language sql as $$
  update private.group_location_marks set last_set_at = now() - interval '1 minute' $$;
create function pg_temp.share(g text, la double precision, ln double precision) returns void language sql as $$
  select public.set_group_location(pg_temp.id(g), true, la, ln) $$;

-- ga: maya (owner), ann, bob, rae. gb: maya, ann. outsider belongs to nothing.
insert into auth.users (id) select pg_temp.id(n) from unnest(array['maya','ann','bob','rae','outsider']) n;
update profiles p set display_name = case n when 'maya' then 'Maya Kim' when 'ann' then 'Ann Lee' when 'bob' then 'Bob Ray'
  when 'rae' then 'Rae Fox' else 'Out Sider' end from unnest(array['maya','ann','bob','rae','outsider']) n where p.id = pg_temp.id(n);
insert into groups (id, name, owner_id, client_key) values
  (pg_temp.id('ga'), 'GA', pg_temp.id('maya'), pg_temp.id('ga')),
  (pg_temp.id('gb'), 'GB', pg_temp.id('maya'), pg_temp.id('gb'));
insert into group_members (group_id, user_id, role)
  select pg_temp.id('ga'), pg_temp.id(n), case when n = 'maya' then 'owner' else 'member' end from unnest(array['maya','ann','bob','rae']) n;
insert into group_members (group_id, user_id, role)
  select pg_temp.id('gb'), pg_temp.id(n), case when n = 'maya' then 'owner' else 'member' end from unnest(array['maya','ann']) n;

-- Structure and grants.
select has_table('public', 'group_location_shares', 'group_location_shares exists');
select col_is_pk('public', 'group_location_shares', array['user_id', 'group_id'], 'One share per person per group');
select has_function('public', 'set_group_location', array['uuid', 'boolean', 'double precision', 'double precision'], 'set_group_location exists');
select ok(not has_table_privilege('authenticated', 'public.group_location_shares', 'INSERT')
  and not has_table_privilege('authenticated', 'public.group_location_shares', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.group_location_shares', 'DELETE'), 'Clients cannot write shares');
select ok(not has_column_privilege('authenticated', 'public.group_location_shares', 'lat', 'SELECT')
  and not has_column_privilege('authenticated', 'public.group_location_shares', 'lng', 'SELECT'), 'Clients cannot read coordinates, not even their own');
select ok(not has_table_privilege('anon', 'public.group_location_shares', 'SELECT')
  and not has_function_privilege('anon', 'public.set_group_location(uuid,boolean,double precision,double precision)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.group_location_pins(uuid)', 'EXECUTE'), 'Signed-out callers get nothing');
select ok(not has_function_privilege('authenticated', 'public.purge_expired_group_locations()', 'EXECUTE'), 'Only the cron role purges');
select ok(not has_table_privilege('authenticated', 'private.group_location_marks', 'SELECT')
  and not has_table_privilege('authenticated', 'private.group_location_marks', 'INSERT')
  and not has_table_privilege('anon', 'private.group_location_marks', 'SELECT'), 'The throttle markers are private: no client access at all');
select ok((select relrowsecurity from pg_class where oid = 'private.group_location_marks'::regclass), 'RLS is on for the throttle markers');
select ok(not has_function_privilege('authenticated', 'private.current_location_sharers(uuid)', 'EXECUTE'), 'The sharers helper is not callable by clients');

-- Default off: nobody has a row, and a viewer who has not opted in sees nothing.
set local role authenticated;
select pg_temp.as_user('ann');
select is((select count(*) from group_location_shares), 0::bigint, 'Sharing starts off: no row');
select is(pg_temp.state('ga'), 'not_sharing', 'Before opting in a member is told she is not sharing');
select is(pg_temp.pins('ga') -> 'pins', '[]'::jsonb, 'No pins before opting in');
select is(pg_temp.pins('ga') -> 'midpoint', 'null'::jsonb, 'No midpoint before opting in');

-- Opting in stores only a coarse spot.
select lives_ok($$select pg_temp.share('ga', 30.267153, -97.743061)$$, 'Ann shares an approximate spot with GA');
select throws_ok($$select lat from group_location_shares$$, '42501', null, 'Ann cannot read the stored coordinates');
select is((select count(*) from group_location_shares), 1::bigint, 'Ann sees that she is sharing');
select is((select count(*) from group_location_shares where group_id = pg_temp.id('gb')), 0::bigint, 'Sharing with GA is not sharing with GB');
reset role;
select is((select lat from group_location_shares), 30.27::double precision, 'The stored latitude is snapped to the grid');
select is((select lng from group_location_shares), -97.74::double precision, 'The stored longitude is snapped to the grid');
select ok((select expires_at - updated_at from group_location_shares) = interval '24 hours', 'A fix lives 24 hours');
select ok(not exists (select 1 from information_schema.columns where table_schema = 'private' and table_name = 'group_location_marks'
  and column_name in ('lat', 'lng')), 'The throttle marker holds no position');

-- Refusals.
set local role authenticated;
select pg_temp.as_user('outsider');
select throws_ok($$select pg_temp.share('ga', 30.27, -97.74)$$, '42501', 'not_a_member', 'A non-member cannot share');
select throws_ok($$select public.set_group_location(pg_temp.id('ga'), false)$$, '42501', 'not_a_member', 'A non-member cannot unshare either');
select throws_ok($$select pg_temp.pins('ga')$$, '42501', 'not_a_member', 'A non-member cannot read pins or a midpoint');
select is((select count(*) from group_location_shares), 0::bigint, 'A non-member reads no share rows');
select pg_temp.as_user('bob');
select throws_ok($$select pg_temp.share('gb', 30.27, -97.74)$$, '42501', 'not_a_member', 'Bob is not in GB');
select throws_ok($$select pg_temp.share('ga', null, -97.74)$$, 'P0001', 'invalid_location', 'Sharing needs a position');
select throws_ok($$select public.set_group_location(gen_random_uuid(), true, 30.27, -97.74)$$, '42501', 'not_a_member', 'An unknown group id is refused like a foreign one');
select throws_ok($$select pg_temp.share('ga', 91, -97.74)$$, 'P0001', 'invalid_location', 'A latitude outside the globe is refused');
select throws_ok($$select pg_temp.share('ga', 30.27, 'NaN')$$, 'P0001', 'invalid_location', 'NaN is refused');
select throws_ok($$select public.set_group_location(pg_temp.id('ga'), null)$$, 'P0001', 'invalid_sharing', 'A null choice is refused');
select throws_ok(format($$insert into group_location_shares (user_id, group_id, lat, lng, expires_at) values (%L, %L, 30, -97, now())$$,
  pg_temp.id('bob'), pg_temp.id('ga')), '42501', null, 'A direct insert is refused');
select is((select count(*) from group_location_shares where user_id = pg_temp.id('bob')), 0::bigint, 'None of the refused calls stored anything for Bob');

-- Pins and the midpoint: nothing under 3 current sharers, nothing for a viewer who is not one of them.
select lives_ok($$select pg_temp.share('ga', 30.2501, -97.7101)$$, 'Bob shares');
select is(pg_temp.state('ga'), 'not_enough_sharers', 'Two sharers: Bob is told there are not enough yet');
select is(pg_temp.pins('ga') -> 'pins', '[]'::jsonb, 'Two sharers: no pin is returned, not even his own or Ann''s');
select is(pg_temp.pins('ga') -> 'midpoint', 'null'::jsonb, 'Two sharers: no midpoint');
select pg_temp.as_user('ann');
select is(pg_temp.state('ga'), 'not_enough_sharers', 'Two sharers: Ann sees the same empty answer');
select is(pg_temp.pins('ga') -> 'pins', '[]'::jsonb, 'Two sharers: Ann gets no pins either');
select pg_temp.as_user('maya');
select is(pg_temp.state('ga'), 'not_sharing', 'Two sharers: a non-sharing member sees nothing');
select is(pg_temp.pins('ga') -> 'pins', '[]'::jsonb, 'Two sharers: a non-sharing member gets no pins');
select pg_temp.as_user('rae');
select lives_ok($$select pg_temp.share('ga', 30.2899, -97.7699)$$, 'Rae shares: exactly three now');
select is(pg_temp.state('ga'), 'ready', 'Exactly three sharers: a sharer sees the pins');
select pg_temp.as_user('maya');
select is(pg_temp.state('ga'), 'not_sharing', 'Exactly three sharers: a member who did not opt in still sees nothing');
select is(pg_temp.pins('ga') -> 'pins', '[]'::jsonb, 'Exactly three sharers: no pins for a member who did not opt in');
select is(pg_temp.pins('ga') -> 'midpoint', 'null'::jsonb, 'Exactly three sharers: no midpoint for a member who did not opt in');
select ok(not (pg_temp.pins('ga') ? 'sharing_count'), 'The answer carries no head count');
select pg_temp.as_user('ann');
select is(jsonb_array_length(pg_temp.pins('ga') -> 'pins'), 3, 'A sharer sees all three approximate pins');
select is(pg_temp.pins('ga') #>> '{midpoint,lat}', '30.270', 'The midpoint is the average of the snapped pins (latitude)');
select is(pg_temp.pins('ga') #>> '{midpoint,lng}', '-97.740', 'The midpoint is the average of the snapped pins (longitude)');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.pins('ga') #> '{pins,0}') k), array['initial', 'lat', 'lng', 'mine'],
  'A pin carries an initial and a spot, never a name or an id');
select is((select count(*) from jsonb_array_elements(pg_temp.pins('ga') -> 'pins') p where (p ->> 'mine')::boolean), 1::bigint, 'Exactly one pin is Ann''s own');
select is(pg_temp.initials('ga'), 'B,A,R', 'Pins are ordered by coarse position (south to north), not by user id');
select is(pg_temp.pins('ga')::text like '%Lee%' or pg_temp.pins('ga')::text like '%Ray%' or pg_temp.pins('ga')::text like '%Fox%'
  or pg_temp.pins('ga')::text like '%' || pg_temp.id('bob')::text || '%', false, 'No names or ids leave in the projection');
select is(pg_temp.state('gb'), 'not_sharing', 'Ann shared with GA only, so GB shows her nothing');

-- Revoking removes the spot at once: the other sharers drop below three and lose every pin and the midpoint.
select lives_ok($$select public.set_group_location(pg_temp.id('ga'), false)$$, 'Ann turns sharing off');
select lives_ok($$select public.set_group_location(pg_temp.id('ga'), false)$$, 'Turning it off twice is accepted');
select is((select count(*) from group_location_shares), 0::bigint, 'Her row is gone');
select is(pg_temp.state('ga'), 'not_sharing', 'Ann now sees nothing of the group');
select pg_temp.as_user('bob');
select is(pg_temp.state('ga'), 'not_enough_sharers', 'After the revoke Bob is back under three: the pins vanish immediately');
select is(pg_temp.pins('ga') -> 'pins', '[]'::jsonb, 'No pins remain after the revoke');
select is(pg_temp.pins('ga') -> 'midpoint', 'null'::jsonb, 'The midpoint is gone: it uses current opt-ins only');

-- Throttle survives Off: turning Off and On again, same spot or a different one, inside 30 seconds is refused.
select pg_temp.as_user('ann');
select throws_ok($$select pg_temp.share('ga', 30.40, -97.60)$$, 'P0001', 'too_many_updates', 'Off then On at a different spot inside 30 seconds is refused');
select throws_ok($$select pg_temp.share('ga', 30.27, -97.74)$$, 'P0001', 'too_many_updates', 'Off then On at the same spot inside 30 seconds is refused too');
select is((select count(*) from group_location_shares), 0::bigint, 'The refused On stored nothing');
reset role;
select ok((select last_set_at from private.group_location_marks where user_id = pg_temp.id('ann') and group_id = pg_temp.id('ga')) is not null,
  'The marker outlived the deleted share row');
select pg_temp.age_marks();
set local role authenticated;
select pg_temp.as_user('ann');
select lives_ok($$select pg_temp.share('ga', 30.27, -97.74)$$, 'After 30 seconds Ann can turn sharing on again');
select lives_ok($$select pg_temp.share('ga', 30.27, -97.74)$$, 'Sharing twice is accepted');
reset role;
select is((select count(*) from group_location_shares where user_id = pg_temp.id('ann')), 1::bigint, 'Still one row for Ann');
select is((select count(*) from private.group_location_marks where user_id = pg_temp.id('ann') and group_id = pg_temp.id('ga')), 1::bigint, 'Still one marker for Ann');

-- Throttle while On: a retry of the same coarse spot is a no-op, a move inside 30 seconds is refused, a move later works.
set local role authenticated;
select pg_temp.as_user('ann');
select throws_ok($$select pg_temp.share('ga', 30.40, -97.60)$$, 'P0001', 'too_many_updates', 'Moving the spot twice inside 30 seconds is refused');
select lives_ok($$select pg_temp.share('ga', 30.2701, -97.7399)$$, 'A retry that lands in the same coarse cell is accepted');
reset role;
select is((select lat from group_location_shares where user_id = pg_temp.id('ann')), 30.27::double precision, 'The refused move changed nothing');
select pg_temp.age_marks();
set local role authenticated;
select pg_temp.as_user('ann');
select lives_ok($$select pg_temp.share('ga', 30.40, -97.60)$$, 'After 30 seconds the spot can move');
reset role;
select is((select lat from group_location_shares where user_id = pg_temp.id('ann')), 30.4::double precision, 'The new coarse spot is stored');

-- Expiry: an old fix is ignored everywhere, then purged.
set local role authenticated;
select pg_temp.as_user('ann');
select is(pg_temp.state('ga'), 'ready', 'Three current sharers again (Ann, Bob, Rae)');
reset role;
update group_location_shares set expires_at = now() - interval '1 minute' where user_id = pg_temp.id('bob');
set local role authenticated;
select pg_temp.as_user('ann');
select is(pg_temp.state('ga'), 'not_enough_sharers', 'An expired fix no longer counts: back under three');
select is(pg_temp.pins('ga') -> 'pins', '[]'::jsonb, 'An expired fix is not a pin');
select is(pg_temp.pins('ga') -> 'midpoint', 'null'::jsonb, 'An expired fix is not in the midpoint');
select pg_temp.as_user('bob');
select is((select count(*) from group_location_shares), 0::bigint, 'Bob no longer sees himself as sharing once the fix expired');
reset role;
select pg_temp.age_marks();
set local role authenticated;
select pg_temp.as_user('bob');
select lives_ok($$select pg_temp.share('ga', 30.25, -97.71)$$, 'Bob can share again after expiry');
select is((select count(*) from group_location_shares where expires_at > now() + interval '23 hours'), 1::bigint, 'Sharing again restarts the 24 hours');
reset role;
update group_location_shares set expires_at = now() - interval '1 minute' where user_id = pg_temp.id('rae');
update private.group_location_marks set last_set_at = now() - interval '1 minute' where user_id = pg_temp.id('rae');
select is(public.purge_expired_group_locations(), 1, 'The purge removes only the expired row');
select is((select count(*) from group_location_shares), 2::bigint, 'The current rows stay');
select is((select count(*) from private.group_location_marks where user_id = pg_temp.id('rae')), 0::bigint, 'The purge also removes throttle markers older than 30 seconds');
select ok(exists (select 1 from private.group_location_marks where user_id = pg_temp.id('bob')), 'A marker inside its 30 seconds stays');

-- Leaving or being removed removes the spot, and a sharer's pin drops at once for everyone else.
set local role authenticated;
select pg_temp.as_user('rae');
select lives_ok($$select pg_temp.share('ga', 30.2899, -97.7699)$$, 'Rae shares again: Ann, Bob and Rae');
select pg_temp.as_user('ann');
select is(pg_temp.state('ga'), 'ready', 'Three sharers see the pins');
select pg_temp.as_user('bob');
select lives_ok($$select public.leave_group(pg_temp.id('ga'))$$, 'Bob leaves GA');
reset role;
select is((select count(*) from group_location_shares where user_id = pg_temp.id('bob')), 0::bigint, 'Bob''s spot left with him');
set local role authenticated;
select pg_temp.as_user('ann');
select is(pg_temp.state('ga'), 'not_enough_sharers', 'After a sharer leaves the group falls under three: no pins for anyone');
select pg_temp.as_user('maya');
select lives_ok($$select pg_temp.share('ga', 30.30, -97.80)$$, 'Maya shares: Ann, Rae and Maya');
select pg_temp.as_user('ann');
select is(pg_temp.state('ga'), 'ready', 'Three sharers again');
select pg_temp.as_user('maya');
select lives_ok($$select public.remove_member(pg_temp.id('ga'), pg_temp.id('rae'))$$, 'Maya removes Rae');
reset role;
select is((select count(*) from group_location_shares where user_id = pg_temp.id('rae')), 0::bigint, 'Rae''s spot is gone');
set local role authenticated;
select pg_temp.as_user('ann');
select is(pg_temp.state('ga'), 'not_enough_sharers', 'Removal drops the pin immediately: the others fall under three');
select is(pg_temp.pins('ga') -> 'pins', '[]'::jsonb, 'No pins after the removal');
select pg_temp.as_user('rae');
select throws_ok($$select pg_temp.pins('ga')$$, '42501', 'not_a_member', 'A removed member reads no pins');
select throws_ok($$select pg_temp.share('ga', 30.28, -97.77)$$, '42501', 'not_a_member', 'A removed member cannot start sharing again');

-- Coming back starts with sharing off, even if a share row somehow survived (the removal race).
reset role;
insert into group_location_shares (user_id, group_id, lat, lng, expires_at)
  values (pg_temp.id('rae'), pg_temp.id('ga'), 30.28, -97.77, now() + interval '1 hour');
set local role authenticated;
select pg_temp.as_user('maya');
select lives_ok($$select public.allow_back(pg_temp.id('ga'), pg_temp.id('rae'))$$, 'Rae is allowed back');
reset role;
select is((select count(*) from group_location_shares where user_id = pg_temp.id('rae')), 0::bigint, 'Allowing back deletes a surviving share');
insert into group_location_shares (user_id, group_id, lat, lng, expires_at)
  values (pg_temp.id('rae'), pg_temp.id('ga'), 30.28, -97.77, now() + interval '1 hour');
-- The same statement join_group runs for someone who left or was removed.
insert into group_members (group_id, user_id) values (pg_temp.id('ga'), pg_temp.id('rae'))
  on conflict (group_id, user_id) do update set removed_at = null, joined_at = now();
select is((select count(*) from group_location_shares where user_id = pg_temp.id('rae')), 0::bigint, 'Rejoining starts with sharing off');
set local role authenticated;
select pg_temp.as_user('rae');
select is(pg_temp.state('ga'), 'not_sharing', 'A rejoined member is not sharing and sees nothing');

-- Block path: a block without a removal also ends the share, and a blocked member can neither share nor read.
reset role;
select pg_temp.age_marks();
set local role authenticated;
select pg_temp.as_user('rae');
select lives_ok($$select pg_temp.share('ga', 30.28, -97.77)$$, 'Rae shares once more');
reset role;
update group_members set blocked = true where group_id = pg_temp.id('ga') and user_id = pg_temp.id('rae');
select is((select count(*) from group_location_shares where user_id = pg_temp.id('rae')), 0::bigint, 'Blocking a member deletes her share');
set local role authenticated;
select pg_temp.as_user('rae');
select throws_ok($$select pg_temp.share('ga', 30.28, -97.77)$$, '42501', 'not_a_member', 'A blocked member cannot share');
select throws_ok($$select pg_temp.pins('ga')$$, '42501', 'not_a_member', 'A blocked member reads no pins');
reset role;
delete from group_members where user_id = pg_temp.id('ann');
select is((select count(*) from group_location_shares where user_id = pg_temp.id('ann')), 0::bigint, 'Deleting the membership deletes the spot');
select is((select count(*) from private.group_location_marks where user_id = pg_temp.id('ann')), 0::bigint, 'Deleting the membership deletes the throttle marker');

-- An archived group stops sharing and shows no pins.
set local role authenticated;
select pg_temp.as_user('maya');
select lives_ok($$select pg_temp.share('gb', 30.27, -97.74)$$, 'Maya shares with GB');
reset role;
update groups set archived_at = now() where id = pg_temp.id('gb');
set local role authenticated;
select pg_temp.as_user('maya');
select is(pg_temp.pins('gb') -> 'pins', '[]'::jsonb, 'An archived group shows no pins');
select throws_ok($$select pg_temp.share('gb', 30.27, -97.74)$$, 'P0001', 'group_archived', 'Nobody can start sharing with an archived group');
reset role;
select is(public.purge_expired_group_locations(), 1, 'The purge also removes spots of archived groups');
select * from finish();
rollback;
