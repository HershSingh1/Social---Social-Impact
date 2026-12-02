-- TEC-173 (A4 backend 2 of 2): remind_recipients, the lobby's Remind and Remind all.
-- A reminder targets pending invites only. An accepted, declined or revoked invite, someone who was never invited,
-- and an invite reminded in the last 24 hours are skipped and counted. The call returns what actually happened:
-- {sent_count, skipped_count}. A retry with the same client_key returns the first answer and reminds nobody again.
begin;

-- What a double tap or a lost response must not repeat (rule 3). Private: no client access at all.
create table private.remind_requests (
  actor_id uuid not null references public.profiles(id) on delete cascade,
  client_key uuid not null,
  context_id uuid not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (actor_id, client_key)
);
alter table private.remind_requests enable row level security;
revoke all on table private.remind_requests from public, anon, authenticated;

-- The seam for delivery. Today it does nothing: the push outbox (notification_log) has no group target yet, and the
-- feed that would carry a "group_invite" item (TEC-174, N1) is not merged. When N1 lands, replace this function
-- with one that calls private.write_activity(... 'group_invite' ...) and writes the push row for these invites.
-- It receives invite ids only (rule 8) and runs in the same transaction as the reminder, so the two cannot drift.
create function private.enqueue_group_invite_reminders(invite_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  null;
end $$;
revoke all on function private.enqueue_group_invite_reminders(uuid[]) from public, anon, authenticated;

-- context_id is the group, kind is 'group_invite' (the only kind so far). Name people with recipient_ids, or pass
-- all_pending => true for every pending invite the caller may remind; not both, not neither. The caller must be the
-- group's owner or the person who sent the invite; any other pending invite counts as skipped, not as an error.
-- Rate limit: one reminder per invite per 24 hours (the same rule as the plan nudge). The invite rows are locked
-- while they are checked and updated, so two overlapping taps remind each person once.
create function public.remind_recipients(
  context_id uuid, kind text, recipient_ids uuid[], all_pending boolean, client_key uuid
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  prior jsonb;
  ctx uuid;
  wanted uuid[];
  reminded uuid[];
  sent integer;
  total integer;
  result jsonb;
begin
  if remind_recipients.client_key is null then raise exception 'invalid_request' using errcode = '22023'; end if;
  if remind_recipients.kind is distinct from 'group_invite' then raise exception 'unsupported_kind' using errcode = 'P0001'; end if;
  if (remind_recipients.recipient_ids is null) <> coalesce(remind_recipients.all_pending, false) then
    raise exception 'invalid_recipients' using errcode = '22023';
  end if;
  if cardinality(coalesce(remind_recipients.recipient_ids, '{}')) > 100 then
    raise exception 'too_many_recipients' using errcode = '22023';
  end if;

  -- The group row lock also serialises two taps from the same person, so the stored answer below is read after
  -- the first tap commits.
  perform 1 from public.groups g where g.id = remind_recipients.context_id and g.archived_at is null for update;
  if not found or not private.is_group_member(remind_recipients.context_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;

  select r.result, r.context_id into prior, ctx from private.remind_requests r
    where r.actor_id = uid and r.client_key = remind_recipients.client_key;
  if found then
    if ctx <> remind_recipients.context_id then raise exception 'client_key_reused' using errcode = 'P0001'; end if;
    return prior;
  end if;

  -- Pending invites in this group that this person may remind and that are not rate limited.
  select coalesce(array_agg(i.id order by i.id), '{}') into wanted
    from public.group_invites i
    where i.group_id = remind_recipients.context_id and i.status = 'pending'
      and (coalesce(remind_recipients.all_pending, false) or i.recipient_id = any (remind_recipients.recipient_ids))
      and (i.inviter_id = uid or exists (select 1 from public.groups g where g.id = i.group_id and g.owner_id = uid));

  with due as (
    select i.id from public.group_invites i
      where i.id = any (wanted) and i.status = 'pending'
        and (i.last_reminded_at is null or i.last_reminded_at <= now() - interval '24 hours')
      order by i.id for update
  ), upd as (
    update public.group_invites i set last_reminded_at = now(), remind_count = i.remind_count + 1
      from due where i.id = due.id returning i.id
  )
  select coalesce(array_agg(u.id), '{}') into reminded from upd u;
  sent := cardinality(reminded);
  if sent > 0 then perform private.enqueue_group_invite_reminders(reminded); end if;

  -- Everyone asked for who was not reminded is skipped, whatever the reason; "all pending" counts the pending
  -- invites the caller may remind, so the two numbers always add up to the people the tap was meant for.
  total := case when coalesce(remind_recipients.all_pending, false) then cardinality(wanted)
                else cardinality((select array_agg(distinct x) from unnest(remind_recipients.recipient_ids) x where x is not null)) end;
  result := jsonb_build_object('sent_count', sent, 'skipped_count', greatest(total, 0) - sent);
  insert into private.remind_requests (actor_id, client_key, context_id, result)
    values (uid, remind_recipients.client_key, remind_recipients.context_id, result);
  return result;
end $$;
revoke all on function public.remind_recipients(uuid, text, uuid[], boolean, uuid) from public, anon;
grant execute on function public.remind_recipients(uuid, text, uuid[], boolean, uuid) to authenticated;

commit;
