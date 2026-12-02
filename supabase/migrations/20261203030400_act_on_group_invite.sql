-- TEC-173. Act on the exact invitation shown in Activity without exposing the group's join code.
begin;

create function public.act_on_invite(invite_id uuid, accept boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := public.require_profile();
  target_group uuid;
  invite public.group_invites;
  membership public.group_members;
begin
  if accept is null then raise exception 'invalid_request' using errcode = '22023'; end if;

  select i.group_id into target_group from public.group_invites i
    where i.id = act_on_invite.invite_id and i.recipient_id = viewer;
  if not found then raise exception 'invite_not_found' using errcode = 'P0001'; end if;
  if not accept then
    perform public.decline_group_invite(act_on_invite.invite_id);
    return target_group;
  end if;

  -- Observe the same group lock order as direct invites and code joins.
  perform from public.groups g where g.id = target_group and g.archived_at is null for update;
  if not found then raise exception 'invite_not_pending' using errcode = 'P0001'; end if;

  select * into invite from public.group_invites i
    where i.id = act_on_invite.invite_id and i.recipient_id = viewer for update;
  if not found then raise exception 'invite_not_found' using errcode = 'P0001'; end if;

  select * into membership from public.group_members m
    where m.group_id = target_group and m.user_id = viewer for update;
  if membership.blocked then raise exception 'blocked' using errcode = 'P0001'; end if;
  if invite.status = 'accepted' and membership.user_id is not null and membership.removed_at is null then
    return target_group;
  end if;
  if invite.status <> 'pending' then raise exception 'invite_not_pending' using errcode = 'P0001'; end if;

  if (select count(*) from public.group_members m
    where m.group_id = target_group and m.removed_at is null and not m.blocked) >= 30 then
    raise exception 'group_full' using errcode = 'P0001';
  end if;
  if (select count(*) from public.group_members m join public.groups g on g.id = m.group_id
    where m.user_id = viewer and m.removed_at is null and not m.blocked and g.archived_at is null) >= 20 then
    raise exception 'too_many_groups' using errcode = 'P0001';
  end if;

  -- The existing membership trigger accepts the invite and settles its Activity rows.
  insert into public.group_members (group_id, user_id) values (target_group, viewer)
    on conflict (group_id, user_id) do update set removed_at = null, joined_at = now();
  return target_group;
end
$$;
revoke all on function public.act_on_invite(uuid, boolean) from public, anon;
grant execute on function public.act_on_invite(uuid, boolean) to authenticated;

create function private.purge_old_remind_requests() returns void
language sql set search_path = '' as $$
  delete from private.remind_requests where created_at <= now() - interval '7 days';
$$;
revoke all on function private.purge_old_remind_requests() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('purge-old-remind-requests', '13 * * * *', 'select private.purge_old_remind_requests()');
  end if;
end
$$;

commit;
