-- TEC-174 (N1 backend 2 of 3): reading the feed. list_activity pages the caller's own rows newest first and
-- re-checks, at read time, that the caller can still see each target. A row whose target they lost (left,
-- removed, blocked, plan access gone) comes back as {available: false} with no ids, names or times, so the app
-- shows "no longer available" and nothing about the target leaks. mark_activity_read only touches the caller's rows.
begin;

-- Can this viewer still open what the item points at? Same rules the screens use: a plan needs plan access
-- and no removal or block from its group; a pick or round needs active membership. A bare group target needs
-- membership; the group-invite work replaces this function for its own kind.
create function private.activity_available(a public.activity_items, viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when a.plan_id is not null then exists (
      select 1 from public.plans p
      where p.id = a.plan_id
        and (p.organizer_id = viewer or (p.state <> 'draft' and exists (
          select 1 from public.rsvps r where r.plan_id = p.id and r.user_id = viewer and r.removed_at is null)))
        and not exists (select 1 from public.group_members m
          where m.group_id = p.group_id and m.user_id = viewer and (m.removed_at is not null or m.blocked)))
    when a.pick_id is not null then exists (
      select 1 from public.picks pk join public.group_members m on m.group_id = pk.group_id
      where pk.id = a.pick_id and m.user_id = viewer and m.removed_at is null and not m.blocked)
    when a.round_id is not null then exists (
      select 1 from public.planning_rounds r join public.group_members m on m.group_id = r.group_id
      where r.id = a.round_id and m.user_id = viewer and m.removed_at is null and not m.blocked)
    when a.group_id is not null then exists (
      select 1 from public.group_members m
      where m.group_id = a.group_id and m.user_id = viewer and m.removed_at is null and not m.blocked)
    else false
  end
$$;
revoke all on function private.activity_available(public.activity_items, uuid) from public, anon, authenticated;

-- filter: all | invites | reminders. cursor: the previous page's next_cursor (null for the first page).
-- limit: 1 to 50, default 20. Returns {items, next_cursor, unread_count}; unread_count is across every segment.
-- Items are sorted by (created_at, id) descending, so a page boundary never skips or repeats a row.
create function public.list_activity(filter text default 'all', cursor jsonb default null, "limit" integer default 20)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  lim integer := list_activity."limit";
  c_at timestamptz;
  c_id uuid;
  page_items jsonb;
  more boolean;
  last_row jsonb;
begin
  if list_activity.filter is null or list_activity.filter <> all (array['all', 'invites', 'reminders']) then
    raise exception 'invalid_filter' using errcode = '22023';
  end if;
  if lim is null or lim not between 1 and 50 then
    raise exception 'invalid_limit' using errcode = '22023';
  end if;
  if list_activity.cursor is not null then
    begin
      c_at := (list_activity.cursor ->> 'created_at')::timestamptz;
      c_id := (list_activity.cursor ->> 'id')::uuid;
    exception when others then
      raise exception 'invalid_cursor' using errcode = '22023';
    end;
    if c_at is null or c_id is null then raise exception 'invalid_cursor' using errcode = '22023'; end if;
  end if;

  with page as (
    select a.* from public.activity_items a
    where a.recipient_id = uid
      and (list_activity.filter = 'all' or a.category = list_activity.filter)
      and (c_at is null or (a.created_at, a.id) < (c_at, c_id))
    order by a.created_at desc, a.id desc
    limit lim + 1
  ), shaped as (
    select p.id, p.created_at, private.activity_available(p, uid) as ok,
      jsonb_build_object('id', p.id, 'kind', p.kind, 'category', p.category,
        'created_at', p.created_at, 'read_at', p.read_at) as base,
      p.group_id, p.round_id, p.pick_id, p.plan_id, p.actor_id
    from page p
  )
  select coalesce(jsonb_agg(
      case when s.ok then s.base || jsonb_build_object(
        'available', true,
        'group_id', s.group_id, 'round_id', s.round_id, 'pick_id', s.pick_id, 'plan_id', s.plan_id,
        'group_name', g.name,
        'actor_name', actor.display_name,
        'subject', coalesce(pl.experience_name, pk.title, rd.title),
        'at_time', coalesce(cur.start_at, pk.deadline),
        'time_zone', cur.time_zone,
        'target_state', coalesce(pl.state, pk.state, rd.stage),
        'my_status', case when s.plan_id is not null then me.status
                          when s.pick_id is not null then case when coalesce(v.complete, false) then 'voted' else 'not_voted' end
                     end)
      else s.base || jsonb_build_object('available', false) end
      order by s.created_at desc, s.id desc), '[]'::jsonb),
    count(*) > lim,
    (array_agg(s.base order by s.created_at desc, s.id desc))[lim]
  into page_items, more, last_row
  from shaped s
  left join public.groups g on g.id = s.group_id and s.ok
  left join public.profiles actor on actor.id = s.actor_id and s.ok
  left join public.plans pl on pl.id = s.plan_id and s.ok
  left join public.plan_revisions cur on cur.plan_id = pl.id and cur.revision = pl.current_revision
  left join public.rsvps me on me.plan_id = pl.id and me.user_id = uid
  left join public.picks pk on pk.id = s.pick_id and s.ok
  left join public.pick_voter_status v on v.pick_id = pk.id and v.user_id = uid
  left join public.planning_rounds rd on rd.id = s.round_id and s.ok;

  -- The page query fetched one extra row to learn whether there is a next page; drop it from the items.
  if more then page_items := page_items - lim; end if;

  return jsonb_build_object(
    'items', page_items,
    'next_cursor', case when more then jsonb_build_object('created_at', last_row -> 'created_at', 'id', last_row -> 'id') end,
    'unread_count', (select count(*) from public.activity_items a where a.recipient_id = uid and a.read_at is null));
end $$;
revoke all on function public.list_activity(text, jsonb, integer) from public, anon;
grant execute on function public.list_activity(text, jsonb, integer) to authenticated;

-- Marks the caller's own items read: the listed ids (1 to 100), or every unread item when mark_all is true.
-- An id that is not the caller's, or does not exist, changes nothing. Returns how many rows changed.
create function public.mark_activity_read(ids uuid[] default null, mark_all boolean default false) returns integer
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_profile(); n integer;
begin
  if mark_activity_read.mark_all is true then
    update public.activity_items a set read_at = now() where a.recipient_id = uid and a.read_at is null;
  else
    if mark_activity_read.ids is null or cardinality(mark_activity_read.ids) not between 1 and 100 then
      raise exception 'invalid_ids' using errcode = '22023';
    end if;
    update public.activity_items a set read_at = now()
      where a.recipient_id = uid and a.id = any (mark_activity_read.ids) and a.read_at is null;
  end if;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.mark_activity_read(uuid[], boolean) from public, anon;
grant execute on function public.mark_activity_read(uuid[], boolean) to authenticated;

commit;
