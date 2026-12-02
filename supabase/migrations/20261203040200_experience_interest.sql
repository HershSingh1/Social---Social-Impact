-- TEC-176 (D3 backend): "interested" on an experience and a projection that never exposes strangers.
-- 1. experience_interest: one row per person per experience. Each person reads only their own rows.
-- 2. set_interest(experience_id, interested): sets one row on or off; repeating it changes nothing.
-- 3. experience_interest_roster(experience_id): the projection any signed-in person may read (D19, D25: no group is
--    needed to browse). Names go only to eligible viewers, meaning people who share an active group with the
--    interested person ("friends"). Everyone else is an aggregate count, plus first initials once at least 5 such
--    people exist, so a single initial cannot identify anyone. interests (N6) are private and are NOT read here,
--    so Figma's "people who share your interests" line is not built.
-- 4. experience_interest_counts(experience_ids): totals only, for lists such as the organizer page.
begin;

create table public.experience_interest (
  user_id uuid not null references public.profiles(id) on delete cascade,
  experience_id uuid not null references public.experiences(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, experience_id)
);
create index experience_interest_experience on public.experience_interest(experience_id);

alter table public.experience_interest enable row level security;
revoke all on table public.experience_interest from public, anon, authenticated;
grant select on table public.experience_interest to authenticated;
create policy own_interest on public.experience_interest for select to authenticated
  using (user_id = (select auth.uid()));

create function public.set_interest(experience_id uuid, interested boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_profile();
begin
  if set_interest.interested is null then raise exception 'invalid_interested' using errcode = 'P0001'; end if;
  if not set_interest.interested then
    delete from public.experience_interest i where i.user_id = uid and i.experience_id = set_interest.experience_id;
    return;
  end if;
  if not exists (select 1 from public.experiences e where e.id = set_interest.experience_id and e.status = 'published') then
    raise exception 'experience_not_found' using errcode = 'P0001';
  end if;
  insert into public.experience_interest (user_id, experience_id) values (uid, set_interest.experience_id) on conflict do nothing;
end $$;
revoke all on function public.set_interest(uuid, boolean) from public, anon;
grant execute on function public.set_interest(uuid, boolean) to authenticated;

-- Do these two people share an active membership in a group that is not archived?
create function private.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members x
    join public.group_members y on y.group_id = x.group_id
    join public.groups g on g.id = x.group_id and g.archived_at is null
    where x.user_id = a and y.user_id = b and a <> b
      and x.removed_at is null and not x.blocked and y.removed_at is null and not y.blocked);
$$;
revoke all on function private.are_friends(uuid, uuid) from public, anon, authenticated;

create function public.experience_interest_roster(experience_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  total integer; mine boolean; friends jsonb; others integer; initials jsonb;
begin
  if not exists (select 1 from public.experiences e where e.id = experience_interest_roster.experience_id and e.status = 'published') then
    raise exception 'experience_not_found' using errcode = 'P0001';
  end if;
  select count(*)::integer, coalesce(bool_or(i.user_id = uid), false) into total, mine
    from public.experience_interest i where i.experience_id = experience_interest_roster.experience_id;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', i.user_id, 'name', coalesce(p.display_name, 'Member'),
           'initials', private.initials(p.display_name, 2)) order by p.display_name, i.user_id), '[]'::jsonb)
    into friends
    from public.experience_interest i join public.profiles p on p.id = i.user_id
    where i.experience_id = experience_interest_roster.experience_id and private.are_friends(uid, i.user_id);
  others := total - (case when mine then 1 else 0 end) - jsonb_array_length(friends);
  select coalesce(jsonb_agg(c.initial order by c.k), '[]'::jsonb) into initials from (
    select private.initials(p.display_name, 1) as initial, md5(i.user_id::text || i.experience_id::text) as k
      from public.experience_interest i join public.profiles p on p.id = i.user_id
      where i.experience_id = experience_interest_roster.experience_id and i.user_id <> uid
        and not private.are_friends(uid, i.user_id)
      order by k limit 8) c
    where others >= 5;
  return jsonb_build_object('total', total, 'mine', mine, 'friends', friends, 'others_count', others, 'others_initials', initials);
end $$;
revoke all on function public.experience_interest_roster(uuid) from public, anon;
grant execute on function public.experience_interest_roster(uuid) to authenticated;

create function public.experience_interest_counts(experience_ids uuid[])
returns table (experience_id uuid, total integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_profile();
  if cardinality(experience_interest_counts.experience_ids) > 200 then raise exception 'too_many_experiences' using errcode = 'P0001'; end if;
  return query select e.id, count(i.user_id)::integer
    from public.experiences e left join public.experience_interest i on i.experience_id = e.id
    where e.id = any (coalesce(experience_interest_counts.experience_ids, '{}')) and e.status = 'published'
    group by e.id order by e.id;
end $$;
revoke all on function public.experience_interest_counts(uuid[]) from public, anon;
grant execute on function public.experience_interest_counts(uuid[]) to authenticated;

commit;
