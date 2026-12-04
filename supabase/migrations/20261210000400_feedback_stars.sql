-- Private star rating (spec-decision R1, approved by Noah 2026-12-03). The Rate your last plan card on the group hub
-- (Figma 4223:5367) takes 1 to 5 stars. They are private to their author like the rest of `feedback`: the table's
-- own_feedback select policy shows a row only to its author, and nothing here changes who can read or write.
--
-- Additive: one nullable column, and `set_feedback` gains a trailing `stars smallint default null`. The old five-argument
-- call keeps working, and keeps any stars already saved (a call that passes none never clears them).
alter table public.feedback add column stars smallint check (stars between 1 and 5);

-- A new argument changes the function's signature, so the old one is replaced rather than overloaded (two overloads would
-- make named-argument calls from the app ambiguous).
drop function public.set_feedback(uuid, text, text[], text, boolean);

-- rating may be null only together with stars: the person's existing answer stays, or, for a first rating, it follows the
-- stars (4 or 5 would do again, 3 maybe, 1 or 2 not for me) because the row needs one of the three answers.
create function public.set_feedback(plan_id uuid, rating text, tags text[], reason text, shared boolean, stars smallint default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  p public.plans;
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
    select 1 from public.attendance a
      join public.rsvps r on r.plan_id = a.plan_id and r.user_id = a.user_id and r.removed_at is null
    where a.plan_id = p.id and a.user_id = uid and a.attended = 'yes'
  ) then
    raise exception 'not_attended' using errcode = '42501';
  end if;
  if p.state = 'cancelled' then raise exception 'plan_cancelled' using errcode = 'P0001'; end if;
  select coalesce(array_agg(t order by array_position(private.feedback_tags(), t)), '{}') into clean_tags
    from (select distinct unnest(coalesce(set_feedback.tags, '{}')) t) u;
  insert into public.feedback as f (plan_id, user_id, rating, tags, reason, shared, stars)
    values (p.id, uid, chosen, clean_tags, clean_reason, set_feedback.shared, set_feedback.stars)
    on conflict on constraint feedback_pkey do update
      set rating = excluded.rating, tags = excluded.tags, reason = excluded.reason,
          shared = excluded.shared, stars = coalesce(excluded.stars, f.stars), updated_at = now();
end $$;
revoke all on function public.set_feedback(uuid, text, text[], text, boolean, smallint) from public, anon;
grant execute on function public.set_feedback(uuid, text, text[], text, boolean, smallint) to authenticated;
