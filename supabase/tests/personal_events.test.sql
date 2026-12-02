-- TEC-177 (D4 backend): personal event publishing. An event is a third kind of submission; approval publishes it
-- with its poster as host, and no client can name a host.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();
create function pg_temp.id(text) returns uuid language sql immutable as 'select md5($1)::uuid';
create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.id(u)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(u), 'is_anonymous', false)::text, true) $$;
-- An event ten days out, 7 to 9 PM Austin time, with no source link.
create function pg_temp.ev(o jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('name', 'Climbing Club Intro Night',
           'description', 'Meet the club, try the beginner wall and get fitted for shoes.', 'category', 'Active',
           'address', '979 Springdale Rd', 'timing_kind', 'fixed', 'duration_min', 120, 'price_kind', 'free',
           'sessions', jsonb_build_array(jsonb_build_object(
             'start_local', to_char((now() at time zone 'America/Chicago') + interval '10 days', 'YYYY-MM-DD"T"19:00'),
             'end_local', to_char((now() at time zone 'America/Chicago') + interval '10 days', 'YYYY-MM-DD"T"21:00')))) || o $$;
create function pg_temp.sessions(s text) returns jsonb language sql as $$ select jsonb_build_object('sessions', s::jsonb) $$;
create function pg_temp.errs(o jsonb, k text default 'event') returns jsonb language plpgsql as $$
declare d text;
begin
  if k = 'event' then perform submit_event(gen_random_uuid(), pg_temp.ev(o));
  else perform submit_listing(gen_random_uuid(), pg_temp.ev(o), k); end if;
  return null;
exception when others then
  get stacked diagnostics d = pg_exception_detail;
  return d::jsonb;
end $$;
create function pg_temp.set_id(s text, v uuid) returns uuid language sql as $$ select set_config('t.' || s, v::text, true)::uuid $$;
create function pg_temp.get(s text) returns uuid language sql as $$ select current_setting('t.' || s)::uuid $$;

insert into auth.users (id) select pg_temp.id(n) from unnest(array['ann','bob','cat','rev']) n;
update profiles set display_name = initcap(split_part(id::text, '-', 1)) where true;
update profiles set display_name = 'Ann Author' where id = pg_temp.id('ann');
insert into private.reviewers (user_id) values (pg_temp.id('rev'));

select has_function('public', 'submit_listing', array['uuid','jsonb','text'], 'submit_listing keeps its signature');
select has_function('public', 'submit_event', array['uuid','jsonb'], 'Events have their own entry point');
select ok(not has_function_privilege('anon', 'public.submit_event(uuid,jsonb)', 'EXECUTE'), 'Signed-out clients cannot post an event');
select ok(not has_function_privilege('authenticated', 'private.submit_submission(uuid,jsonb,text,text[])', 'EXECUTE'), 'The shared body is not callable by clients');
select ok(not has_function_privilege('anon', 'public.get_organizer(uuid)', 'EXECUTE'), 'Signed-out clients cannot read an organizer');
select has_column('public', 'experiences', 'host_id', 'Experiences record their host');
select ok(not has_function_privilege('anon', 'public.submit_listing(uuid,jsonb,text)', 'EXECUTE'), 'Signed-out clients cannot submit');
select ok(not has_table_privilege('authenticated', 'public.experiences', 'INSERT'), 'Clients cannot insert experiences');
select ok(not has_table_privilege('authenticated', 'public.experiences', 'UPDATE'), 'Clients cannot set a host');

-- Field rules
set local role authenticated;
select pg_temp.as_user('ann');
select throws_ok($$select submit_listing(gen_random_uuid(), pg_temp.ev(), 'event')$$, 'P0001', 'invalid_kind', 'submit_listing still refuses the event kind');
select is(pg_temp.errs('{}'), null, 'An event without a source link is accepted');
select is(pg_temp.errs('{}', 'listing'), '{"source":"invalid"}'::jsonb, 'A plain listing still needs its source link');
select is(pg_temp.errs('{}', 'local_spot'), '{"source":"invalid"}'::jsonb, 'So does a local spot');
select is(pg_temp.errs('{"image_url":"https://x.test/cover.jpg"}'), '{"photo_confirmed":"required"}'::jsonb, 'A cover photo needs the confirmation that it may be shared');
select is(pg_temp.errs('{"image_url":"https://x.test/cover.jpg","photo_confirmed":true}'), null, 'A confirmed cover photo is accepted');
select is(pg_temp.errs(pg_temp.sessions('[{"start_local":"2020-01-04T19:00","end_local":"2020-01-04T21:00"}]')), '{"sessions":"in_the_past"}'::jsonb, 'A start in the past is refused');
select is(pg_temp.errs(pg_temp.sessions('[{"start_local":"2099-03-14T02:30","end_local":"2099-03-14T04:00"}]')), null, 'A far-future date outside a daylight-saving gap is fine');
select is(pg_temp.errs(pg_temp.sessions('[{"start_local":"2027-03-14T02:30","end_local":"2027-03-14T04:00"}]')), '{"sessions":"no_such_time"}'::jsonb, '2:30 AM on the spring-forward Sunday does not exist');
select is(pg_temp.errs(pg_temp.sessions('[{"start_local":"2027-03-14T01:30","end_local":"2027-03-14T02:30"}]')), '{"sessions":"no_such_time"}'::jsonb, 'Neither does an end time in the gap');
select is(pg_temp.errs(pg_temp.sessions('[{"start_local":"2027-11-07T01:30","end_local":"2027-11-07T03:00"}]')), null, 'The repeated fall-back hour exists');
select is(pg_temp.errs(pg_temp.sessions('[{"start_local":"2099-05-04T21:00","end_local":"2099-05-04T19:00"}]')), '{"sessions":"invalid"}'::jsonb, 'An end before the start is refused');
select is(pg_temp.errs(pg_temp.sessions('[{"start_local":"2099-05-04T19:00","end_local":"2099-05-04T21:00"},{"start_local":"2099-05-05T19:00","end_local":"2099-05-05T21:00"}]')),
  '{"sessions":"invalid"}'::jsonb, 'An event is one session');
select is(pg_temp.errs('{"timing_kind":"flexible","hours_text":"Anytime"}'), '{"sessions":"invalid"}'::jsonb, 'An event has a fixed time');
select is(pg_temp.errs('{"name":""}'), '{"name":"required"}'::jsonb, 'The shared field rules still apply');

-- Submitting is idempotent, and a client cannot name a host
select pg_temp.set_id('ev', submit_event(pg_temp.id('k1'), pg_temp.ev(jsonb_build_object('host_id', pg_temp.id('bob'), 'added_by', pg_temp.id('bob'), 'origin', 'local_spot'))));
select is(submit_event(pg_temp.id('k1'), pg_temp.ev(jsonb_build_object('host_id', pg_temp.id('bob'), 'added_by', pg_temp.id('bob'), 'origin', 'local_spot'))), pg_temp.get('ev'), 'The same key returns the same submission');
select throws_ok($$select submit_event(pg_temp.id('k1'), pg_temp.ev('{"name":"Another Name"}'))$$, 'P0001', 'client_key_conflict', 'The same key with a different request is refused');
reset role;
select is((select kind || ':' || state || ':' || author_id::text from submissions where id = pg_temp.get('ev')), 'event:pending:' || pg_temp.id('ann')::text, 'The event waits for review under its author');
select ok(not (select payload ? 'host_id' or payload ? 'added_by' or payload ? 'origin' from submissions where id = pg_temp.get('ev')), 'Host and origin keys sent by the client are dropped');
select is((select count(*) from experiences where name = 'Climbing Club Intro Night'), 0::bigint, 'Nothing is published before approval');

-- Who sees what while pending
set local role authenticated;
select pg_temp.as_user('bob');
select is((select count(*) from submissions), 0::bigint, 'Another user does not see the pending event');
select throws_ok($$select review_submission(pg_temp.get('ev'), 'approve')$$, '42501', 'not_reviewer', 'A non-reviewer cannot approve');
select pg_temp.as_user('ann');
select is((select count(*) from submissions where id = pg_temp.get('ev')), 1::bigint, 'The author sees it');
select throws_ok($$select review_submission(pg_temp.get('ev'), 'approve')$$, '42501', 'not_reviewer', 'The author cannot approve their own event');
select pg_temp.as_user('rev');
select is((select count(*) from submissions where id = pg_temp.get('ev')), 1::bigint, 'A reviewer sees it');

-- Needs changes, then resubmit
select lives_ok($$select review_submission(pg_temp.get('ev'), 'needs_changes', 'Add the room number')$$, 'A reviewer asks for changes');
select pg_temp.as_user('bob');
select throws_ok($$select submit_event(gen_random_uuid(), pg_temp.ev(jsonb_build_object('submission_id', pg_temp.get('ev'))))$$, 'P0001', 'submission_not_found', 'Only the author resubmits');
select pg_temp.as_user('ann');
select throws_ok($$select submit_listing(gen_random_uuid(), pg_temp.ev(jsonb_build_object('submission_id', pg_temp.get('ev'), 'source', 'https://example.com/p')))$$, 'P0001', 'kind_mismatch', 'An event is not resubmitted as a listing');
select is(submit_event(gen_random_uuid(), pg_temp.ev(jsonb_build_object('submission_id', pg_temp.get('ev'), 'address', '979 Springdale Rd, room 2'))), pg_temp.get('ev'), 'Resubmitting returns the same submission');
select is((select state from submissions where id = pg_temp.get('ev')), 'pending', 'It is pending again');
select is((select count(*) from experiences where name = 'Climbing Club Intro Night'), 0::bigint, 'Still not published');

-- Approval publishes it with its poster as host
select pg_temp.as_user('rev');
select lives_ok($$select review_submission(pg_temp.get('ev'), 'approve')$$, 'A reviewer approves it');
select pg_temp.as_user('cat');
select is((select host_id::text || ':' || status || ':' || origin || ':' || source from experiences where name = 'Climbing Club Intro Night'),
  pg_temp.id('ann')::text || ':published:catalog:Posted on Sidequest', 'Anyone reads it, with the poster as host');
select is((select address from experiences where name = 'Climbing Club Intro Night'), '979 Springdale Rd, room 2', 'The resubmitted text is what went live');
select is((select added_by from experiences where name = 'Climbing Club Intro Night'), null, 'It is not a local spot');

-- Rejected never appears; other kinds get no host
select pg_temp.as_user('bob');
select pg_temp.set_id('bad', submit_event(pg_temp.id('k2'), pg_temp.ev('{"name":"Not An Event"}')));
select pg_temp.as_user('rev');
select lives_ok($$select review_submission(pg_temp.get('bad'), 'reject', 'Not a public event')$$, 'A reviewer rejects it');
select pg_temp.as_user('cat');
select pg_temp.set_id('plain', submit_listing(pg_temp.id('k3'), pg_temp.ev('{"name":"Plain Listing","source":"https://example.com/p"}'), 'listing'));
select pg_temp.as_user('rev');
select review_submission(pg_temp.get('plain'), 'approve');
reset role;
select is((select count(*) from experiences where name = 'Not An Event'), 0::bigint, 'A rejected event never appears');
select is((select host_id from experiences where name = 'Plain Listing'), null, 'A plain listing has no host');
select is((select source from experiences where name = 'Plain Listing'), 'https://example.com/p', 'A plain listing keeps its source');

-- The organizer page shows a host's published events, and nobody else's name
set local role authenticated;
select pg_temp.as_user('cat');
select is((select get_organizer(pg_temp.id('ann')) ->> 'display_name'), 'Ann Author', 'The organizer page names the host');
select is((select jsonb_array_length(get_organizer(pg_temp.id('ann')) -> 'events')), 1, 'It lists their published event');
select is((select get_organizer(pg_temp.id('ann')) -> 'events' -> 0 ->> 'name'), 'Climbing Club Intro Night', 'By name');
select ok((select (get_organizer(pg_temp.id('ann')) -> 'events' -> 0 ->> 'starts_at')::timestamptz > now()), 'With its start, so the page can split upcoming from past');
select throws_ok($$select get_organizer(pg_temp.id('bob'))$$, 'P0002', 'organizer_not_found', 'A person whose only event was rejected has no organizer page');
select throws_ok($$select get_organizer(pg_temp.id('cat'))$$, 'P0002', 'organizer_not_found', 'Approving a plain listing makes nobody a host');
reset role;
update experiences set status = 'hidden' where host_id = pg_temp.id('ann');
set local role authenticated;
select pg_temp.as_user('cat');
select throws_ok($$select get_organizer(pg_temp.id('ann'))$$, 'P0002', 'organizer_not_found', 'An event taken down leaves the page');

select * from finish();
rollback;
