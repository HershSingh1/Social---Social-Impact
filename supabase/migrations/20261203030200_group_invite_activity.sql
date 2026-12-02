-- TEC-173 (A4 backend 3 of 3): group invites in the Activity feed (N1, TEC-174). The feed's own comments say the
-- group-invite work replaces activity_available for its kinds; this does that and nothing else to the feed.
-- An invitee is not a member yet, so a group_invite item is available while their invite is pending (or once
-- they are a member), and not after it was declined or revoked.
begin;

create or replace function private.activity_category(kind text) returns text
language sql immutable set search_path = '' as $$
  select case kind
    when 'plan_sent' then 'invites'
    when 'group_invite' then 'invites'
    when 'pick_closing' then 'reminders'
    when 'organizer_nudge' then 'reminders'
    when 'plan_again' then 'reminders'
    when 'group_invite_reminder' then 'reminders'
    else 'updates'
  end
$$;

create or replace function private.activity_available(a public.activity_items, viewer uuid) returns boolean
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
      or (a.kind in ('group_invite', 'group_invite_reminder') and exists (
        select 1 from public.group_invites i join public.groups g on g.id = i.group_id and g.archived_at is null
        where i.group_id = a.group_id and i.recipient_id = viewer and i.status = 'pending'))
    else false
  end
$$;

-- Answering an invitation settles its Activity items. Read, not deleted: the history stays.
create function private.settle_group_invite_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'pending' and old.status = 'pending' then
    update public.activity_items a set read_at = now()
      where a.recipient_id = new.recipient_id and a.group_id = new.group_id and a.read_at is null
        and a.kind in ('group_invite', 'group_invite_reminder');
  end if;
  return new;
end $$;
revoke all on function private.settle_group_invite_activity() from public, anon, authenticated;
create trigger settle_group_invite_activity after update of status on public.group_invites
  for each row execute function private.settle_group_invite_activity();

commit;
