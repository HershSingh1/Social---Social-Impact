-- TEC-173 (A4 backend 2 of 3): remind_recipients, the lobby's Remind and Remind all.
-- A reminder targets pending invites only. An accepted, declined or revoked invite, someone who was never invited,
-- an invite the caller does not manage, and a person reminded in the last 24 hours (through any invite) are skipped and counted. The
-- call returns what actually happened: {sent_count, skipped_count}. A retry with the same client_key returns the
-- first answer and reminds nobody again; the same key with a different request is refused (rule 3).
begin;

-- What a double tap or a lost response must not repeat: the calls that reminded someone, kept for 7 days.
-- Private: no client access at all (RLS on, no policy, no grant).
-- `request` holds ids only (rule 8): the kind, the group, and the sorted recipient ids or "all pending".
create table private.remind_requests (
  actor_id uuid not null references public.profiles(id) on delete cascade,
  client_key uuid not null,
  context_id uuid not null,
  request jsonb not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (actor_id, client_key)
);
-- The 7-day purge reads oldest first.
create index remind_requests_created on private.remind_requests(created_at);
alter table private.remind_requests enable row level security;
revoke all on table private.remind_requests from public, anon, authenticated;

-- Delivery: one Activity item per reminded person, in the same transaction as the reminder so the two cannot
-- drift. The event key carries the reminder number, so each reminder is its own item and a replay of one is a
-- no-op. Ids only (rule 8). Push is not wired: the push outbox has no group target and its sender, kinds and
-- deep links are the N1 notification work (TEC-174), so a reminder reaches the person's Activity feed only.
create function private.enqueue_group_invite_reminders(invite_ids uuid[], actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select i.id, i.group_id, i.recipient_id, i.remind_count from public.group_invites i where i.id = any (invite_ids) loop
    perform private.write_activity('group_invite_reminder:' || r.id || ':' || r.remind_count, 'group_invite_reminder',
      array[r.recipient_id], for_group => r.group_id, by_actor => actor);
  end loop;
end $$;
revoke all on function private.enqueue_group_invite_reminders(uuid[], uuid) from public, anon, authenticated;

-- context_id is the group, kind is 'group_invite' (the only kind so far). Name people with recipient_ids (1 to 100),
-- or pass all_pending => true for every pending invite the caller may remind; not both, not neither. The caller must
-- be a current member and the group's owner or the person who sent the invite; any other pending invite counts as
-- skipped, not as an error. Rate limit: one reminder per person per group per 24 hours, counted across that person's
-- whole invite history in the group (any status, any inviter), so revoking and re-inviting does not reset it.
-- The group row is locked only when the caller manages someone asked for, so a call that can do nothing neither
-- waits on nor blocks the group. Only a call that actually reminded someone is remembered for replay: a replay
-- needs the first answer only when the first call had an effect, and this caps what the table can hold at the
-- number of reminders the 24-hour limit lets through. Remembered calls are forgotten after 7 days.
create function public.remind_recipients(
  context_id uuid, kind text, recipient_ids uuid[], all_pending boolean, client_key uuid
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  everyone boolean := coalesce(remind_recipients.all_pending, false);
  named uuid[];
  req jsonb;
  prior_req jsonb;
  prior jsonb;
  wanted uuid[];
  reminded uuid[];
  sent integer;
  total integer;
  result jsonb;
begin
  if remind_recipients.client_key is null or remind_recipients.context_id is null then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  if remind_recipients.kind is distinct from 'group_invite' then raise exception 'unsupported_kind' using errcode = 'P0001'; end if;
  if (remind_recipients.recipient_ids is null) <> everyone
     or (not everyone and cardinality(remind_recipients.recipient_ids) not between 1 and 100) then
    raise exception 'invalid_recipients' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct x order by x), '{}') into named from unnest(remind_recipients.recipient_ids) x where x is not null;
  if not everyone and cardinality(named) = 0 then raise exception 'invalid_recipients' using errcode = '22023'; end if;
  req := jsonb_build_object('kind', remind_recipients.kind, 'context_id', remind_recipients.context_id,
    'all_pending', everyone, 'recipient_ids', case when everyone then null else to_jsonb(named) end);

  perform 1 from public.groups g where g.id = remind_recipients.context_id and g.archived_at is null;
  if not found or not private.is_group_member(remind_recipients.context_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;

  -- A repeat of a call that reminded someone returns that answer (looked up again under the lock below).
  select r.request, r.result into prior_req, prior from private.remind_requests r
    where r.actor_id = uid and r.client_key = remind_recipients.client_key and r.created_at > now() - interval '7 days';
  if found then
    if prior_req is distinct from req then raise exception 'client_key_reused' using errcode = 'P0001'; end if;
    return prior;
  end if;

  -- Pending invites in this group that this person manages, and that were asked for. Nothing to do: answer without
  -- locking or storing anything.
  if not exists (
    select 1 from public.group_invites i
      where i.group_id = remind_recipients.context_id and i.status = 'pending'
        and (everyone or i.recipient_id = any (named))
        and (i.inviter_id = uid or exists (select 1 from public.groups g where g.id = i.group_id and g.owner_id = uid))) then
    return jsonb_build_object('sent_count', 0, 'skipped_count', case when everyone then 0 else cardinality(named) end);
  end if;

  -- Overlapping taps wait here, so the stored answer below is visible to the second one and each person is reminded once.
  perform 1 from public.groups g where g.id = remind_recipients.context_id and g.archived_at is null for update;
  if not found or not private.is_group_member(remind_recipients.context_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  delete from private.remind_requests r where (r.actor_id, r.client_key) in (
    select o.actor_id, o.client_key from private.remind_requests o where o.created_at <= now() - interval '7 days'
      order by o.created_at limit 200);
  select r.request, r.result into prior_req, prior from private.remind_requests r
    where r.actor_id = uid and r.client_key = remind_recipients.client_key;
  if found then
    if prior_req is distinct from req then raise exception 'client_key_reused' using errcode = 'P0001'; end if;
    return prior;
  end if;

  select coalesce(array_agg(i.id order by i.id), '{}') into wanted
    from public.group_invites i
    where i.group_id = remind_recipients.context_id and i.status = 'pending'
      and (everyone or i.recipient_id = any (named))
      and (i.inviter_id = uid or exists (select 1 from public.groups g where g.id = i.group_id and g.owner_id = uid));

  -- Locked in id order, rechecked under the lock, then stamped. Due means nobody reminded this person in this group
  -- in the last 24 hours, through this invite or any earlier one.
  with due as (
    select i.id from public.group_invites i
      where i.id = any (wanted) and i.status = 'pending'
        and not exists (select 1 from public.group_invites o
          where o.group_id = i.group_id and o.recipient_id = i.recipient_id and o.last_reminded_at > now() - interval '24 hours')
      order by i.id for update
  ), upd as (
    update public.group_invites i set last_reminded_at = now(), remind_count = i.remind_count + 1
      from due where i.id = due.id returning i.id
  )
  select coalesce(array_agg(u.id), '{}') into reminded from upd u;
  sent := cardinality(reminded);
  if sent > 0 then perform private.enqueue_group_invite_reminders(reminded, uid); end if;

  -- Everyone asked for who was not reminded is skipped, whatever the reason. "All pending" asks for the pending
  -- invites the caller manages, so the two numbers always add up to the people the tap was meant for.
  total := case when everyone then cardinality(wanted) else cardinality(named) end;
  result := jsonb_build_object('sent_count', sent, 'skipped_count', total - sent);
  if sent > 0 then
    insert into private.remind_requests (actor_id, client_key, context_id, request, result)
      values (uid, remind_recipients.client_key, remind_recipients.context_id, req, result)
      on conflict on constraint remind_requests_pkey do update
        set context_id = excluded.context_id, request = excluded.request, result = excluded.result, created_at = now();
  end if;
  return result;
end $$;
revoke all on function public.remind_recipients(uuid, text, uuid[], boolean, uuid) from public, anon;
grant execute on function public.remind_recipients(uuid, text, uuid[], boolean, uuid) to authenticated;

commit;
