begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();
create function pg_temp.id(text) returns uuid language sql immutable as 'select md5($1)::uuid';
create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.id(u)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(u), 'is_anonymous', false)::text, true) $$;

-- Fixture: maya organizes `past` and `past2` (ended 5h ago) for group g. Everyone who attended has attendance 'yes'.
--   a, b, c      members of g who went          pl        plan-link invitee, in no group, went
--   e            Going but said No              f         Going, never reported
--   h            can't go                       gone      went, RSVP removed afterwards
--   blk          went, blocked in g             rev       reviewer, member of nothing
--   outsider     not on any plan                nameless  no display name
-- `cancelled`, `draft` and `future` carry an attendance row for a (a real one cannot exist for a draft or a future plan).
insert into auth.users (id) select pg_temp.id(n) from unnest(array['maya','a','b','c','pl','e','f','h','gone','blk','rev','outsider','nameless']) n;
update profiles set display_name = case id
  when pg_temp.id('a') then 'Ana Lopez' when pg_temp.id('b') then 'Ben Cho' when pg_temp.id('pl') then 'Pat Lee'
  else 'Name of ' || left(id::text, 8) end
  where id <> pg_temp.id('nameless');
insert into groups (id, name, owner_id, client_key) values (pg_temp.id('g'), 'G', pg_temp.id('maya'), pg_temp.id('gk'));
insert into group_members (group_id, user_id, blocked)
  select pg_temp.id('g'), pg_temp.id(n), n = 'blk' from unnest(array['maya','a','b','c','e','f','h','gone','blk']) n;
insert into experiences (id, name, category, price_kind, price_min, price_max, timing_kind, source, status) values
  (pg_temp.id('e1'), 'Clay', 'art', 'exact', 20, 20, 'flexible', 'PLACEHOLDER: reviews test', 'published'),
  (pg_temp.id('e2'), 'Kayak', 'outdoors', 'exact', 30, 30, 'flexible', 'PLACEHOLDER: reviews test', 'published');
insert into plans (id, group_id, organizer_id, experience_id, experience_name, experience_category, state, current_revision, client_key)
  select pg_temp.id(k), pg_temp.id('g'), pg_temp.id('maya'), pg_temp.id(case k when 'past2' then 'e2' else 'e1' end), 'Plan ' || k, 'art',
         case k when 'draft' then 'draft' when 'cancelled' then 'cancelled' else 'sent' end, 1, pg_temp.id(k || 'k')
  from unnest(array['past','past2','cancelled','draft','future']) k;
insert into plan_revisions (plan_id, revision, start_at, end_at, meeting_point, price_snapshot, booking_required)
  select pg_temp.id(k), 1,
    case k when 'future' then now() + interval '1 day' else now() - interval '7 hours' end,
    case k when 'future' then now() + interval '2 days' else now() - interval '5 hours' end,
    'Door', '{"kind":"exact","min":20,"max":20}', false
  from unnest(array['past','past2','cancelled','draft','future']) k;
insert into rsvps (plan_id, user_id, status, revision, removed_at)
  select pg_temp.id(k), pg_temp.id(n), case when n = 'h' then 'cant_go' else 'going' end, 1,
         case when n = 'gone' and k = 'past' then now() end
  from unnest(array['past','past2','cancelled','draft','future']) k,
       unnest(array['maya','a','b','c','pl','e','f','h','gone','blk']) n;
insert into attendance (plan_id, user_id, attended)
  select pg_temp.id('past'), pg_temp.id(n), case when n = 'e' then 'no' else 'yes' end
  from unnest(array['maya','a','b','c','pl','e','gone','blk']) n;
insert into attendance (plan_id, user_id, attended) select pg_temp.id(k), pg_temp.id('a'), 'yes' from unnest(array['past2','cancelled','draft','future']) k;
insert into private.reviewers (user_id) values (pg_temp.id('rev'));
-- Private feedback exists for c. It must never turn into a review.
insert into feedback (plan_id, user_id, rating, tags, reason) values (pg_temp.id('past'), pg_temp.id('c'), 'would_do_again', '{"Great for groups"}', 'SECRET-PRIVATE-REASON');

-- Every id in the fixture, to prove no id is returned to a reader.
create temp table all_text as select id::text as s from profiles union select id::text from plans union select id::text from groups;
grant select on all_text to authenticated;

select has_table('public', 'public_reviews', 'public_reviews exists');
select has_function('public', 'publish_review', array['uuid','integer','text[]','text','boolean','uuid'], 'publish_review has the agreed arguments');
select has_function('public', 'retract_review', array['uuid'], 'retract_review has the agreed arguments');
select has_function('public', 'list_public_reviews', array['uuid','jsonb','integer'], 'list_public_reviews has the agreed arguments');
select has_function('public', 'hide_public_review', array['uuid','text'], 'hide_public_review has the agreed arguments');
select ok(not has_function_privilege('anon', 'public.publish_review(uuid,integer,text[],text,boolean,uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.retract_review(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.list_public_reviews(uuid,jsonb,integer)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.hide_public_review(uuid,text)', 'EXECUTE'), 'Signed-out clients can call none of them');
select ok(not has_table_privilege('authenticated', 'public.public_reviews', 'INSERT')
  and not has_table_privilege('authenticated', 'public.public_reviews', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.public_reviews', 'DELETE')
  and not has_table_privilege('anon', 'public.public_reviews', 'SELECT'), 'Clients cannot write the table and signed-out clients cannot read it');
select ok((select relrowsecurity from pg_class where oid = 'public.public_reviews'::regclass), 'RLS is on');
select ok(not has_table_privilege('authenticated', 'private.review_moderation_log', 'SELECT'), 'Clients cannot read the moderation log');
select ok((select bool_and(p.prosecdef and p.proconfig @> array['search_path=""'])
  from pg_proc p where p.pronamespace = 'public'::regnamespace
  and p.proname in ('publish_review', 'retract_review', 'list_public_reviews', 'hide_public_review')), 'Every definer function pins search_path');

-- Table checks, as the database owner.
select throws_ok($$insert into public_reviews (author_id, plan_id, experience_id, client_key, stars, consent, expires_at)
  values (pg_temp.id('a'), pg_temp.id('past'), pg_temp.id('e1'), gen_random_uuid(), 6, true, now() + interval '672 hours')$$, '23514', null, 'Six stars is refused by the table');
select throws_ok($$insert into public_reviews (author_id, plan_id, experience_id, client_key, stars, consent, expires_at)
  values (pg_temp.id('a'), pg_temp.id('past'), pg_temp.id('e1'), gen_random_uuid(), 5, false, now() + interval '672 hours')$$, '23514', null, 'No consent is refused by the table');
select throws_ok($$insert into public_reviews (author_id, plan_id, experience_id, client_key, stars, consent, expires_at)
  values (pg_temp.id('a'), pg_temp.id('past'), pg_temp.id('e1'), gen_random_uuid(), 5, true, now() + interval '30 days')$$, '23514', null, 'An expiry other than 28 days is refused by the table');
select throws_ok($$insert into public_reviews (author_id, plan_id, experience_id, client_key, stars, tags, consent, expires_at)
  values (pg_temp.id('a'), pg_temp.id('past'), pg_temp.id('e1'), gen_random_uuid(), 5, '{"Too cheap"}', true, now() + interval '672 hours')$$, '23514', null, 'A tag outside the four is refused by the table');

set local role authenticated;

-- Who may publish
select pg_temp.as_user('outsider');
select throws_ok($$select publish_review(pg_temp.id('past'), 5, '{}', null, true, gen_random_uuid())$$, '42501', 'not_attended', 'A stranger cannot publish');
select pg_temp.as_user('e');
select throws_ok($$select publish_review(pg_temp.id('past'), 5, '{}', null, true, gen_random_uuid())$$, '42501', 'not_attended', 'Someone who said they did not go cannot publish');
select pg_temp.as_user('f');
select throws_ok($$select publish_review(pg_temp.id('past'), 5, '{}', null, true, gen_random_uuid())$$, '42501', 'not_attended', 'Going without reporting attendance cannot publish');
select pg_temp.as_user('h');
select throws_ok($$select publish_review(pg_temp.id('past'), 5, '{}', null, true, gen_random_uuid())$$, '42501', 'not_attended', 'Someone who can''t go cannot publish');
select pg_temp.as_user('gone');
select throws_ok($$select publish_review(pg_temp.id('past'), 5, '{}', null, true, gen_random_uuid())$$, '42501', 'not_attended', 'A removed invitee cannot publish');
select pg_temp.as_user('blk');
select throws_ok($$select publish_review(pg_temp.id('past'), 5, '{}', null, true, gen_random_uuid())$$, '42501', 'not_attended', 'A blocked group member cannot publish');
select pg_temp.as_user('a');
select throws_ok($$select publish_review(pg_temp.id('cancelled'), 5, '{}', null, true, gen_random_uuid())$$, '42501', 'not_attended', 'A cancelled plan takes no review');
select throws_ok($$select publish_review(pg_temp.id('draft'), 5, '{}', null, true, gen_random_uuid())$$, '42501', 'not_attended', 'A draft takes no review');
select throws_ok($$select publish_review(pg_temp.id('future'), 5, '{}', null, true, gen_random_uuid())$$, '42501', 'not_attended', 'An outing that has not ended takes no review');
select throws_ok($$select publish_review(gen_random_uuid(), 5, '{}', null, true, gen_random_uuid())$$, '42501', 'not_attended', 'An unknown plan gives the same error');
select pg_temp.as_user('nameless');
select throws_ok($$select publish_review(pg_temp.id('past'), 5, '{}', null, true, gen_random_uuid())$$, 'P0001', 'profile_required', 'A finished profile is required');
set local role anon;
select throws_ok($$select publish_review(pg_temp.id('past'), 5, '{}', null, true, gen_random_uuid())$$, '42501', null, 'Signed-out calls are refused');
select throws_ok($$select list_public_reviews(pg_temp.id('e1'))$$, '42501', null, 'Signed-out clients cannot list');
set local role authenticated;

-- Input checks (a attended `past`)
select pg_temp.as_user('a');
select throws_ok($$select publish_review(pg_temp.id('past'), 5, '{}', null, false, gen_random_uuid())$$, 'P0001', 'consent_required', 'Consent false is refused');
select throws_ok($$select publish_review(pg_temp.id('past'), 5, '{}', null, null, gen_random_uuid())$$, 'P0001', 'consent_required', 'Consent null is refused');
select throws_ok($$select publish_review(pg_temp.id('past'), 0, '{}', null, true, gen_random_uuid())$$, 'P0001', 'invalid_stars', 'Zero stars is refused');
select throws_ok($$select publish_review(pg_temp.id('past'), 6, '{}', null, true, gen_random_uuid())$$, 'P0001', 'invalid_stars', 'Six stars is refused');
select throws_ok($$select publish_review(pg_temp.id('past'), null, '{}', null, true, gen_random_uuid())$$, 'P0001', 'invalid_stars', 'Null stars is refused');
select throws_ok($$select publish_review(pg_temp.id('past'), 5, array['Too cheap'], null, true, gen_random_uuid())$$, 'P0001', 'invalid_tags', 'A tag outside the four is refused');
select throws_ok($$select publish_review(pg_temp.id('past'), 5, '{}', repeat('x', 501), true, gen_random_uuid())$$, 'P0001', 'comment_too_long', 'A comment over 500 characters is refused');
select throws_ok($$select publish_review(pg_temp.id('past'), 5, '{}', null, true, null)$$, 'P0001', 'client_key_required', 'A missing client_key is refused');
select is((select count(*) from public_reviews), 0::bigint, 'Refused calls wrote nothing');

-- Publish. Tags are stored once, in list order; a blank comment is none; expiry is 28 days after publication.
create temp table keys as select n, gen_random_uuid() as k from unnest(array['a','b','c','pl','a2']) n;
grant select on keys to authenticated;
create temp table made (who text primary key, rid uuid, expires timestamptz);
grant all on made to authenticated;
select lives_ok($$insert into made select 'a', (r ->> 'review_id')::uuid, (r ->> 'expires_at')::timestamptz
  from (select publish_review(pg_temp.id('past'), 5, array['Bad timing', 'Great for groups', 'Bad timing'], '  Go early, SECRET-A-COMMENT  ', true,
        (select k from keys where n = 'a')) r) x$$, 'a publishes');
select is((select state from (select publish_review(pg_temp.id('past'), 5, array['Bad timing', 'Great for groups', 'Bad timing'], '  Go early, SECRET-A-COMMENT  ', true,
  (select k from keys where n = 'a')) ->> 'state' as state) s), 'published', 'A retry with the same key and content succeeds and says published');
select is((select count(*) from public_reviews where author_id = pg_temp.id('a')), 1::bigint, 'The retry is still one review');
select is((select rid from made where who = 'a'), (select id from public_reviews where author_id = pg_temp.id('a')), 'The retry returns the original review id');
select is((select tags from public_reviews where author_id = pg_temp.id('a')), array['Great for groups', 'Bad timing'], 'Tags are de-duplicated and in list order');
select is((select comment from public_reviews where author_id = pg_temp.id('a')), 'Go early, SECRET-A-COMMENT', 'The comment is trimmed');
select is((select expires from made where who = 'a'), (select published_at + interval '28 days' from public_reviews where author_id = pg_temp.id('a')), 'Expiry is published_at plus 28 days');

-- Duplicate and conflicting publishes
select throws_ok($$select publish_review(pg_temp.id('past'), 4, '{}', null, true, gen_random_uuid())$$, 'P0001', 'already_reviewed', 'A second review of the same outing under a new key is refused');
select throws_ok($$select publish_review(pg_temp.id('past'), 4, array['Great for groups', 'Bad timing'], 'Go early, SECRET-A-COMMENT', true, (select k from keys where n = 'a'))$$,
  'P0001', 'client_key_conflict', 'The same key with different stars is refused');
select throws_ok($$select publish_review(pg_temp.id('past2'), 5, array['Great for groups', 'Bad timing'], 'Go early, SECRET-A-COMMENT', true, (select k from keys where n = 'a'))$$,
  'P0001', 'client_key_conflict', 'The same key for a different outing is refused');
select is((select count(*) from public_reviews where author_id = pg_temp.id('a')), 1::bigint, 'Conflicts wrote nothing');
select lives_ok($$select publish_review(pg_temp.id('past2'), 3, '{}', null, true, (select k from keys where n = 'a2'))$$, 'The same person can review a different outing');

-- Others publish; the same key value is independent per person.
select pg_temp.as_user('b');
select lives_ok($$select publish_review(pg_temp.id('past'), 4, '{}', 'SECRET-B-COMMENT', true, (select k from keys where n = 'a'))$$, 'b publishes, even with a key a also used');
select pg_temp.as_user('pl');
select lives_ok($$select publish_review(pg_temp.id('past'), 2, array['Too pricey'], null, true, (select k from keys where n = 'pl'))$$, 'A plan-link invitee outside the group publishes');
select pg_temp.as_user('c');
select lives_ok($$select publish_review(pg_temp.id('past'), 4, '{}', null, true, (select k from keys where n = 'c'))$$, 'c publishes; their private feedback is separate');
select is((select count(*) from public_reviews where author_id = pg_temp.id('c')), 1::bigint, 'c has one review');
reset role;
select is((select count(*) from public_reviews where comment like '%SECRET-PRIVATE-REASON%'), 0::bigint, 'Private feedback text is not in any review');
select is((select count(*) from public_reviews where author_id = pg_temp.id('d')), 0::bigint, 'Nobody gets a review from feedback alone');
set local role authenticated;

-- What a reader sees: a (5), b (4), pl (2), c (4) on e1 -> 4 reviews, average 3.75
select pg_temp.as_user('outsider');
select is((select list_public_reviews(pg_temp.id('e1')) ->> 'count'), '4', 'An outsider sees the count of the visible reviews');
select is((select (list_public_reviews(pg_temp.id('e1')) ->> 'average')::numeric), 3.75, 'The average matches those four');
select is((select jsonb_array_length(list_public_reviews(pg_temp.id('e1')) -> 'items')), 4, 'The list has four items');
select is((select list_public_reviews(pg_temp.id('e1')) -> 'next_cursor'), 'null'::jsonb, 'One page: no cursor');
select is((select array_agg(distinct k order by k) from jsonb_object_keys((list_public_reviews(pg_temp.id('e1')) -> 'items') -> 0) k),
  array['author_initials', 'author_name', 'comment', 'id', 'is_mine', 'published_at', 'stars', 'tags'], 'Items carry exactly these fields');
select is((select count(*) from all_text where position(s in list_public_reviews(pg_temp.id('e1'))::text) > 0), 0::bigint, 'No user id or plan id appears in the result');
select is((select list_public_reviews(pg_temp.id('e1')) -> 'items' @> '[{"author_initials":"AL","author_name":null,"is_mine":false}]'), true, 'A stranger gets initials and no name');
select is((select count(*) from jsonb_array_elements(list_public_reviews(pg_temp.id('e1')) -> 'items') i where (i ->> 'is_mine')::boolean), 0::bigint, 'Nothing is marked mine for an outsider');
select pg_temp.as_user('b');
select is((select list_public_reviews(pg_temp.id('e1')) -> 'items' @> '[{"author_initials":"AL","author_name":"Ana Lopez","is_mine":false}]'), true, 'A group mate sees the full name');
select is((select list_public_reviews(pg_temp.id('e1')) -> 'items' @> '[{"author_initials":"PL","author_name":null}]'), true, 'A person in no shared group stays initials only');
select is((select list_public_reviews(pg_temp.id('e1')) -> 'items' @> '[{"author_name":"Ben Cho","is_mine":true}]'), true, 'The reader''s own review is marked mine');
select is((select list_public_reviews(pg_temp.id('e2')) ->> 'count'), '1', 'Another experience has its own reviews');
select is((select list_public_reviews(gen_random_uuid()) ->> 'count'), '0', 'An unknown experience has none');
select is((select list_public_reviews(gen_random_uuid()) -> 'average'), 'null'::jsonb, 'No reviews means no average, never zero');
select is((select list_public_reviews(gen_random_uuid()) -> 'items'), '[]'::jsonb, 'No reviews means an empty list');
select throws_ok($$select list_public_reviews(pg_temp.id('e1'), null, 0)$$, 'P0001', 'invalid_limit', 'A zero limit is refused');
select throws_ok($$select list_public_reviews(pg_temp.id('e1'), null, 51)$$, 'P0001', 'invalid_limit', 'A limit over 50 is refused');
select throws_ok($$select list_public_reviews(pg_temp.id('e1'), '{"id":"x"}', 5)$$, 'P0001', 'invalid_cursor', 'A bad cursor is refused');
select is((select count(*) from public_reviews), 1::bigint, 'The table shows a reader only their own row');

-- Pages: newest first, stable cursor, count and average describe all pages
reset role;
update public_reviews r set published_at = now() - o.d, expires_at = now() - o.d + interval '672 hours'
  from (values ('a', interval '4 hours'), ('b', interval '3 hours'), ('pl', interval '2 hours'), ('c', interval '1 hour')) o(n, d)
  where r.author_id = pg_temp.id(o.n) and r.plan_id = pg_temp.id('past');
set local role authenticated;
select pg_temp.as_user('outsider');
create temp table page1 as select list_public_reviews(pg_temp.id('e1'), null, 3) as r;
grant select on page1 to authenticated;
select is((select jsonb_array_length(r -> 'items') from page1), 3, 'Page one has three items');
select is((select r -> 'items' -> 0 ->> 'stars' from page1), '4', 'The newest review (c) is first');
select is((select r ->> 'count' from page1), '4', 'Page one still counts all four');
select is((select (r ->> 'average')::numeric from page1), 3.75, 'Page one still averages all four');
create temp table page2 as select list_public_reviews(pg_temp.id('e1'), (select r -> 'next_cursor' from page1), 3) as r;
grant select on page2 to authenticated;
select is((select jsonb_array_length(r -> 'items') from page2), 1, 'Page two has the last review');
select is((select r -> 'items' -> 0 ->> 'author_initials' from page2), 'AL', 'It is the oldest (a)');
select is((select r -> 'next_cursor' from page2), 'null'::jsonb, 'No third page');
select is((select r ->> 'count' from page2), '4', 'Page two counts the same four');

-- Retract: author only; leaves list and aggregate together; retry is a no-op; retry of publish reports retracted
select pg_temp.as_user('b');
select throws_ok($$select retract_review((select rid from made where who = 'a'))$$, '42501', 'no_access', 'Another attendee cannot retract');
select pg_temp.as_user('outsider');
select throws_ok($$select retract_review((select rid from made where who = 'a'))$$, '42501', 'no_access', 'A non-attendee cannot retract');
select throws_ok($$select retract_review(gen_random_uuid())$$, '42501', 'no_access', 'An unknown review gives the same error');
select pg_temp.as_user('pl');
select lives_ok($$select retract_review((select id from public_reviews where author_id = pg_temp.id('pl')))$$, 'pl retracts their own review');
select lives_ok($$select retract_review((select id from public_reviews where author_id = pg_temp.id('pl')))$$, 'Retracting again is harmless');
select is((select list_public_reviews(pg_temp.id('e1')) ->> 'count'), '3', 'The count dropped to three');
select is((select (list_public_reviews(pg_temp.id('e1')) ->> 'average')::numeric), 4.33, 'The average is recomputed from the same three');
select is((select jsonb_array_length(list_public_reviews(pg_temp.id('e1')) -> 'items')), 3, 'The list dropped the same review');
select is((select publish_review(pg_temp.id('past'), 2, array['Too pricey'], null, true, (select k from keys where n = 'pl')) ->> 'state'), 'retracted',
  'Retrying the old key reports retracted and does not republish');
select throws_ok($$select publish_review(pg_temp.id('past'), 5, '{}', null, true, gen_random_uuid())$$, 'P0001', 'already_reviewed', 'A retracted outing cannot be reviewed again');

-- Hide: reviewers only, audited, leaves list and aggregate together
select pg_temp.as_user('a');
select throws_ok($$select hide_public_review((select id from public_reviews where author_id = pg_temp.id('b')))$$, '42501', 'not_reviewer', 'An author who is not a reviewer cannot hide');
select throws_ok($$select hide_public_review(gen_random_uuid())$$, '42501', 'not_reviewer', 'Nor can anyone else');
select pg_temp.as_user('rev');
select throws_ok($$select hide_public_review(gen_random_uuid())$$, 'P0002', 'not_found', 'A reviewer gets not_found for an unknown review');
select throws_ok($$select hide_public_review((select id from public_reviews limit 1), repeat('x', 301))$$, 'P0001', 'reason_too_long', 'A long reason is refused');
reset role;
create temp table b_review as select id as bid from public_reviews where author_id = pg_temp.id('b');
grant select on b_review to authenticated;
set local role authenticated;
select pg_temp.as_user('rev');
select lives_ok($$select hide_public_review((select bid from b_review), 'Off topic')$$, 'A reviewer hides b''s review');
select lives_ok($$select hide_public_review((select bid from b_review), 'Second tap')$$, 'Hiding again is harmless');
select pg_temp.as_user('outsider');
select is((select list_public_reviews(pg_temp.id('e1')) ->> 'count'), '2', 'The count dropped to two');
select is((select (list_public_reviews(pg_temp.id('e1')) ->> 'average')::numeric), 4.5, 'The average is recomputed from the same two');
select is((select jsonb_array_length(list_public_reviews(pg_temp.id('e1')) -> 'items')), 2, 'The list dropped the same review');
select pg_temp.as_user('b');
select is((select publish_review(pg_temp.id('past'), 4, '{}', 'SECRET-B-COMMENT', true, (select k from keys where n = 'a')) ->> 'state'), 'hidden', 'The author is told it is hidden');
reset role;
select is((select count(*) from private.review_moderation_log), 1::bigint, 'One audit row, not two');
select is((select actor_id from private.review_moderation_log), pg_temp.id('rev'), 'The audit row names the reviewer');
select is((select reason from private.review_moderation_log), 'Off topic', 'And the first reason');
select is((select hidden_by from public_reviews where author_id = pg_temp.id('b')), pg_temp.id('rev'), 'The review keeps the first hider');
set local role authenticated;

-- 28 days, with the clock fixed relative to now(): one minute inside is visible, one minute past is gone from list and aggregate
reset role;
update public_reviews set published_at = now() - interval '28 days' + interval '1 minute', expires_at = now() + interval '1 minute' where author_id = pg_temp.id('c');
set local role authenticated;
select pg_temp.as_user('outsider');
select is((select list_public_reviews(pg_temp.id('e1')) ->> 'count'), '2', 'A review one minute inside 28 days is still visible');
reset role;
update public_reviews set published_at = now() - interval '28 days' - interval '1 minute', expires_at = now() - interval '1 minute' where author_id = pg_temp.id('c');
set local role authenticated;
select pg_temp.as_user('outsider');
select is((select list_public_reviews(pg_temp.id('e1')) ->> 'count'), '1', 'A review one minute past 28 days is gone from the count');
select is((select (list_public_reviews(pg_temp.id('e1')) ->> 'average')::numeric), 5.0, 'And from the average');
select is((select jsonb_array_length(list_public_reviews(pg_temp.id('e1')) -> 'items')), 1, 'And from the list');
select pg_temp.as_user('c');
select is((select publish_review(pg_temp.id('past'), 4, '{}', null, true, (select k from keys where n = 'c')) ->> 'state'), 'expired', 'The author is told it expired');
select throws_ok($$select publish_review(pg_temp.id('past'), 5, '{}', null, true, gen_random_uuid())$$, 'P0001', 'already_reviewed', 'An expired review does not reopen the outing');

-- Nobody but the author reads the table; nobody writes it
select pg_temp.as_user('a');
select is((select count(*) from public_reviews), 2::bigint, 'a reads only their own two rows');
select throws_ok($$update public_reviews set stars = 1$$, '42501', null, 'Clients cannot update');
select throws_ok($$delete from public_reviews$$, '42501', null, 'Clients cannot delete');
select throws_ok($$insert into public_reviews (author_id, plan_id, experience_id, client_key, stars, consent, expires_at)
  values (pg_temp.id('a'), pg_temp.id('past'), pg_temp.id('e1'), gen_random_uuid(), 5, true, now() + interval '672 hours')$$, '42501', null, 'Clients cannot insert');

-- Deleting an account takes the person's reviews with it; the audit row stays and holds no review text.
select pg_temp.as_user('b');
select lives_ok($$select delete_account()$$, 'b deletes their account');
reset role;
select is((select count(*) from public_reviews where author_id = pg_temp.id('b')), 0::bigint, 'Their review is gone');
select is((select count(*) from public_reviews), 4::bigint, 'The others stay (a twice, c, pl)');
select is((select count(*) from private.review_moderation_log), 1::bigint, 'The audit row stays');

select * from finish();
rollback;
