-- TEC-183 (U3): recurring plans, joined up with the 3.1 repeat intent and the group hub's stop control.
-- Additive. No table, policy or existing function changes.
--   * A round's repeat_rule (chosen on 3.1 New Plan, 4193:2721) moves to the plan its close creates, so the
--     plan-again reminder job (20261118030400) picks it up. The handoff calls this "apply set_repeat after
--     successful confirmation".
--   * group_repeats(group_id): the hub's recurring rows (4192:3722). A plan row needs the caller to be able to read
--     the plan, so the hub shows no more than the plan pages do; a round row needs the caller in the round.
--   * stop_round_repeat(round_id): the organizer drops the intent before the round confirms. A plan is stopped
--     with the existing set_repeat(plan_id, null), which also drops a reminder that has not gone out.
-- Stopping never deletes a plan, so past outings stay in group_history for the members who could see them.
begin;

create function private.apply_round_repeat() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.plan_id is not null and old.plan_id is distinct from new.plan_id and new.repeat_rule is not null then
    update public.plans p set repeat_rule = new.repeat_rule
      where p.id = new.plan_id and p.state = 'sent' and p.repeat_rule is null;
  end if;
  return new;
end $$;
revoke all on function private.apply_round_repeat() from public, anon, authenticated;
create trigger apply_round_repeat after update of plan_id on public.planning_rounds
  for each row execute function private.apply_round_repeat();

-- kind 'plan': a sent plan whose next date is still ahead, so a reminder is still to come. next_at is that date.
-- kind 'round': an active round that will repeat once it confirms; it has no date yet.
-- can_stop is true for the organizer, the only person set_repeat and stop_round_repeat accept.
create function public.group_repeats(group_id uuid) returns table (
  kind text, id uuid, title text, repeat_rule text, start_at timestamptz, next_at timestamptz, can_stop boolean
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_profile();
  if not private.is_group_member(group_repeats.group_id) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  return query
    select x.kind, x.id, x.title, x.repeat_rule, x.start_at, x.next_at, x.can_stop from (
      select 'plan'::text as kind, p.id, p.experience_name as title, p.repeat_rule, v.start_at,
        private.next_repeat_at(v.start_at, p.repeat_rule) as next_at, p.organizer_id = (select auth.uid()) as can_stop
      from public.plans p
      join public.plan_revisions v on v.plan_id = p.id and v.revision = p.current_revision
      where p.group_id = group_repeats.group_id and p.state = 'sent' and p.repeat_rule is not null
        and private.next_repeat_at(v.start_at, p.repeat_rule) > now() and private.can_read_plan(p.id)
      union all
      select 'round', r.id, r.title, r.repeat_rule, null, null, r.organizer_id = (select auth.uid())
      from public.planning_rounds r
      where r.group_id = group_repeats.group_id and r.repeat_rule is not null
        and r.stage in ('collecting', 'shortlisting', 'voting') and private.is_round_member(r.id)
    ) x
    order by x.next_at nulls first, x.id;
end $$;
revoke all on function public.group_repeats(uuid) from public, anon;
grant execute on function public.group_repeats(uuid) to authenticated;

-- Clears the repeat intent on a round that has not confirmed. Clearing it twice is a no-op. Once the round has
-- confirmed the rule lives on the plan, so this refuses with round_not_active and the hub offers the plan row.
create function public.stop_round_repeat(round_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.planning_rounds;
begin
  perform public.require_profile();
  select * into r from public.planning_rounds pr where pr.id = stop_round_repeat.round_id for update;
  if not found or r.organizer_id <> (select auth.uid()) then
    raise exception 'not_organizer' using errcode = '42501';
  end if;
  if r.repeat_rule is null then return; end if;
  if r.stage not in ('collecting', 'shortlisting', 'voting') then
    raise exception 'round_not_active' using errcode = 'P0001';
  end if;
  update public.planning_rounds pr set repeat_rule = null where pr.id = r.id;
end $$;
revoke all on function public.stop_round_repeat(uuid) from public, anon;
grant execute on function public.stop_round_repeat(uuid) to authenticated;

commit;
