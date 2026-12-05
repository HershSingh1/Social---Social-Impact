-- TEC-174 (N1 backend 1 of 3): the Activity feed. One row per (event, recipient), written in the same
-- transaction that enqueues the push outbox row, so a person has the in-app item even when push is off,
-- suppressed or never delivered. Rows hold ids and a kind only (rule 8); names, titles and times are looked up
-- when the feed is read, and only for a viewer who can still see the target (list_activity, next migration).
-- notification_log stays the service-only delivery queue.
begin;

-- The feed's own row. Targets are plain nullable ids so a new producer can add a kind without a schema change:
-- the group-invite work (A4) writes kind 'group_invite' with group_id through private.write_activity.
-- Recipients get no table privileges: they read through list_activity, which re-checks access to the target.
create table public.activity_items (
  id uuid primary key default gen_random_uuid(),
  event_key text not null check (length(event_key) between 1 and 200),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind ~ '^[a-z][a-z_]{0,39}$'),
  category text not null check (category in ('invites', 'reminders', 'updates')),
  actor_id uuid references public.profiles(id) on delete set null,
  group_id uuid references public.groups(id) on delete cascade,
  round_id uuid references public.planning_rounds(id) on delete cascade,
  pick_id uuid references public.picks(id) on delete cascade,
  plan_id uuid references public.plans(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint activity_items_event_recipient unique (event_key, recipient_id)
);
create index activity_items_feed on public.activity_items(recipient_id, created_at desc, id desc);
create index activity_items_feed_category on public.activity_items(recipient_id, category, created_at desc, id desc);
create index activity_items_unread on public.activity_items(recipient_id) where read_at is null;
create index activity_items_plan on public.activity_items(plan_id, recipient_id) where plan_id is not null;
create index activity_items_pick on public.activity_items(pick_id, recipient_id) where pick_id is not null;

alter table public.activity_items enable row level security;
revoke all on table public.activity_items from public, anon, authenticated;
-- Defence in depth: if a grant is ever added, a person still sees only their own rows.
create policy own_activity on public.activity_items for select to authenticated
  using (recipient_id = (select auth.uid()));

-- Which segment a kind belongs to. A kind that is neither an invitation nor a reminder shows under All only.
create function private.activity_category(kind text) returns text
language sql immutable set search_path = '' as $$
  select case kind
    when 'plan_sent' then 'invites'
    when 'group_invite' then 'invites'
    when 'pick_closing' then 'reminders'
    when 'organizer_nudge' then 'reminders'
    when 'plan_again' then 'reminders'
    else 'updates'
  end
$$;
revoke all on function private.activity_category(text) from public, anon, authenticated;

-- The one place that writes the feed. Each recipient gets at most one row per event, so a retry never
-- duplicates. A missing group is read from the plan or pick. The actor is the organizer of the plan or pick
-- unless the caller names one, and is left out when it is the recipient. Returns how many rows are new.
create function private.write_activity(
  event text, activity_kind text, who uuid[],
  for_plan uuid default null, for_pick uuid default null, for_round uuid default null,
  for_group uuid default null, by_actor uuid default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with ctx as (
    select
      coalesce(for_group, p.group_id, pk.group_id, r.group_id) as gid,
      coalesce(by_actor, p.organizer_id, pk.organizer_id, r.organizer_id) as aid
    from (select 1) one
    left join public.plans p on p.id = for_plan
    left join public.picks pk on pk.id = for_pick
    left join public.planning_rounds r on r.id = for_round
  ), ins as (
    insert into public.activity_items (event_key, recipient_id, kind, category, actor_id, group_id, round_id, pick_id, plan_id)
      select event, w.u, activity_kind, private.activity_category(activity_kind),
             case when ctx.aid = w.u then null else ctx.aid end, ctx.gid, for_round, for_pick, for_plan
      from (select distinct x as u from unnest(who) x where x is not null) w, ctx
      on conflict on constraint activity_items_event_recipient do nothing
      returning 1
  )
  select count(*) into n from ins;
  return n;
end $$;
revoke all on function private.write_activity(text, text, uuid[], uuid, uuid, uuid, uuid, uuid) from public, anon, authenticated;

-- Same as before, plus the feed row. The feed ignores notification preferences: a preference turns off the
-- push, not the person's own record of what happened. The return value is unchanged (who got a push row).
create or replace function private.write_notifications(event text, notif_kind text, who uuid[], for_plan uuid, for_pick uuid)
returns uuid[]
language plpgsql security definer set search_path = '' as $$
declare written uuid[];
begin
  perform private.write_activity(event, notif_kind, who, for_plan, for_pick);
  with ins as (
    insert into public.notification_log (event_key, user_id, kind, plan_id, pick_id)
      select event, u, notif_kind, for_plan, for_pick
      from (select distinct x as u from unnest(who) x where x is not null) w
      where not exists (select 1 from public.notification_prefs np
                        where np.user_id = w.u and np.kind = notif_kind and not np.enabled)
      on conflict on constraint notification_log_event_user do nothing
      returning user_id
  )
  select coalesce(array_agg(i.user_id order by i.user_id), '{}') into written from ins i;
  return written;
end $$;

-- Answering an invitation or voting settles the items that asked for it. Read, not deleted: the history stays.
create function private.settle_plan_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('going', 'maybe', 'cant_go') and old.status is distinct from new.status then
    update public.activity_items a set read_at = now()
      where a.recipient_id = new.user_id and a.plan_id = new.plan_id and a.read_at is null
        and a.kind in ('plan_sent', 'material_change', 'organizer_nudge');
  end if;
  return new;
end $$;
revoke all on function private.settle_plan_activity() from public, anon, authenticated;
create trigger settle_plan_activity after update of status on public.rsvps
  for each row execute function private.settle_plan_activity();

create function private.settle_pick_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.complete then
    update public.activity_items a set read_at = now()
      where a.recipient_id = new.user_id and a.pick_id = new.pick_id and a.read_at is null
        and a.kind in ('pick_opened', 'pick_closing');
  end if;
  return new;
end $$;
revoke all on function private.settle_pick_activity() from public, anon, authenticated;
create trigger settle_pick_activity after insert or update of complete on public.pick_voter_status
  for each row execute function private.settle_pick_activity();

-- People who already hold outbox rows start with a feed. Marked read so the first open is not a flood.
insert into public.activity_items (event_key, recipient_id, kind, category, actor_id, group_id, pick_id, plan_id, created_at, read_at)
  select l.event_key, l.user_id, l.kind, private.activity_category(l.kind),
         case when coalesce(p.organizer_id, pk.organizer_id) = l.user_id then null else coalesce(p.organizer_id, pk.organizer_id) end,
         coalesce(p.group_id, pk.group_id), l.pick_id, l.plan_id, l.created_at, l.created_at
  from public.notification_log l
  left join public.plans p on p.id = l.plan_id
  left join public.picks pk on pk.id = l.pick_id
  where l.created_at > now() - interval '30 days'
  on conflict on constraint activity_items_event_recipient do nothing;

commit;
