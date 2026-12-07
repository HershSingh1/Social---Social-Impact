-- Figo QA package 3 (F06, F39), decisions P3-1 and P3-2 in docs/spec-decisions.md.
--   * Maybe on every plan. Every plan now opens the same 3.7 page (4223:5688) with Yes / Maybe / No, so respond_v2 stops
--     refusing Maybe on plans that no round made. The legacy respond RPC still takes Going and Can't go only.
--   * Rating right after the plan ends. Anyone still on the plan who answered Going can rate it as soon as it ends,
--     without first answering "Did you go?". Rating counts as saying you went, so it records attendance 'yes' in the same
--     transaction; the shared counts, public reviews and the profile's plans-done count keep reading attendance.
--     Someone who said they didn't go still can't rate.
--   * The organizer's "Did it happen?" and the attendance answer open when the plan ends instead of 2 hours after.
--   * group_history.you_went falls back to the RSVP: Going with no attendance answer reads as true once the plan ended.
-- No table or signature changes. Album photos still need attendance 'yes' (photos are on hold).
begin;

create or replace function private.respond_v2_for(uid uuid, plan_id uuid, revision integer, status text) returns jsonb
language plpgsql set search_path = '' as $$
declare p public.plans; rev public.plan_revisions;
begin
  if respond_v2_for.status is null or respond_v2_for.status not in ('going', 'maybe', 'cant_go') then
    raise exception 'invalid_status' using errcode = 'P0001';
  end if;
  select * into p from public.plans pl where pl.id = respond_v2_for.plan_id for update;
  if not found or p.state = 'draft' or not exists (
    select 1 from public.rsvps r where r.plan_id = p.id and r.user_id = uid and r.removed_at is null) then
    raise exception 'not_invited' using errcode = '42501';
  end if;
  if p.state = 'cancelled' then raise exception 'plan_cancelled' using errcode = 'P0001'; end if;
  select * into rev from public.plan_revisions v where v.plan_id = p.id and v.revision = p.current_revision;
  if rev.start_at <= now() then raise exception 'answers_locked' using errcode = 'P0001'; end if;
  if respond_v2_for.revision is distinct from p.current_revision then
    raise exception 'stale_revision' using errcode = 'P0001', detail = p.current_revision::text;
  end if;
  if p.organizer_id = uid and respond_v2_for.status <> 'going' then
    raise exception 'organizer_cannot_decline' using errcode = 'P0001';
  end if;
  update public.rsvps r set status = respond_v2_for.status, revision = p.current_revision
    where r.plan_id = p.id and r.user_id = uid;
  return jsonb_build_object('revision', p.current_revision, 'counts', private.rsvp_counts_v2(p.id));
end $$;
revoke all on function private.respond_v2_for(uuid, uuid, integer, text) from public, anon, authenticated;

create or replace function public.report_outing(plan_id uuid, status text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.plans;
  ends timestamptz;
begin
  perform public.require_profile();
  if status is null or status not in ('happened', 'didnt_happen', 'not_sure') then
    raise exception 'invalid_status' using errcode = 'P0001';
  end if;
  select * into p from public.plans pl where pl.id = report_outing.plan_id;
  if not found or p.state = 'draft' or p.organizer_id is distinct from (select auth.uid()) then
    raise exception 'not_organizer' using errcode = '42501';
  end if;
  if p.state = 'cancelled' then raise exception 'plan_cancelled' using errcode = 'P0001'; end if;
  select v.end_at into ends from public.plan_revisions v where v.plan_id = p.id and v.revision = p.current_revision;
  if now() < ends then raise exception 'too_early' using errcode = 'P0001'; end if;
  insert into public.outing_reports as o (plan_id, organizer_status)
    values (p.id, report_outing.status)
    on conflict on constraint outing_reports_pkey do update set organizer_status = excluded.organizer_status, reported_at = now();
end $$;

create or replace function public.report_attendance(plan_id uuid, attended text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  p public.plans;
  ends timestamptz;
begin
  if attended is null or attended not in ('yes', 'no') then
    raise exception 'invalid_attended' using errcode = 'P0001';
  end if;
  select * into p from public.plans pl where pl.id = report_attendance.plan_id;
  if not found or p.state = 'draft' or not exists (
    select 1 from public.rsvps r where r.plan_id = p.id and r.user_id = uid
      and r.status = 'going' and r.removed_at is null
  ) then
    raise exception 'not_going' using errcode = '42501';
  end if;
  if p.state = 'cancelled' then raise exception 'plan_cancelled' using errcode = 'P0001'; end if;
  select v.end_at into ends from public.plan_revisions v where v.plan_id = p.id and v.revision = p.current_revision;
  if now() < ends then raise exception 'too_early' using errcode = 'P0001'; end if;
  insert into public.attendance as a (plan_id, user_id, attended)
    values (p.id, uid, report_attendance.attended)
    on conflict on constraint attendance_pkey do update set attended = excluded.attended, updated_at = now();
end $$;

-- Who may rate: still on the plan, and either said they went, or answered Going and never said they didn't go. Same not_attended error for
-- everyone else, a draft and a missing plan; too_early before the end; plan_cancelled after the access check, as before.
create or replace function public.set_feedback(plan_id uuid, rating text, tags text[], reason text, shared boolean, stars smallint default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  p public.plans;
  ends timestamptz;
  clean_tags text[];
  clean_reason text := nullif(trim(set_feedback.reason), '');
  chosen text := set_feedback.rating;
begin
  if stars is not null and stars not between 1 and 5 then
    raise exception 'invalid_stars' using errcode = 'P0001';
  end if;
  if chosen is null and stars is not null then
    select f.rating into chosen from public.feedback f where f.plan_id = set_feedback.plan_id and f.user_id = uid;
    chosen := coalesce(chosen, case when stars >= 4 then 'would_do_again' when stars = 3 then 'maybe' else 'not_for_me' end);
  end if;
  if chosen is null or chosen not in ('would_do_again', 'maybe', 'not_for_me') then
    raise exception 'invalid_rating' using errcode = 'P0001';
  end if;
  if shared is null then raise exception 'invalid_shared' using errcode = 'P0001'; end if;
  if tags is not null and not (tags <@ private.feedback_tags()) then
    raise exception 'invalid_tags' using errcode = 'P0001';
  end if;
  if clean_reason is not null and char_length(clean_reason) > 500 then
    raise exception 'reason_too_long' using errcode = 'P0001';
  end if;
  select * into p from public.plans pl where pl.id = set_feedback.plan_id;
  if not found or p.state = 'draft' or not exists (
    select 1 from public.rsvps r
    where r.plan_id = p.id and r.user_id = uid and r.removed_at is null
      and coalesce((select a.attended = 'yes' from public.attendance a where a.plan_id = p.id and a.user_id = uid),
        r.status = 'going')
  ) then
    raise exception 'not_attended' using errcode = '42501';
  end if;
  if p.state = 'cancelled' then raise exception 'plan_cancelled' using errcode = 'P0001'; end if;
  select v.end_at into ends from public.plan_revisions v where v.plan_id = p.id and v.revision = p.current_revision;
  if now() < ends then raise exception 'too_early' using errcode = 'P0001'; end if;
  insert into public.attendance (plan_id, user_id, attended) values (p.id, uid, 'yes')
    on conflict on constraint attendance_pkey do nothing;
  select coalesce(array_agg(t order by array_position(private.feedback_tags(), t)), '{}') into clean_tags
    from (select distinct unnest(coalesce(set_feedback.tags, '{}')) t) u;
  insert into public.feedback as f (plan_id, user_id, rating, tags, reason, shared, stars)
    values (p.id, uid, chosen, clean_tags, clean_reason, set_feedback.shared, set_feedback.stars)
    on conflict on constraint feedback_pkey do update
      set rating = excluded.rating, tags = excluded.tags, reason = excluded.reason,
          shared = excluded.shared, stars = coalesce(excluded.stars, f.stars), updated_at = now();
end $$;

create or replace function public.group_history(group_id uuid) returns table (
  plan_id uuid, activity_name text, start_at timestamptz, end_at timestamptz, time_zone text,
  cancelled boolean, organizer_status text, you_went boolean,
  going_count integer, attended_count integer, counts_as_outing boolean
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_profile();
  if not private.is_group_member(group_history.group_id) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  return query
    select p.id, p.experience_name, v.start_at, v.end_at, v.time_zone,
      p.state = 'cancelled', o.organizer_status,
      coalesce(
        (select a.attended = 'yes' from public.attendance a where a.plan_id = p.id and a.user_id = (select auth.uid())),
        (select true from public.rsvps r where r.plan_id = p.id and r.user_id = (select auth.uid())
          and r.status = 'going' and r.removed_at is null)),
      (select count(*)::integer from public.rsvps r
        where r.plan_id = p.id and r.status = 'going' and r.removed_at is null),
      (select count(*)::integer from public.attendance a
        where a.plan_id = p.id and a.attended = 'yes'
          and exists (select 1 from public.rsvps r where r.plan_id = p.id and r.user_id = a.user_id and r.removed_at is null)),
      p.state <> 'cancelled' and coalesce(o.organizer_status = 'happened', false)
    from public.plans p
    join public.plan_revisions v on v.plan_id = p.id and v.revision = p.current_revision
    left join public.outing_reports o on o.plan_id = p.id
    where p.group_id = group_history.group_id and p.state in ('sent', 'cancelled') and v.end_at <= now()
    order by v.end_at desc, p.id;
end $$;

commit;
