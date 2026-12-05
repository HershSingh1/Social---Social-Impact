-- TEC-174 (N1 backend 3 of 3): quiet hours. A person picks a wall-clock window and an IANA zone. While the
-- window is open the sender leaves their push rows alone; they go out when it closes. Nothing is lost: the feed
-- row (activity_items) was written with the outbox row, and rows older than 24 hours are still dropped by the
-- sender, so a window can delay a push by at most that long. The window is private to its owner.
begin;

create table public.quiet_hours (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  enabled boolean not null,
  start_time time not null,
  end_time time not null check (end_time <> start_time),
  time_zone text not null check (length(time_zone) between 1 and 64),
  updated_at timestamptz not null default now()
);
alter table public.quiet_hours enable row level security;
revoke all on table public.quiet_hours from public, anon, authenticated;
grant select on table public.quiet_hours to authenticated;
create policy own_quiet_hours on public.quiet_hours for select to authenticated
  using (user_id = (select auth.uid()));

-- Saves the caller's window. Turning it off keeps the times so the toggle remembers them. The window may cross
-- midnight (22:00 to 08:00). Equal start and end is rejected: it would mean either never or always.
create function public.set_quiet_hours(enabled boolean, start_time time, end_time time, time_zone text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_profile();
begin
  if set_quiet_hours.enabled is null or set_quiet_hours.start_time is null or set_quiet_hours.end_time is null then
    raise exception 'invalid_window' using errcode = '22023';
  end if;
  if set_quiet_hours.start_time = set_quiet_hours.end_time then
    raise exception 'empty_window' using errcode = '22023';
  end if;
  if set_quiet_hours.time_zone is null
     or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = set_quiet_hours.time_zone) then
    raise exception 'invalid_time_zone' using errcode = '22023';
  end if;
  insert into public.quiet_hours (user_id, enabled, start_time, end_time, time_zone)
    values (uid, set_quiet_hours.enabled, set_quiet_hours.start_time, set_quiet_hours.end_time, set_quiet_hours.time_zone)
    on conflict on constraint quiet_hours_pkey do update
      set enabled = excluded.enabled, start_time = excluded.start_time, end_time = excluded.end_time,
          time_zone = excluded.time_zone, updated_at = now();
end $$;
revoke all on function public.set_quiet_hours(boolean, time, time, text) from public, anon;
grant execute on function public.set_quiet_hours(boolean, time, time, text) to authenticated;

-- Is this person inside their window at this instant? The instant is read as wall-clock time in their zone, so a
-- window that crosses midnight and a daylight-saving change both follow the clock on their wall: with a window
-- of 01:30 to 03:30, the skipped hour of spring-forward is simply not there and the repeated hour of fall-back
-- is inside twice. No row or a disabled row means never.
create function private.in_quiet_hours(uid uuid, at timestamptz default now()) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((
    select case when q.start_time < q.end_time then w.t >= q.start_time and w.t < q.end_time
                else w.t >= q.start_time or w.t < q.end_time end
    from public.quiet_hours q
    cross join lateral (select (at at time zone q.time_zone)::time as t) w
    where q.user_id = uid and q.enabled), false)
$$;
revoke all on function private.in_quiet_hours(uuid, timestamptz) from public, anon, authenticated;

-- The sender's claim skips rows whose owner is inside quiet hours, and drops a one-hour pick reminder that is
-- already moot. Same signature and result as before.
create or replace function public.claim_notifications(batch_size integer default 100)
returns table (
  log_id uuid, kind text, user_id uuid, plan_id uuid, pick_id uuid, tokens text[],
  actor_name text, subject text, group_name text, at_time timestamptz, prev_at_time timestamptz, time_zone text
)
language plpgsql security definer set search_path = '' as $$
begin
  if batch_size is null or batch_size not between 1 and 500 then
    raise exception 'invalid_batch_size' using errcode = '22023';
  end if;
  -- A one-hour reminder for a pick that has since closed or passed its deadline would be wrong now. It is
  -- settled without sending; the feed still holds the item.
  update public.notification_log l set sent_at = now()
    where l.sent_at is null and l.kind = 'pick_closing'
      and exists (select 1 from public.picks pk where pk.id = l.pick_id and (pk.state <> 'open' or pk.deadline <= now()));
  return query
  with picked as (
    select l.id from public.notification_log l
    where l.sent_at is null
      and l.created_at > now() - interval '24 hours'
      and (l.claimed_at is null or l.claimed_at < now() - interval '10 minutes')
      and not private.in_quiet_hours(l.user_id)
    order by l.created_at, l.id
    limit claim_notifications.batch_size
    for update skip locked
  ),
  claimed as (
    update public.notification_log l
      set claimed_at = now(),
          sent_at = case when exists (select 1 from public.push_tokens t where t.user_id = l.user_id)
                         then null else now() end
      from picked pk where l.id = pk.id
      returning l.id, l.kind, l.user_id, l.plan_id, l.pick_id, l.created_at, l.sent_at
  )
  select c.id, c.kind, c.user_id, c.plan_id, c.pick_id,
    (select array_agg(t.token order by t.created_at desc, t.token)
       from (select tk.token, tk.created_at from public.push_tokens tk
             where tk.user_id = c.user_id order by tk.created_at desc, tk.token limit 10) t),
    org.display_name,
    case when c.kind = 'pick_opened' then pick.title
         when c.kind = 'pick_result' then win.name
         when c.plan_id is not null then p.experience_name end,
    grp.name,
    case when c.kind = 'pick_opened' then pick.deadline else cur.start_at end,
    prev.start_at,
    coalesce(cur.time_zone, 'America/Chicago')
  from claimed c
  left join public.plans p on p.id = c.plan_id
  left join public.plan_revisions cur on cur.plan_id = p.id and cur.revision = p.current_revision
  left join public.plan_revisions prev on prev.plan_id = p.id and prev.revision = p.current_revision - 1
  left join public.picks pick on pick.id = c.pick_id
  left join public.pick_options wo on wo.id = pick.winner_option_id
  left join public.experiences win on win.id = wo.experience_id
  left join public.groups grp on grp.id = pick.group_id
  left join public.profiles org on org.id = coalesce(p.organizer_id, pick.organizer_id)
  where c.sent_at is null
  order by c.created_at, c.id;
end $$;
revoke all on function public.claim_notifications(integer) from public, anon, authenticated;

-- The minute job wakes the sender only when a row could actually go out now.
create or replace function private.invoke_notify() returns void
language plpgsql security definer set search_path = '' as $$
declare url text; secret text;
begin
  if to_regclass('vault.decrypted_secrets') is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    return;
  end if;
  if not exists (select 1 from public.notification_log l
                 where l.sent_at is null and l.created_at > now() - interval '24 hours'
                   and (l.claimed_at is null or l.claimed_at < now() - interval '10 minutes')
                   and not private.in_quiet_hours(l.user_id)) then
    return;
  end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into url using 'notify_url';
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into secret using 'notify_secret';
  if url is null or secret is null then return; end if;
  perform net.http_post(
    url := url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
end $$;
revoke all on function private.invoke_notify() from public, anon, authenticated;

commit;
