-- TEC-182 (U2 backend): reading bucket ideas. One list per scope, newest to-do first, done ideas after.
begin;

-- scope: 'mine' (the caller's private list; group_id must be null) or 'group' (group_id required; the caller must
-- be an active member, else not_a_member). cursor: the previous page's next_cursor, null for the first page.
-- limit: 1 to 50, default 20. Returns {items, next_cursor}. Order: to do (newest first), then done (most recently
-- done first), ties by id, so a page boundary never skips or repeats a row.
create function public.list_bucket_ideas(
  scope text, group_id uuid default null, cursor jsonb default null, "limit" integer default 20
) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  uid uuid := public.require_profile();
  lim integer := list_bucket_ideas."limit";
  c_done integer;
  c_ts timestamptz;
  c_id uuid;
  page jsonb;
  last_cursor jsonb;
  more boolean;
begin
  if list_bucket_ideas.scope is null or list_bucket_ideas.scope <> all (array['mine', 'group']) then
    raise exception 'invalid_scope' using errcode = '22023'; end if;
  if lim is null or lim not between 1 and 50 then raise exception 'invalid_limit' using errcode = '22023'; end if;
  if list_bucket_ideas.scope = 'mine' and list_bucket_ideas.group_id is not null then
    raise exception 'invalid_scope' using errcode = '22023'; end if;
  if list_bucket_ideas.scope = 'group' then
    if list_bucket_ideas.group_id is null or not private.is_group_member(list_bucket_ideas.group_id) then
      raise exception 'not_a_member' using errcode = '42501'; end if;
  end if;
  if list_bucket_ideas.cursor is not null then
    begin
      c_done := (list_bucket_ideas.cursor ->> 'done')::integer;
      c_ts := (list_bucket_ideas.cursor ->> 'ts')::timestamptz;
      c_id := (list_bucket_ideas.cursor ->> 'id')::uuid;
    exception when others then raise exception 'invalid_cursor' using errcode = '22023';
    end;
    if c_done is null or c_done not in (0, 1) or c_ts is null or c_id is null then
      raise exception 'invalid_cursor' using errcode = '22023'; end if;
  end if;

  select coalesce(jsonb_agg(p.j order by p.rn) filter (where p.rn <= lim), '[]'),
         (array_agg(jsonb_build_object('done', p.is_done, 'ts', p.sort_ts, 'id', p.id) order by p.rn)
           filter (where p.rn = lim))[1],
         coalesce(max(p.rn), 0) > lim
    into page, last_cursor, more
  from (
    select q.*, row_number() over (order by q.is_done, q.sort_ts desc, q.id desc) as rn
    from (
      select i.id, private.bucket_idea_json(i) as j,
             case when i.done_at is null then 0 else 1 end as is_done,
             coalesce(i.done_at, i.created_at) as sort_ts
      from public.bucket_ideas i
      where case when list_bucket_ideas.scope = 'mine' then i.owner_id = uid else i.group_id = list_bucket_ideas.group_id end
        and (c_done is null
          or (case when i.done_at is null then 0 else 1 end) > c_done
          or ((case when i.done_at is null then 0 else 1 end) = c_done
              and (coalesce(i.done_at, i.created_at), i.id) < (c_ts, c_id)))
      order by 3, 4 desc, 1 desc
      limit lim + 1
    ) q
  ) p;
  return jsonb_build_object('items', page, 'next_cursor', case when more then last_cursor end);
end $$;
revoke all on function public.list_bucket_ideas(text, uuid, jsonb, integer) from public, anon;
grant execute on function public.list_bucket_ideas(text, uuid, jsonb, integer) to authenticated;

commit;
