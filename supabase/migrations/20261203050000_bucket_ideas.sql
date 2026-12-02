-- TEC-182 (U2 backend): personal and group bucket lists with free-text ideas.
-- Additive: bucket_items, set_bucket_item and group_bucket_list (the "Want to do someday" counts) are untouched.
-- bucket_ideas holds one row per idea: owned by one person (Mine, private) or by one group (shared), either a
-- catalog activity or free text, with at most one optional detail (cost, progress count or end date).
begin;

create table public.bucket_ideas (
  id uuid primary key default gen_random_uuid(),
  -- Scope: exactly one of owner_id (Mine) or group_id (group list).
  owner_id uuid references public.profiles(id) on delete cascade,
  group_id uuid references public.groups(id) on delete cascade,
  -- Detach, not delete: a group idea outlives its creator (Mine rows go with their owner via owner_id).
  created_by uuid references public.profiles(id) on delete set null,
  -- Catalog activity, or null for a free-text idea. The title is always kept (a snapshot for catalog ideas), so
  -- the idea survives its listing being removed.
  experience_id uuid references public.experiences(id) on delete set null,
  title text not null check (length(btrim(title)) between 1 and 120),
  -- At most one detail. Cost is whole cents; progress is done-of-total.
  cost_cents integer check (cost_cents between 0 and 100000000),
  progress_done integer check (progress_done >= 0),
  progress_total integer check (progress_total between 1 and 1000),
  ends_on date,
  done_at timestamptz,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  constraint bucket_ideas_one_scope check ((owner_id is not null) <> (group_id is not null)),
  constraint bucket_ideas_personal_owner check (owner_id is null or created_by is null or owner_id = created_by),
  constraint bucket_ideas_progress_pair check ((progress_done is null) = (progress_total is null)
    and (progress_done is null or progress_done <= progress_total)),
  constraint bucket_ideas_one_detail check (
    (cost_cents is not null)::int + (progress_total is not null)::int + (ends_on is not null)::int <= 1)
);
create index bucket_ideas_mine on public.bucket_ideas(owner_id, created_at desc, id desc) where owner_id is not null;
create index bucket_ideas_group on public.bucket_ideas(group_id, created_at desc, id desc) where group_id is not null;
create index bucket_ideas_experience on public.bucket_ideas(experience_id) where experience_id is not null;

alter table public.bucket_ideas enable row level security;
revoke all on table public.bucket_ideas from public, anon, authenticated;
grant select on table public.bucket_ideas to authenticated;
-- Mine is readable by its owner only. A group list is readable by active members only, so a removed or blocked
-- member loses it at once (private.is_group_member checks removed_at and blocked).
create policy own_bucket_ideas on public.bucket_ideas for select to authenticated
  using (owner_id = (select auth.uid()));
create policy member_bucket_ideas on public.bucket_ideas for select to authenticated
  using (group_id is not null and private.is_group_member(group_id));

-- Retry memory for set_bucket_idea: one row per client_key. Written only by that function.
create table private.bucket_idea_requests (
  client_key uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  payload_hash text not null,
  idea_id uuid not null references public.bucket_ideas(id) on delete cascade
);
revoke all on table private.bucket_idea_requests from public, anon, authenticated;

-- The JSON shape both RPCs return. ends_on is compared with today in America/Chicago (rule 4).
create function private.bucket_idea_json(i public.bucket_ideas) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', i.id,
    'scope', case when i.owner_id is not null then 'mine' else 'group' end,
    'group_id', i.group_id,
    'experience_id', i.experience_id,
    'title', i.title,
    'cost_cents', i.cost_cents,
    'progress_done', i.progress_done,
    'progress_total', i.progress_total,
    'ends_on', i.ends_on,
    'expired', i.ends_on is not null and i.done_at is null and i.ends_on < (now() at time zone 'America/Chicago')::date,
    'done_at', i.done_at,
    'version', i.version,
    'created_at', i.created_at)
$$;
revoke all on function private.bucket_idea_json(public.bucket_ideas) from public, anon, authenticated;

-- Creates an idea (idea_id null) or changes one.
--   group_id: null for Mine, a group id for that group's list. On a change it is ignored (an idea never moves).
--   Create: title (free text) and/or experience_id (catalog; the title then defaults to the listing's name).
--   Optional detail on create or change: cost_cents, or progress_done + progress_total, or ends_on; at most one kind.
--   Change: expected_version must match (else version_conflict); title and detail replace what was there;
--   done = true marks it done once (done_at is never reset, a second call changes nothing and bumps no version).
-- client_key makes any call safe to retry: the same key with the same arguments returns the same idea, and the
-- same key with different arguments (or from another person) is refused with client_key_conflict.
-- Returns the idea as jsonb (see private.bucket_idea_json).
create function public.set_bucket_idea(
  client_key uuid,
  group_id uuid default null,
  title text default null,
  experience_id uuid default null,
  cost_cents integer default null,
  progress_done integer default null,
  progress_total integer default null,
  ends_on date default null,
  idea_id uuid default null,
  expected_version integer default null,
  done boolean default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := public.require_profile();
  clean text := nullif(btrim(set_bucket_idea.title), '');
  hash text;
  req private.bucket_idea_requests;
  cur public.bucket_ideas;
  exp_name text;
  details integer := (set_bucket_idea.cost_cents is not null)::int
    + (set_bucket_idea.progress_done is not null or set_bucket_idea.progress_total is not null)::int
    + (set_bucket_idea.ends_on is not null)::int;
  out_row public.bucket_ideas;
begin
  if set_bucket_idea.client_key is null then raise exception 'invalid_client_key' using errcode = 'P0001'; end if;
  if clean is not null and length(clean) > 120 then raise exception 'invalid_title' using errcode = 'P0001'; end if;
  if details > 1 then raise exception 'one_detail_only' using errcode = 'P0001'; end if;
  if set_bucket_idea.cost_cents is not null and set_bucket_idea.cost_cents not between 0 and 100000000 then
    raise exception 'invalid_cost' using errcode = 'P0001'; end if;
  if (set_bucket_idea.progress_done is null) <> (set_bucket_idea.progress_total is null)
     or set_bucket_idea.progress_total not between 1 and 1000
     or set_bucket_idea.progress_done not between 0 and set_bucket_idea.progress_total then
    raise exception 'invalid_progress' using errcode = 'P0001'; end if;
  if set_bucket_idea.done is not null and not set_bucket_idea.done then
    raise exception 'invalid_done' using errcode = 'P0001'; end if;

  hash := md5(jsonb_build_array(set_bucket_idea.group_id, clean, set_bucket_idea.experience_id,
    set_bucket_idea.cost_cents, set_bucket_idea.progress_done, set_bucket_idea.progress_total, set_bucket_idea.ends_on,
    set_bucket_idea.idea_id, set_bucket_idea.expected_version, set_bucket_idea.done)::text);
  perform pg_advisory_xact_lock(hashtextextended('set_bucket_idea:' || set_bucket_idea.client_key::text, 0));
  select * into req from private.bucket_idea_requests r where r.client_key = set_bucket_idea.client_key;
  if found then
    if req.user_id <> uid or req.payload_hash <> hash then raise exception 'client_key_conflict' using errcode = 'P0001'; end if;
    -- A replay returns the idea as it is now, but only to someone who can still see it.
    select * into cur from public.bucket_ideas i where i.id = req.idea_id
      and (i.owner_id = uid or (i.group_id is not null and private.is_group_member(i.group_id)));
    if not found then raise exception 'not_a_member' using errcode = '42501'; end if;
    return private.bucket_idea_json(cur);
  end if;

  if set_bucket_idea.idea_id is null then
    -- Create.
    if set_bucket_idea.group_id is not null and not private.is_group_member(set_bucket_idea.group_id) then
      raise exception 'not_a_member' using errcode = '42501'; end if;
    if set_bucket_idea.experience_id is not null then
      select e.name into exp_name from public.experiences e
        where e.id = set_bucket_idea.experience_id and e.status = 'published';
      if not found then raise exception 'experience_not_found' using errcode = 'P0001'; end if;
    end if;
    clean := coalesce(clean, exp_name);
    if clean is null then raise exception 'title_required' using errcode = 'P0001'; end if;
    if length(clean) > 120 then clean := left(clean, 120); end if;
    insert into public.bucket_ideas (owner_id, group_id, created_by, experience_id, title, cost_cents,
        progress_done, progress_total, ends_on, created_at)
      values (case when set_bucket_idea.group_id is null then uid end, set_bucket_idea.group_id, uid,
        set_bucket_idea.experience_id, clean, set_bucket_idea.cost_cents, set_bucket_idea.progress_done,
        set_bucket_idea.progress_total, set_bucket_idea.ends_on,
        -- not now(): ideas added in one transaction still sort in the order they were added. A coarse clock can
        -- repeat a value, so step past the newest idea already in this list instead of trusting the clock alone.
        greatest(clock_timestamp(), coalesce((
          select max(b.created_at) + interval '1 microsecond' from public.bucket_ideas b
          where case when set_bucket_idea.group_id is null then b.owner_id = uid
                     else b.group_id = set_bucket_idea.group_id end), '-infinity')))
      returning * into out_row;
  else
    -- Change. A missing idea and one the caller cannot see look the same, so ids never leak across scopes.
    select * into cur from public.bucket_ideas i where i.id = set_bucket_idea.idea_id for update;
    if not found or not (coalesce(cur.owner_id = uid, false)
        or (cur.group_id is not null and private.is_group_member(cur.group_id))) then
      raise exception 'idea_not_found' using errcode = 'P0001'; end if;
    if set_bucket_idea.done and cur.done_at is not null and clean is null and details = 0 then
      out_row := cur;  -- already done: nothing changes, even from a list that has not seen it yet
    else
      if set_bucket_idea.expected_version is not null and set_bucket_idea.expected_version <> cur.version then
        raise exception 'version_conflict' using errcode = 'P0001'; end if;
      if cur.done_at is not null and (clean is not null or details > 0) then
        raise exception 'idea_done' using errcode = 'P0001'; end if;
      update public.bucket_ideas i set
        title = coalesce(clean, i.title),
        cost_cents = case when details = 0 then i.cost_cents else set_bucket_idea.cost_cents end,
        progress_done = case when details = 0 then i.progress_done else set_bucket_idea.progress_done end,
        progress_total = case when details = 0 then i.progress_total else set_bucket_idea.progress_total end,
        ends_on = case when details = 0 then i.ends_on else set_bucket_idea.ends_on end,
        done_at = case when set_bucket_idea.done then coalesce(i.done_at, clock_timestamp()) else i.done_at end,
        version = i.version + 1
      where i.id = cur.id returning * into out_row;
    end if;
  end if;

  insert into private.bucket_idea_requests (client_key, user_id, payload_hash, idea_id)
    values (set_bucket_idea.client_key, uid, hash, out_row.id);
  return private.bucket_idea_json(out_row);
end $$;
revoke all on function public.set_bucket_idea(uuid, uuid, text, uuid, integer, integer, integer, date, uuid, integer, boolean)
  from public, anon;
grant execute on function public.set_bucket_idea(uuid, uuid, text, uuid, integer, integer, integer, date, uuid, integer, boolean)
  to authenticated;

commit;
