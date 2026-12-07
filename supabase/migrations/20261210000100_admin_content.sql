-- Admin content dashboard backend (decision D12: an admin is a row in private.reviewers).
-- 1. Experience status gains 'draft' and 'hidden' next to 'published' and 'removed', enforced by a check constraint.
--    Every reader of the catalog already filters on status = 'published' (the catalog RLS policy, saves, picks, plans,
--    rounds, bucket list, public reviews, local spots), so draft and hidden rows reach no user. The one gap was
--    collection_items, which listed the ids of unpublished experiences; its policy now needs a visible experience.
-- 2. Admin writes are RPCs that refuse non-admins with not_reviewer (42501) and log one row to a table no client reads.
-- 3. Catalog create/update/status, seasonal collections, and read-only moderation lists. Moderation writes stay with
--    review_submission, remove_local_spot and hide_public_review.
begin;

alter table public.experiences
  add constraint experiences_status_check check (status in ('draft', 'published', 'hidden', 'removed'));

-- Items follow their collection and must point at an experience the reader can see (catalog policy applies inside).
drop policy in_season_collection_items on public.collection_items;
create policy in_season_collection_items on public.collection_items for select to authenticated
  using (exists (select 1 from public.collections c where c.id = collection_id)
    and exists (select 1 from public.experiences e where e.id = experience_id));

-- Append-only: only the admin functions below write it. Holds names and field names, no free-text user content.
create table private.admin_content_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  entity text not null, entity_id uuid, action text not null, detail jsonb,
  created_at timestamptz not null default now()
);
revoke all on table private.admin_content_log from public, anon, authenticated;

-- Remembers each accepted create, so a retry returns the same row and a reused key with another payload is refused.
create table private.admin_requests (
  client_key uuid primary key, actor_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null, result_id uuid not null, payload_hash text not null
);
revoke all on table private.admin_requests from public, anon, authenticated;

-- Signed-in profile first (28000 / profile_required), then the admin check.
create function private.require_admin() returns uuid
language plpgsql set search_path = '' as $$
declare uid uuid := public.require_profile();
begin
  if not private.is_reviewer() then raise exception 'not_reviewer' using errcode = '42501'; end if;
  return uid;
end $$;
revoke all on function private.require_admin() from public, anon, authenticated;

create function private.admin_log(actor uuid, entity text, entity_id uuid, action text, detail jsonb default null) returns void
language sql set search_path = '' as $$
  insert into private.admin_content_log (actor_id, entity, entity_id, action, detail) values (actor, entity, entity_id, action, detail);
$$;
revoke all on function private.admin_log(uuid, text, uuid, text, jsonb) from public, anon, authenticated;

-- True for admins, false for everyone else; the dashboard uses it to decide whether to show itself.
create function public.admin_whoami() returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_profile();
  return private.is_reviewer();
end $$;
revoke all on function public.admin_whoami() from public, anon;
grant execute on function public.admin_whoami() to authenticated;

-- Keeps the form fields only and treats null and blank text as "not given", so the dashboard can send every input.
-- origin and added_by are not form fields: an admin edit never changes who owns a local spot.
create function private.admin_clean_payload(pl jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, v), '{}') from jsonb_each(pl) f(k, v)
  where k in ('name', 'description', 'category', 'address', 'meeting_point', 'lat', 'lng', 'timing_kind', 'sessions',
              'hours_text', 'duration_min', 'price_kind', 'price_min', 'price_max', 'source', 'image_url', 'area',
              'provider_name', 'booking_required', 'booking_url', 'checked_on', 'status')
    and jsonb_typeof(v) <> 'null' and not (jsonb_typeof(v) = 'string' and btrim(v #>> '{}') = '')
$$;
revoke all on function private.admin_clean_payload(jsonb) from public, anon, authenticated;

-- listing_errors plus the catalog-only fields. Two of its rules assume a suggestion: source must be a URL (catalog
-- rows may carry PLACEHOLDER: text, AGENTS.md rule 9) and duration_min is required (seeded rows have none).
create function private.admin_experience_errors(pl jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  c jsonb := private.admin_clean_payload(pl);
  e jsonb := private.listing_errors(private.admin_clean_payload(pl) || '{"source":"https://x.invalid"}'::jsonb);
  s text := btrim(coalesce(c ->> 'source', ''));
begin
  if not (c ? 'duration_min') then e := e - 'duration_min'; end if;
  if s = '' then e := e || '{"source":"required"}';
  elsif length(s) > 500 then e := e || '{"source":"too_long"}';
  elsif s !~ '^PLACEHOLDER:' and s !~ '^https?://\S+$' then e := e || '{"source":"invalid"}';
  end if;
  if length(coalesce(c ->> 'area', '')) > 100 then e := e || '{"area":"too_long"}'; end if;
  if length(coalesce(c ->> 'provider_name', '')) > 200 then e := e || '{"provider_name":"too_long"}'; end if;
  if c ? 'booking_required' and jsonb_typeof(c -> 'booking_required') <> 'boolean' then e := e || '{"booking_required":"invalid"}'; end if;
  if c ? 'booking_url' and (coalesce(c ->> 'booking_url', '') !~ '^https?://\S+$' or length(c ->> 'booking_url') > 500) then
    e := e || '{"booking_url":"invalid"}';
  end if;
  if c ? 'checked_on' then
    begin
      if jsonb_typeof(c -> 'checked_on') <> 'string' or (c ->> 'checked_on') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'x'; end if;
      perform (c ->> 'checked_on')::date;
    exception when others then e := e || '{"checked_on":"invalid"}';
    end;
  end if;
  if c ? 'status' and (c ->> 'status') not in ('draft', 'published', 'hidden') then e := e || '{"status":"invalid"}'; end if;
  return e;
end $$;
revoke all on function private.admin_experience_errors(jsonb) from public, anon, authenticated;

-- Every status, newest-edit order does not matter: the table is browsed by name. search matches name, category or area.
create function public.admin_list_experiences(search text default null, status text default null,
  placeholder_only boolean default false, lim integer default 50, off integer default 0)
returns setof public.experiences
language plpgsql stable security definer set search_path = '' as $$
declare q text := nullif(btrim(coalesce(search, '')), '');
begin
  perform private.require_admin();
  if admin_list_experiences.status is not null and admin_list_experiences.status not in ('draft', 'published', 'hidden', 'removed') then
    raise exception 'invalid_status' using errcode = 'P0001';
  end if;
  if q is not null then q := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%'; end if;
  return query
    select x.* from public.experiences x
    where (q is null or x.name ilike q or x.category ilike q or x.area ilike q)
      and (admin_list_experiences.status is null or x.status = admin_list_experiences.status)
      and (not coalesce(placeholder_only, false) or x.source like 'PLACEHOLDER:%')
    order by x.name, x.id
    limit least(greatest(coalesce(lim, 50), 1), 200) offset greatest(coalesce(off, 0), 0);
end $$;
revoke all on function public.admin_list_experiences(text, text, boolean, integer, integer) from public, anon;
grant execute on function public.admin_list_experiences(text, text, boolean, integer, integer) to authenticated;

create function public.admin_get_experience(id uuid) returns public.experiences
language plpgsql stable security definer set search_path = '' as $$
declare ex public.experiences;
begin
  perform private.require_admin();
  select * into ex from public.experiences x where x.id = admin_get_experience.id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  return ex;
end $$;
revoke all on function public.admin_get_experience(uuid) from public, anon;
grant execute on function public.admin_get_experience(uuid) to authenticated;

-- Create (id null, needs client_key) or replace the whole form (id given, needs expected_version). A bad payload raises
-- invalid_listing with every failing field in DETAIL as JSON, like submit_listing. An update that omits status keeps it;
-- a create without one is a draft. Other optional fields that are missing become null. Removed rows stay with
-- remove_local_spot. Price and timing are normalised the way review_submission does.
create function public.admin_save_experience(client_key uuid, payload jsonb, id uuid default null, expected_version integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  c jsonb;
  errs jsonb;
  fixed boolean;
  hash text;
  req private.admin_requests;
  old public.experiences;
  ex public.experiences;
  changed jsonb;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then raise exception 'invalid_payload' using errcode = 'P0001'; end if;
  c := private.admin_clean_payload(payload);
  fixed := c ->> 'timing_kind' = 'fixed';

  if admin_save_experience.id is null then
    if client_key is null then raise exception 'invalid_client_key' using errcode = 'P0001'; end if;
    hash := md5(jsonb_build_array('experience', c)::text);
    perform pg_advisory_xact_lock(hashtextextended('admin_requests:' || client_key::text, 0));
    select * into req from private.admin_requests r where r.client_key = admin_save_experience.client_key;
    if found then
      if req.actor_id <> uid or req.kind <> 'experience' or req.payload_hash <> hash then
        raise exception 'client_key_reused' using errcode = 'P0001';
      end if;
      select * into ex from public.experiences x where x.id = req.result_id;
      return jsonb_build_object('id', ex.id, 'version', ex.version);
    end if;
  else
    if expected_version is null then raise exception 'expected_version_required' using errcode = 'P0001'; end if;
    select * into old from public.experiences x where x.id = admin_save_experience.id for update;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
    if old.status = 'removed' then raise exception 'experience_removed' using errcode = 'P0001'; end if;
    if old.version <> expected_version then raise exception 'version_conflict' using errcode = '40001'; end if;
  end if;

  errs := private.admin_experience_errors(c);
  if errs <> '{}' then raise exception 'invalid_listing' using errcode = 'P0001', detail = errs::text; end if;

  if admin_save_experience.id is null then
    insert into public.experiences (name, category, description, lat, lng, area, image_url, address, provider_name, price_kind,
        price_min, price_max, timing_kind, sessions, hours_text, duration_min, meeting_point, booking_required, booking_url,
        source, checked_on, status)
      values (btrim(c ->> 'name'), c ->> 'category', btrim(c ->> 'description'), (c ->> 'lat')::double precision,
        (c ->> 'lng')::double precision, btrim(c ->> 'area'), c ->> 'image_url', btrim(c ->> 'address'), btrim(c ->> 'provider_name'),
        c ->> 'price_kind',
        case c ->> 'price_kind' when 'free' then 0 when 'unknown' then null else (c ->> 'price_min')::numeric end,
        case c ->> 'price_kind' when 'free' then 0 when 'unknown' then null
          else coalesce((c ->> 'price_max')::numeric, (c ->> 'price_min')::numeric) end,
        c ->> 'timing_kind', case when fixed then c -> 'sessions' end, case when not fixed then btrim(c ->> 'hours_text') end,
        (c ->> 'duration_min')::integer, btrim(c ->> 'meeting_point'), (c ->> 'booking_required')::boolean, c ->> 'booking_url',
        btrim(c ->> 'source'), (c ->> 'checked_on')::date, coalesce(c ->> 'status', 'draft'))
      returning * into ex;
    insert into private.admin_requests (client_key, actor_id, kind, result_id, payload_hash) values (client_key, uid, 'experience', ex.id, hash);
    perform private.admin_log(uid, 'experience', ex.id, 'create', jsonb_build_object('name', ex.name, 'status', ex.status));
  else
    update public.experiences x set name = btrim(c ->> 'name'), category = c ->> 'category', description = btrim(c ->> 'description'),
        lat = (c ->> 'lat')::double precision, lng = (c ->> 'lng')::double precision, area = btrim(c ->> 'area'),
        image_url = c ->> 'image_url', address = btrim(c ->> 'address'), provider_name = btrim(c ->> 'provider_name'),
        price_kind = c ->> 'price_kind',
        price_min = case c ->> 'price_kind' when 'free' then 0 when 'unknown' then null else (c ->> 'price_min')::numeric end,
        price_max = case c ->> 'price_kind' when 'free' then 0 when 'unknown' then null
          else coalesce((c ->> 'price_max')::numeric, (c ->> 'price_min')::numeric) end,
        timing_kind = c ->> 'timing_kind', sessions = case when fixed then c -> 'sessions' end,
        hours_text = case when not fixed then btrim(c ->> 'hours_text') end, duration_min = (c ->> 'duration_min')::integer,
        meeting_point = btrim(c ->> 'meeting_point'), booking_required = (c ->> 'booking_required')::boolean,
        booking_url = c ->> 'booking_url', source = btrim(c ->> 'source'), checked_on = (c ->> 'checked_on')::date,
        status = coalesce(c ->> 'status', old.status), version = old.version + 1
      where x.id = old.id returning * into ex;
    select coalesce(jsonb_agg(k order by k), '[]') into changed from jsonb_object_keys(to_jsonb(ex)) k
      where k <> 'version' and to_jsonb(ex) -> k is distinct from to_jsonb(old) -> k;
    perform private.admin_log(uid, 'experience', ex.id, 'update', jsonb_build_object('name', ex.name, 'version', ex.version, 'changed', changed));
  end if;
  return jsonb_build_object('id', ex.id, 'version', ex.version);
end $$;
revoke all on function public.admin_save_experience(uuid, jsonb, uuid, integer) from public, anon;
grant execute on function public.admin_save_experience(uuid, jsonb, uuid, integer) to authenticated;

-- draft, published or hidden. Asking for the status a row already has changes nothing, so a retry is safe.
create function public.admin_set_experience_status(id uuid, status text, expected_version integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  old public.experiences;
  v integer;
begin
  if status is null or status not in ('draft', 'published', 'hidden') then raise exception 'invalid_status' using errcode = 'P0001'; end if;
  select * into old from public.experiences x where x.id = admin_set_experience_status.id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if old.status = 'removed' then raise exception 'experience_removed' using errcode = 'P0001'; end if;
  if old.status = admin_set_experience_status.status then return old.version; end if;
  if expected_version is distinct from old.version then raise exception 'version_conflict' using errcode = '40001'; end if;
  update public.experiences x set status = admin_set_experience_status.status, version = x.version + 1
    where x.id = old.id returning x.version into v;
  perform private.admin_log(uid, 'experience', old.id, 'status', jsonb_build_object('name', old.name, 'from', old.status,
    'to', admin_set_experience_status.status, 'version', v));
  return v;
end $$;
revoke all on function public.admin_set_experience_status(uuid, text, integer) from public, anon;
grant execute on function public.admin_set_experience_status(uuid, text, integer) to authenticated;

-- Collections: all seasons, newest first. experience_ids includes unpublished listings, which readers never see.
create function public.admin_list_collections() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'curator_name', c.curator_name, 'starts_on', c.starts_on,
        'ends_on', c.ends_on, 'review_on', c.review_on, 'item_count', coalesce(cardinality(i.ids), 0),
        'experience_ids', to_jsonb(coalesce(i.ids, '{}'::uuid[]))) order by c.starts_on desc, c.id)
    from public.collections c
    left join lateral (select array_agg(ci.experience_id order by ci.experience_id) ids
      from public.collection_items ci where ci.collection_id = c.id) i on true), '[]'::jsonb);
end $$;
revoke all on function public.admin_list_collections() from public, anon;
grant execute on function public.admin_list_collections() to authenticated;

-- Create (id null, needs client_key) or update. Field errors come back together as invalid_collection with a JSON map.
create function public.admin_save_collection(client_key uuid, name text, curator_name text, starts_on date, ends_on date,
  review_on date, id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  n text := btrim(coalesce(name, ''));
  cur text := btrim(coalesce(curator_name, ''));
  errs jsonb := '{}';
  hash text;
  req private.admin_requests;
  cid uuid;
begin
  if length(n) = 0 then errs := errs || '{"name":"required"}'; elsif length(n) > 100 then errs := errs || '{"name":"too_long"}'; end if;
  if length(cur) = 0 then errs := errs || '{"curator_name":"required"}'; elsif length(cur) > 100 then errs := errs || '{"curator_name":"too_long"}'; end if;
  if starts_on is null then errs := errs || '{"starts_on":"required"}'; end if;
  if ends_on is null then errs := errs || '{"ends_on":"required"}';
  elsif starts_on is not null and ends_on < starts_on then errs := errs || '{"ends_on":"invalid"}'; end if;
  if review_on is null then errs := errs || '{"review_on":"required"}'; end if;

  if admin_save_collection.id is null then
    if client_key is null then raise exception 'invalid_client_key' using errcode = 'P0001'; end if;
    hash := md5(jsonb_build_array('collection', n, cur, starts_on, ends_on, review_on)::text);
    perform pg_advisory_xact_lock(hashtextextended('admin_requests:' || client_key::text, 0));
    select * into req from private.admin_requests r where r.client_key = admin_save_collection.client_key;
    if found then
      if req.actor_id <> uid or req.kind <> 'collection' or req.payload_hash <> hash then
        raise exception 'client_key_reused' using errcode = 'P0001';
      end if;
      return req.result_id;
    end if;
  end if;
  if errs <> '{}' then raise exception 'invalid_collection' using errcode = 'P0001', detail = errs::text; end if;

  if admin_save_collection.id is null then
    insert into public.collections (name, curator_name, starts_on, ends_on, review_on) values (n, cur, starts_on, ends_on, review_on)
      returning collections.id into cid;
    insert into private.admin_requests (client_key, actor_id, kind, result_id, payload_hash) values (client_key, uid, 'collection', cid, hash);
    perform private.admin_log(uid, 'collection', cid, 'create', jsonb_build_object('name', n));
  else
    update public.collections c set name = n, curator_name = cur, starts_on = admin_save_collection.starts_on,
        ends_on = admin_save_collection.ends_on, review_on = admin_save_collection.review_on
      where c.id = admin_save_collection.id returning c.id into cid;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
    perform private.admin_log(uid, 'collection', cid, 'update', jsonb_build_object('name', n));
  end if;
  return cid;
end $$;
revoke all on function public.admin_save_collection(uuid, text, text, date, date, date, uuid) from public, anon;
grant execute on function public.admin_save_collection(uuid, text, text, date, date, date, uuid) to authenticated;

-- Items go with it (on delete cascade); the experiences stay.
create function public.admin_delete_collection(id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  nm text;
begin
  delete from public.collections c where c.id = admin_delete_collection.id returning c.name into nm;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform private.admin_log(uid, 'collection', admin_delete_collection.id, 'delete', jsonb_build_object('name', nm));
end $$;
revoke all on function public.admin_delete_collection(uuid) from public, anon;
grant execute on function public.admin_delete_collection(uuid) to authenticated;

-- Replaces the whole set. Drafts and hidden listings may be added ahead of publishing (readers still only see published
-- ones); a missing or removed experience refuses the call with experience_unavailable and changes nothing.
create function public.admin_set_collection_items(collection_id uuid, experience_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_admin();
  ids uuid[];
begin
  perform 1 from public.collections c where c.id = admin_set_collection_items.collection_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if experience_ids is null or array_position(experience_ids, null) is not null then
    raise exception 'invalid_experience_ids' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(distinct e), '{}') into ids from unnest(experience_ids) e;
  if (select count(*) from public.experiences x where x.id = any(ids) and x.status <> 'removed') <> cardinality(ids) then
    raise exception 'experience_unavailable' using errcode = 'P0001';
  end if;
  delete from public.collection_items i where i.collection_id = admin_set_collection_items.collection_id and i.experience_id <> all(ids);
  insert into public.collection_items (collection_id, experience_id)
    select admin_set_collection_items.collection_id, e from unnest(ids) e on conflict do nothing;
  perform private.admin_log(uid, 'collection', admin_set_collection_items.collection_id, 'items', jsonb_build_object('count', cardinality(ids)));
end $$;
revoke all on function public.admin_set_collection_items(uuid, uuid[]) from public, anon;
grant execute on function public.admin_set_collection_items(uuid, uuid[]) to authenticated;

-- Moderation reads. state: pending (default, oldest first), approved, needs_changes, rejected, or all (pending first,
-- then newest). The author is a display name only.
create function public.admin_list_submissions(state text default 'pending', lim integer default 50) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if admin_list_submissions.state is null or admin_list_submissions.state not in ('pending', 'approved', 'needs_changes', 'rejected', 'all') then
    raise exception 'invalid_state' using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', q.id, 'kind', q.kind, 'state', q.state, 'payload', q.payload, 'reason', q.reason,
        'experience_id', q.experience_id, 'author', q.author, 'created_at', q.created_at)
      order by (q.state <> 'pending'), case when q.state = 'pending' then extract(epoch from q.created_at) end, q.created_at desc, q.id)
    from (select s.*, a.display_name as author
      from public.submissions s left join public.profiles a on a.id = s.author_id
      where admin_list_submissions.state = 'all' or s.state = admin_list_submissions.state
      order by (s.state <> 'pending'), case when s.state = 'pending' then extract(epoch from s.created_at) end, s.created_at desc, s.id
      limit least(greatest(coalesce(lim, 50), 1), 200)) q), '[]'::jsonb);
end $$;
revoke all on function public.admin_list_submissions(text, integer) from public, anon;
grant execute on function public.admin_list_submissions(text, integer) to authenticated;

-- Newest first. version is the one the reporter saw; current_version is the listing now, so stale reports are visible.
create function public.admin_list_listing_reports(lim integer default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object('experience_id', q.experience_id, 'experience_name', q.name, 'version', q.version,
        'current_version', q.current_version, 'issue', q.issue, 'reporter', q.reporter, 'created_at', q.created_at)
      order by q.created_at desc, q.experience_id)
    from (select r.experience_id, e.name, r.version, e.version as current_version, r.issue, p.display_name as reporter, r.created_at
      from public.listing_reports r join public.experiences e on e.id = r.experience_id
      left join public.profiles p on p.id = r.user_id
      order by r.created_at desc, r.experience_id
      limit least(greatest(coalesce(lim, 100), 1), 200)) q), '[]'::jsonb);
end $$;
revoke all on function public.admin_list_listing_reports(integer) from public, anon;
grant execute on function public.admin_list_listing_reports(integer) to authenticated;

-- Open local-spot removal requests, oldest first.
create function public.admin_list_removal_requests() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object('experience_id', r.experience_id, 'experience_name', e.name, 'status', e.status,
        'requested_by', p.display_name, 'created_at', r.created_at) order by r.created_at, r.experience_id)
    from public.local_spot_removal_requests r join public.experiences e on e.id = r.experience_id
    left join public.profiles p on p.id = r.requested_by), '[]'::jsonb);
end $$;
revoke all on function public.admin_list_removal_requests() from public, anon;
grant execute on function public.admin_list_removal_requests() to authenticated;

-- Live reviews only (not retracted, not expired), newest first; hidden ones too when include_hidden. The author is a
-- display name; plan and user ids stay out.
create function public.admin_list_public_reviews(include_hidden boolean default false, lim integer default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', q.id, 'experience_id', q.experience_id, 'experience_name', q.name, 'stars', q.stars,
        'tags', q.tags, 'comment', q.comment, 'author', q.author, 'published_at', q.published_at, 'expires_at', q.expires_at,
        'hidden_at', q.hidden_at) order by q.published_at desc, q.id desc)
    from (select r.id, r.experience_id, e.name, r.stars, r.tags, r.comment, p.display_name as author, r.published_at, r.expires_at, r.hidden_at
      from public.public_reviews r join public.experiences e on e.id = r.experience_id
      left join public.profiles p on p.id = r.author_id
      where r.retracted_at is null and r.expires_at > now() and (coalesce(include_hidden, false) or r.hidden_at is null)
      order by r.published_at desc, r.id desc
      limit least(greatest(coalesce(lim, 100), 1), 200)) q), '[]'::jsonb);
end $$;
revoke all on function public.admin_list_public_reviews(boolean, integer) from public, anon;
grant execute on function public.admin_list_public_reviews(boolean, integer) to authenticated;

commit;
