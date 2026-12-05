-- TEC-177 (D4 backend): personal event publishing (decision D24).
-- A third kind of submission, 'event', for a signed-in person posting their own event, sent with submit_event. It
-- goes through the same review queue. Approval publishes the event as an experience and records its poster in
-- experiences.host_id, set here by the reviewer path and nowhere else, so a client can never claim a host. The poster
-- is the host for this release (no organization posting). submit_listing keeps its signature and accepted kinds.
-- get_organizer serves the public organizer page: a host's name and their published events.
begin;

alter table public.submissions drop constraint submissions_kind_check,
  add constraint submissions_kind_check check (kind in ('listing', 'local_spot', 'event'));
alter table public.experiences add column host_id uuid references public.profiles(id) on delete set null;
create index experiences_host on public.experiences(host_id, id) where host_id is not null;

-- The extra rules for an event, on top of private.listing_errors: one fixed session that exists on the Austin
-- clock (rule 4: 2:30 AM on the spring-forward Sunday does not) and starts in the future. Returns {field: code}.
create function private.event_errors(pl jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  s jsonb := pl -> 'sessions';
  st text;
  en text;
  ts_re constant text := '^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$';
begin
  if (pl ->> 'timing_kind') is distinct from 'fixed' or jsonb_typeof(s) is distinct from 'array' or jsonb_array_length(s) <> 1 then
    return '{"sessions":"invalid"}';
  end if;
  st := s -> 0 ->> 'start_local';
  en := s -> 0 ->> 'end_local';
  -- A malformed time is already reported by private.listing_errors.
  if coalesce(st, '') !~ ts_re or coalesce(en, '') !~ ts_re then return '{}'; end if;
  if (st::timestamp at time zone 'America/Chicago') at time zone 'America/Chicago' <> st::timestamp
     or (en::timestamp at time zone 'America/Chicago') at time zone 'America/Chicago' <> en::timestamp then
    return '{"sessions":"no_such_time"}';
  end if;
  if (st::timestamp at time zone 'America/Chicago') <= now() then return '{"sessions":"in_the_past"}'; end if;
  return '{}';
end $$;
revoke all on function private.event_errors(jsonb) from public, anon, authenticated;

-- The body submit_listing had, moved here so submit_event can share it. kinds is what the public caller accepts:
-- submit_listing still takes only 'listing' and 'local_spot', so its contract and tests are unchanged. An event may
-- leave out the source link.
create function private.submit_submission(client_key uuid, payload jsonb, kind text, kinds text[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid;
  clean jsonb;
  errs jsonb;
  req private.submit_listing_requests;
  hash text;
  sub public.submissions;
  exp_id uuid;
  sub_id uuid;
  want text := coalesce(submit_submission.kind, 'listing');
  want_origin text;
begin
  perform public.require_profile();
  uid := (select auth.uid());
  if client_key is null then raise exception 'invalid_client_key' using errcode = 'P0001'; end if;
  if payload is null or jsonb_typeof(payload) <> 'object' then raise exception 'invalid_payload' using errcode = 'P0001'; end if;
  if not (want = any(kinds)) then raise exception 'invalid_kind' using errcode = 'P0001'; end if;
  want_origin := case when want = 'local_spot' then 'local_spot' else 'catalog' end;
  begin
    exp_id := nullif(payload ->> 'experience_id', '')::uuid;
    sub_id := nullif(payload ->> 'submission_id', '')::uuid;
  exception when invalid_text_representation then raise exception 'invalid_payload' using errcode = 'P0001';
  end;
  select coalesce(jsonb_object_agg(k, v), '{}') into clean from jsonb_each(payload) f(k, v)
    where k in ('name', 'description', 'category', 'address', 'meeting_point', 'lat', 'lng', 'timing_kind', 'sessions',
                'hours_text', 'duration_min', 'price_kind', 'price_min', 'price_max', 'source', 'image_url')
       or (k = 'photo_confirmed' and want in ('local_spot', 'event'));
  -- A listing keeps the hash it always had, so a retry that straddles this migration still matches.
  hash := case when want = 'listing' then md5(jsonb_build_array(clean, exp_id, sub_id)::text)
               else md5(jsonb_build_array(clean, exp_id, sub_id, want)::text) end;

  perform pg_advisory_xact_lock(hashtextextended('submit_listing:' || client_key::text, 0));
  select * into req from private.submit_listing_requests r where r.client_key = submit_submission.client_key;
  if found then
    if req.user_id <> uid or req.payload_hash <> hash then raise exception 'client_key_conflict' using errcode = 'P0001'; end if;
    return req.submission_id;
  end if;

  -- A personal event carries no source link; the shared rules still want one, so they see a stand-in.
  errs := private.listing_errors(case when want = 'event' and not (clean ? 'source')
    then clean || '{"source":"https://sidequest.invalid/event"}'::jsonb else clean end);
  if want = 'event' then errs := errs || private.event_errors(clean); end if;
  -- A local spot or event with a photo needs the author's confirmation that they may share it (P2-11).
  if want in ('local_spot', 'event') and (clean -> 'image_url') is not null and (clean -> 'photo_confirmed') is distinct from 'true'::jsonb then
    errs := errs || '{"photo_confirmed":"required"}';
  end if;
  if errs <> '{}' then raise exception 'invalid_listing' using errcode = 'P0001', detail = errs::text; end if;

  if sub_id is not null then
    select * into sub from public.submissions s where s.id = sub_id and s.author_id = uid for update;
    if not found then raise exception 'submission_not_found' using errcode = 'P0001'; end if;
    if sub.state <> 'needs_changes' then raise exception 'not_resubmittable' using errcode = 'P0001'; end if;
    if sub.kind <> want then raise exception 'kind_mismatch' using errcode = 'P0001'; end if;
    update public.submissions s set payload = clean, state = 'pending', reason = null, reviewer_id = null, updated_at = now()
      where s.id = sub.id;
  else
    if (select count(*) from public.submissions s where s.author_id = uid and s.state in ('pending', 'needs_changes')) >= 10 then
      raise exception 'too_many_open' using errcode = 'P0001';
    end if;
    if exp_id is not null and not exists (
      select 1 from public.submissions s join public.experiences x on x.id = s.experience_id
        where s.author_id = uid and s.state = 'approved' and s.experience_id = exp_id and x.status = 'published') then
      raise exception 'not_your_listing' using errcode = '42501';
    end if;
    -- An edit stays the kind of thing it is: a local spot is edited as a local spot, a catalog listing as a listing.
    if exp_id is not null and (select x.origin from public.experiences x where x.id = exp_id) is distinct from want_origin then
      raise exception 'kind_mismatch' using errcode = 'P0001';
    end if;
    begin
      insert into public.submissions (author_id, experience_id, payload, client_key, kind)
        values (uid, exp_id, clean, client_key, want) returning * into sub;
    exception when unique_violation then
      raise exception 'edit_in_progress' using errcode = 'P0001';
    end;
  end if;
  insert into private.submit_listing_requests (client_key, user_id, submission_id, payload_hash) values (client_key, uid, sub.id, hash);
  return sub.id;
end $$;
revoke all on function private.submit_submission(uuid, jsonb, text, text[]) from public, anon, authenticated;

-- kind: 'listing' (default) or 'local_spot', as before.
create or replace function public.submit_listing(client_key uuid, payload jsonb, kind text default 'listing') returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  return private.submit_submission(client_key, payload, kind, array['listing', 'local_spot']);
end $$;
revoke all on function public.submit_listing(uuid, jsonb, text) from public, anon;
grant execute on function public.submit_listing(uuid, jsonb, text) to authenticated;

-- A personal event (D24). Same review queue, same idempotency and resubmit rules; payload.submission_id resubmits
-- an event that needs changes. The poster becomes the host only when a reviewer approves it.
create function public.submit_event(client_key uuid, payload jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  return private.submit_submission(client_key, payload, 'event', array['event']);
end $$;
revoke all on function public.submit_event(uuid, jsonb) from public, anon;
grant execute on function public.submit_event(uuid, jsonb) to authenticated;

-- Approving an event also records its poster as the host.
create or replace function public.review_submission(id uuid, decision text, reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid;
  sub public.submissions;
  why text := nullif(btrim(coalesce(reason, '')), '');
  pl jsonb;
  new_state text;
  exp_id uuid;
  fixed boolean;
begin
  perform public.require_profile();
  uid := (select auth.uid());
  if not private.is_reviewer() then raise exception 'not_reviewer' using errcode = '42501'; end if;
  new_state := case decision when 'approve' then 'approved' when 'needs_changes' then 'needs_changes' when 'reject' then 'rejected' end;
  if new_state is null then raise exception 'invalid_decision' using errcode = 'P0001'; end if;
  if new_state <> 'approved' and why is null then raise exception 'reason_required' using errcode = 'P0001'; end if;
  if length(why) > 500 then raise exception 'reason_too_long' using errcode = 'P0001'; end if;
  select * into sub from public.submissions s where s.id = review_submission.id for update;
  if not found then raise exception 'submission_not_found' using errcode = 'P0001'; end if;
  if sub.state <> 'pending' then
    if sub.state = new_state and sub.reviewer_id = uid then return; end if;
    raise exception 'not_pending' using errcode = 'P0001';
  end if;

  if new_state = 'approved' then
    pl := sub.payload;
    fixed := pl ->> 'timing_kind' = 'fixed';
    if sub.experience_id is null then
      insert into public.experiences (name, category, description, lat, lng, address, image_url, meeting_point, price_kind,
          price_min, price_max, timing_kind, sessions, hours_text, duration_min, source, checked_on, status, origin, added_by, host_id)
        values (btrim(pl ->> 'name'), pl ->> 'category', btrim(pl ->> 'description'), (pl ->> 'lat')::double precision,
          (pl ->> 'lng')::double precision, nullif(btrim(pl ->> 'address'), ''), pl ->> 'image_url', nullif(btrim(pl ->> 'meeting_point'), ''),
          pl ->> 'price_kind',
          case pl ->> 'price_kind' when 'free' then 0 when 'unknown' then null else (pl ->> 'price_min')::numeric end,
          case pl ->> 'price_kind' when 'free' then 0 when 'unknown' then null
            else coalesce((pl ->> 'price_max')::numeric, (pl ->> 'price_min')::numeric) end,
          pl ->> 'timing_kind', case when fixed then pl -> 'sessions' end, case when not fixed then btrim(pl ->> 'hours_text') end,
          (pl ->> 'duration_min')::integer, coalesce(pl ->> 'source', 'Posted on Sidequest'), (now() at time zone 'America/Chicago')::date, 'published',
          case sub.kind when 'local_spot' then 'local_spot' else 'catalog' end,
          case sub.kind when 'local_spot' then sub.author_id end,
          case sub.kind when 'event' then sub.author_id end)
        returning experiences.id into exp_id;
    else
      exp_id := sub.experience_id;
      update public.experiences x set name = btrim(pl ->> 'name'), category = pl ->> 'category',
          description = btrim(pl ->> 'description'), lat = (pl ->> 'lat')::double precision, lng = (pl ->> 'lng')::double precision,
          address = nullif(btrim(pl ->> 'address'), ''), image_url = pl ->> 'image_url', meeting_point = nullif(btrim(pl ->> 'meeting_point'), ''),
          price_kind = pl ->> 'price_kind',
          price_min = case pl ->> 'price_kind' when 'free' then 0 when 'unknown' then null else (pl ->> 'price_min')::numeric end,
          price_max = case pl ->> 'price_kind' when 'free' then 0 when 'unknown' then null
            else coalesce((pl ->> 'price_max')::numeric, (pl ->> 'price_min')::numeric) end,
          timing_kind = pl ->> 'timing_kind', sessions = case when fixed then pl -> 'sessions' end,
          hours_text = case when not fixed then btrim(pl ->> 'hours_text') end, duration_min = (pl ->> 'duration_min')::integer,
          source = coalesce(pl ->> 'source', x.source), checked_on = (now() at time zone 'America/Chicago')::date, version = x.version + 1
        where x.id = exp_id;
    end if;
    update public.submissions s set state = 'approved', experience_id = exp_id, reviewer_id = uid, reason = why, updated_at = now() where s.id = sub.id;
  else
    update public.submissions s set state = new_state, reviewer_id = uid, reason = why, updated_at = now() where s.id = sub.id;
  end if;
end $$;
revoke all on function public.review_submission(uuid, text, text) from public, anon;
grant execute on function public.review_submission(uuid, text, text) to authenticated;

-- The public organizer page (Figma 4197:3750). Returns {id, display_name, events: [...]} for a host with at least one
-- published event, oldest start first; the client splits upcoming from past. Anyone else, including a person who has
-- never had an event approved, is organizer_not_found, so this cannot be used to look up a profile's name.
create function public.get_organizer(host uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  events jsonb;
begin
  perform public.require_profile();
  select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'category', e.category, 'image_url', e.image_url,
      'price_kind', e.price_kind, 'price_min', e.price_min, 'price_max', e.price_max, 'starts_at', e.starts_at) order by e.starts_at, e.id)
    into events
    from (select x.*, case when x.timing_kind = 'fixed' and (x.sessions -> 0 ->> 'start_local') is not null
                  then (x.sessions -> 0 ->> 'start_local')::timestamp at time zone 'America/Chicago' end as starts_at
          from public.experiences x where x.host_id = get_organizer.host and x.status = 'published') e;
  if events is null then raise exception 'organizer_not_found' using errcode = 'P0002'; end if;
  return jsonb_build_object('id', host, 'display_name', (select p.display_name from public.profiles p where p.id = host), 'events', events);
end $$;
revoke all on function public.get_organizer(uuid) from public, anon;
grant execute on function public.get_organizer(uuid) to authenticated;

commit;
