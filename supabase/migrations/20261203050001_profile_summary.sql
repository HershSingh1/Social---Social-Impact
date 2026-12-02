-- TEC-179 (U1): the numbers on My Profile (Figma 6.3, 4223:6224) and the level the levels sheet explains (4199:4317).
-- Self only: the function takes no user id, so nobody can ask for another person's summary.
--   plans_done      outings the caller says they attended. attendance has one row per (plan, person), so an outing
--                   counts once however many times the answer was changed. Cancelled plans do not count; "no" and
--                   "never answered" are not attendance.
--   places_visited  distinct experiences among those outings. A plan with no catalog experience adds none.
--   groups          groups the caller is an active member of (not removed, not blocked, group not archived).
--   level           1 to 5 from plans_done, using private.profile_level_floors().
begin;

-- The plan count at which each level starts: Newcomer 0, Regular 5, Explorer 15, Trailblazer 30, Legend 50.
-- These are the numbers drawn on the levels sheet. No team decision has fixed them yet (flagged on TEC-179), so a
-- change is one migration that replaces this function; the app keeps the matching list in features/profile/levels.ts.
create function private.profile_level_floors() returns integer[]
language sql immutable set search_path = '' as $$ select array[0, 5, 15, 30, 50] $$;
revoke all on function private.profile_level_floors() from public, anon, authenticated;

create function public.profile_summary() returns table (
  plans_done integer, places_visited integer, groups integer, level integer
)
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  done integer;
  places integer;
begin
  select count(*)::integer, count(distinct p.experience_id)::integer into done, places
    from public.attendance a
    join public.plans p on p.id = a.plan_id
    where a.user_id = uid and a.attended = 'yes' and p.state <> 'cancelled';
  return query select
    done, places,
    (select count(*)::integer from public.group_members m join public.groups g on g.id = m.group_id
      where m.user_id = uid and m.removed_at is null and not m.blocked and g.archived_at is null),
    (select count(*)::integer from unnest(private.profile_level_floors()) f where f <= done);
end $$;
revoke all on function public.profile_summary() from public, anon;
grant execute on function public.profile_summary() to authenticated;

commit;
