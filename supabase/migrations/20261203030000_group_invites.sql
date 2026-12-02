-- TEC-173 (A4 backend 1 of 3): group invites. One row says "this person was invited to this group". The lobby's
-- "Not joined yet" list reads it and Remind (next migration) acts on it. It holds ids, a status and times only:
-- no contact details, names or codes (rule 8), and nothing is read from a phone's contact list.
-- group_invites is named in the Figo handoff's data-model table; the spec's own table list does not have it, so the
-- new table and its functions are a contract addition for the PR to call out.
begin;

create table public.group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  inviter_id uuid not null references public.profiles(id) on delete cascade,
  client_key uuid not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'revoked')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  last_reminded_at timestamptz,
  remind_count integer not null default 0 check (remind_count >= 0),
  constraint group_invites_not_self check (recipient_id <> inviter_id),
  -- A retry of the same tap is the same invite (rule 3).
  constraint group_invites_inviter_key unique (inviter_id, client_key)
);
-- At most one pending invite per group and person. Answered invites stay as history, so a person who declined
-- can be invited again later.
create unique index group_invites_one_pending on public.group_invites(group_id, recipient_id) where status = 'pending';
create index group_invites_pending_recipient on public.group_invites(recipient_id) where status = 'pending';
-- Invite history of one person in one group: the re-invite cooldown and the 24-hour reminder limit read it.
create index group_invites_group_recipient on public.group_invites(group_id, recipient_id);

alter table public.group_invites enable row level security;
revoke all on table public.group_invites from public, anon, authenticated;
grant select on table public.group_invites to authenticated;
-- The invited person sees their own invite; members see the group's. Names come from list_group_invites.
create policy read_group_invites on public.group_invites for select to authenticated
  using (recipient_id = (select auth.uid()) or private.is_group_member(group_id));

-- Invites a person to a group. Any current member may invite; the recipient must be someone the caller may already
-- see (get_profile_cards: shares a group or a sent plan with them), so a stray id learns nothing and nobody can be
-- invited by guessing ids. A retry with the same client_key returns that invite and creates nothing; the same key
-- for a different person or group is refused. Results:
--   {invite_id, status}            a new pending invite (or the caller's own key replayed)
--   {status: 'already_pending'}    someone already has a pending invite for this person. invite_id is included only
--                                  when the caller may manage it (they sent it, or they own the group).
-- Errors: already_member (a current member: every member can see the roster), recipient_blocked (group owner only;
-- anyone else gets recipient_not_found, so a member cannot probe who the owner blocked), and invite_cooldown: a
-- person whose earlier invite to this group was revoked or declined in the last 24 hours cannot be invited again
-- yet, so revoke + re-invite cannot be used to re-notify or reset the reminder limit. The invitee gets an Activity
-- item per new invite (rule 8: ids only); the cooldown bounds how many.
create function public.invite_to_group(group_id uuid, recipient_id uuid, client_key uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  inv public.group_invites;
  m public.group_members;
  is_owner boolean;
begin
  if invite_to_group.client_key is null or invite_to_group.recipient_id is null then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  -- Locking the group serialises two members inviting the same person, and an invite against a join.
  perform 1 from public.groups g where g.id = invite_to_group.group_id and g.archived_at is null for update;
  if not found then raise exception 'group_not_found' using errcode = 'P0001'; end if;
  if not private.is_group_member(invite_to_group.group_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;

  select * into inv from public.group_invites i where i.inviter_id = uid and i.client_key = invite_to_group.client_key;
  if found then
    if inv.group_id <> invite_to_group.group_id or inv.recipient_id <> invite_to_group.recipient_id then
      raise exception 'client_key_reused' using errcode = 'P0001';
    end if;
    return jsonb_build_object('invite_id', inv.id, 'status', inv.status);
  end if;

  if invite_to_group.recipient_id = uid then raise exception 'cannot_invite_self' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.get_profile_cards(array[invite_to_group.recipient_id]) c where c.display_name is not null) then
    raise exception 'recipient_not_found' using errcode = 'P0001';
  end if;
  is_owner := exists (select 1 from public.groups g where g.id = invite_to_group.group_id and g.owner_id = uid);
  select * into m from public.group_members gm
    where gm.group_id = invite_to_group.group_id and gm.user_id = invite_to_group.recipient_id;
  if found and m.blocked then
    raise exception using message = case when is_owner then 'recipient_blocked' else 'recipient_not_found' end, errcode = 'P0001';
  end if;
  if found and m.removed_at is null then raise exception 'already_member' using errcode = 'P0001'; end if;

  select * into inv from public.group_invites i
    where i.group_id = invite_to_group.group_id and i.recipient_id = invite_to_group.recipient_id and i.status = 'pending';
  if found then
    return jsonb_build_object('status', 'already_pending')
      || case when inv.inviter_id = uid or is_owner then jsonb_build_object('invite_id', inv.id) else '{}'::jsonb end;
  end if;

  -- Any inviter's earlier invite counts, so the limit follows the person, not one invite row.
  if exists (select 1 from public.group_invites i
      where i.group_id = invite_to_group.group_id and i.recipient_id = invite_to_group.recipient_id
        and i.status in ('revoked', 'declined') and i.responded_at > now() - interval '24 hours') then
    raise exception 'invite_cooldown' using errcode = 'P0001';
  end if;

  -- Bounds how many people one group can have waiting at once (the group holds at most 30 members).
  if (select count(*) from public.group_invites i where i.group_id = invite_to_group.group_id and i.status = 'pending') >= 50 then
    raise exception 'too_many_invites' using errcode = 'P0001';
  end if;

  insert into public.group_invites (group_id, recipient_id, inviter_id, client_key)
    values (invite_to_group.group_id, invite_to_group.recipient_id, uid, invite_to_group.client_key)
    returning * into inv;
  perform private.write_activity('group_invite:' || inv.id, 'group_invite', array[inv.recipient_id],
    for_group => inv.group_id, by_actor => uid);
  return jsonb_build_object('invite_id', inv.id, 'status', inv.status);
end $$;
revoke all on function public.invite_to_group(uuid, uuid, uuid) from public, anon;
grant execute on function public.invite_to_group(uuid, uuid, uuid) to authenticated;

-- The group's owner, or the inviter while they are still a current member in good standing, takes a pending invite
-- back. Someone who left, was removed or was blocked can no longer manage what they sent. Only a pending invite
-- can be revoked, and doing it twice changes nothing.
create function public.revoke_group_invite(invite_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  inv public.group_invites;
begin
  select * into inv from public.group_invites i where i.id = revoke_group_invite.invite_id for update;
  if not found or not ((inv.inviter_id = uid and private.is_group_member(inv.group_id)) or exists (
      select 1 from public.groups g where g.id = inv.group_id and g.owner_id = uid)) then
    raise exception 'invite_not_found' using errcode = 'P0001';
  end if;
  if inv.status = 'revoked' then return; end if;
  if inv.status <> 'pending' then raise exception 'invite_not_pending' using errcode = 'P0001'; end if;
  update public.group_invites i set status = 'revoked', responded_at = now() where i.id = inv.id;
end $$;
revoke all on function public.revoke_group_invite(uuid) from public, anon;
grant execute on function public.revoke_group_invite(uuid) to authenticated;

-- The invited person says no. Joining stays possible with the code; this only stops reminders.
create function public.decline_group_invite(invite_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  inv public.group_invites;
begin
  select * into inv from public.group_invites i where i.id = decline_group_invite.invite_id and i.recipient_id = uid for update;
  if not found then raise exception 'invite_not_found' using errcode = 'P0001'; end if;
  if inv.status = 'declined' then return; end if;
  if inv.status <> 'pending' then raise exception 'invite_not_pending' using errcode = 'P0001'; end if;
  update public.group_invites i set status = 'declined', responded_at = now() where i.id = inv.id;
end $$;
revoke all on function public.decline_group_invite(uuid) from public, anon;
grant execute on function public.decline_group_invite(uuid) to authenticated;

-- Joining by any route (code today) accepts a pending invite, so the lobby never lists someone who is already in.
-- Being removed from the group or blocked revokes a pending invite, so nobody is reminded to join a group that
-- turned them away. A trigger rather than a change to join_group, whose signature and result stay as the spec has them.
create function private.settle_group_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.removed_at is null and not new.blocked then
    update public.group_invites i set status = 'accepted', responded_at = now()
      where i.group_id = new.group_id and i.recipient_id = new.user_id and i.status = 'pending';
  else
    update public.group_invites i set status = 'revoked', responded_at = now()
      where i.group_id = new.group_id and i.recipient_id = new.user_id and i.status = 'pending';
  end if;
  return new;
end $$;
revoke all on function private.settle_group_invite() from public, anon, authenticated;
create trigger settle_group_invite after insert or update of removed_at, blocked on public.group_members
  for each row execute function private.settle_group_invite();

-- Pending invites of a group for the lobby, oldest first, with the invited person's name and photo. A pending
-- invitee is not in the group yet, so get_profile_cards would not show them; this is the one place members see
-- them. Members only. Returns nothing for anyone else (RLS-style: no error that confirms the group exists).
create function public.list_group_invites(group_id uuid) returns table (
  invite_id uuid, recipient_id uuid, display_name text, avatar_path text, invited_at timestamptz,
  last_reminded_at timestamptz, can_remind boolean
)
language sql stable security definer set search_path = '' as $$
  select i.id, i.recipient_id, p.display_name, p.avatar_path, i.created_at,
    -- The latest reminder to this person in this group, from any of their invites: that is what the 24-hour limit reads.
    (select max(o.last_reminded_at) from public.group_invites o where o.group_id = i.group_id and o.recipient_id = i.recipient_id),
    (i.inviter_id = (select auth.uid()) or g.owner_id = (select auth.uid()))
  from public.group_invites i
  join public.groups g on g.id = i.group_id and g.archived_at is null
  join public.profiles p on p.id = i.recipient_id
  where i.group_id = list_group_invites.group_id and i.status = 'pending'
    and private.is_group_member(i.group_id)
  order by i.created_at, i.id
$$;
revoke all on function public.list_group_invites(uuid) from public, anon;
grant execute on function public.list_group_invites(uuid) to authenticated;

commit;
