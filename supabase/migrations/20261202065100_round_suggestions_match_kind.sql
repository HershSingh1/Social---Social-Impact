-- TEC-168 (PLAN-4, PR #145 review, decision PL1 in docs/spec-decisions.md): list_round_suggestions returns a match
-- percentage, the listing's kind and its map position, and takes a kind filter. Same signature, and every field it
-- returned before is still there, so existing callers keep working.
--   * kind: 'event' (catalog, fixed sessions), 'place' (catalog, open hours) or 'experience' (an approved local spot,
--     the Community experiences). Premium is a visual label only: every member gets every kind.
--   * match_pct: per eligible member, their round quiz answer on the listing (yes 1, maybe 0.5, no 0), else their best
--     interests answer among the interests mapped to the listing's category, else no signal. The percentage is the mean
--     over members with a signal, and null with fewer than 3 of them, so a small group never reads one person's
--     private interests (N6) off a card. The same 3-member floor as the group budget (N5).
--   * lat, lng: the client shows miles from the device when location is already allowed, else the area.
begin;

-- The interests (onboarding 1.4 chips) that speak for a catalog category. Games and trivia has none.
create function private.category_interests(category text) returns text[]
language sql immutable set search_path = '' as $$
  select case category
    when 'Food and drink' then array['brunch', 'coffee', 'food_trucks', 'cocktails', 'dessert']
    when 'Music and film' then array['concerts', 'comedy', 'theater', 'live_jazz', 'film']
    when 'Outdoors' then array['hiking', 'kayaking']
    when 'Active' then array['climbing', 'pickup_sports']
    when 'Art and walks' then array['museums', 'markets']
    when 'Make something' then array['workshops']
    else '{}'::text[]
  end $$;
revoke all on function private.category_interests(text) from public, anon, authenticated;

create function private.listing_kind(e public.experiences) returns text
language sql immutable set search_path = '' as $$
  select case when e.origin = 'local_spot' then 'experience' when e.timing_kind = 'fixed' then 'event' else 'place' end $$;
revoke all on function private.listing_kind(public.experiences) from public, anon, authenticated;

-- 0-100, or null when fewer than 3 eligible members have a signal for this listing. Never leaves the server per person.
create function private.round_match_pct(rid uuid, elig uuid[], e public.experiences) returns integer
language sql stable set search_path = '' as $$
  with signal as (
    select coalesce(
      (select case q.value when 'yes' then 1.0 when 'maybe' then 0.5 else 0.0 end
       from public.round_quiz_answers q where q.round_id = rid and q.user_id = u.uid and q.experience_id = e.id),
      (select max(case i.answer when 'yes' then 1.0 when 'maybe' then 0.5 else 0.0 end)
       from public.interests i where i.user_id = u.uid and i.category = any (private.category_interests(e.category)))) as s
    from unnest(elig) u(uid)
  )
  select case when count(s) >= 3 then round(100 * avg(s))::integer end from signal $$;
revoke all on function private.round_match_pct(uuid, uuid[], public.experiences) from public, anon, authenticated;

-- Published listings that fit one of this round's committed windows, best first: the round's own activities, then the
-- highest match (no match last), then name and id.
-- filters: {kind: 'all' | 'event' | 'place' | 'experience', activity: category | 'all',
-- price: 'any' | 'free' | 'under25' | 'under50', include_unknown_prices: bool}. cursor is the opaque next_cursor of
-- the previous page.
create or replace function public.list_round_suggestions(round_id uuid, window_id uuid, filters jsonb default '{}',
  cursor text default null, "limit" integer default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r public.planning_rounds; w public.round_windows; elig uuid[]; f jsonb := coalesce(filters, '{}');
  kind text; activity text; price text; cap numeric; include_unknown boolean; floor numeric; skip integer; lim integer;
  items jsonb; more boolean;
begin
  perform public.require_profile();
  select * into r from public.planning_rounds p where p.id = list_round_suggestions.round_id;
  if not found then raise exception 'round_not_found' using errcode = 'P0001'; end if;
  if not private.is_round_member(r.id) then raise exception 'not_a_member' using errcode = '42501'; end if;
  select * into w from public.round_windows x where x.id = list_round_suggestions.window_id and x.round_id = r.id;
  if not found then raise exception 'window_not_found' using errcode = 'P0001'; end if;

  if jsonb_typeof(f) <> 'object'
     or exists (select 1 from jsonb_object_keys(f) k where k not in ('kind', 'activity', 'price', 'include_unknown_prices'))
     or jsonb_typeof(f -> 'kind') not in ('string')
     or jsonb_typeof(f -> 'activity') not in ('string')
     or jsonb_typeof(f -> 'price') not in ('string')
     or jsonb_typeof(f -> 'include_unknown_prices') not in ('boolean')
     or coalesce(f ->> 'kind', 'all') not in ('all', 'event', 'place', 'experience')
     or coalesce(f ->> 'price', 'any') not in ('any', 'free', 'under25', 'under50')
     or length(f ->> 'activity') > 50 then
    raise exception 'invalid_filters' using errcode = 'P0001';
  end if;
  kind := coalesce(f ->> 'kind', 'all');
  activity := coalesce(f ->> 'activity', 'all');
  price := coalesce(f ->> 'price', 'any');
  cap := case price when 'free' then 0 when 'under25' then 25 when 'under50' then 50 end;
  include_unknown := coalesce((f ->> 'include_unknown_prices')::boolean, true);
  if list_round_suggestions.cursor is not null and list_round_suggestions.cursor !~ '^\d{1,6}$' then
    raise exception 'invalid_cursor' using errcode = 'P0001';
  end if;
  skip := coalesce(list_round_suggestions.cursor::integer, 0);
  lim := coalesce(list_round_suggestions."limit", 20);
  if lim not between 1 and 50 then raise exception 'invalid_limit' using errcode = 'P0001'; end if;

  elig := private.round_eligible(r.id);
  floor := private.round_budget_floor(r.group_id);

  with c as (
    select e.id, e.name, e.category, e.area, e.image_url, e.price_kind, e.price_min, e.price_max, e.timing_kind,
      e.duration_min, e.lat, e.lng, private.listing_kind(e) as kind,
      private.round_fit(e, w.start_at, w.end_at, r.time_zone) as fit,
      exists (select 1 from public.round_activities a where a.round_id = r.id and a.experience_id = e.id) as in_round,
      exists (select 1 from public.round_shortlist s where s.round_id = r.id and s.experience_id = e.id) as selected,
      e
    from public.experiences e
    where e.status = 'published' and (activity = 'all' or e.category = activity)
      and (kind = 'all' or private.listing_kind(e) = kind)
      and not private.round_budget_hidden(e, floor)
      and (cap is null or case when e.price_kind = 'free' then 0 when e.price_kind = 'unknown' then null
                               else coalesce(e.price_max, e.price_min) end <= cap
           or (include_unknown and (e.price_kind = 'unknown' or coalesce(e.price_max, e.price_min) is null)))
  ), fits as (
    select c.*, private.round_match_pct(r.id, elig, c.e) as match_pct from c where c.fit is not null
  ), page as (
    select * from fits order by in_round desc, match_pct desc nulls last, name, id offset skip limit lim + 1
  ), numbered as (
    select page.*, row_number() over (order by in_round desc, match_pct desc nulls last, name, id) as n from page
  )
  select coalesce(jsonb_agg(jsonb_build_object('experience_id', x.id, 'name', x.name, 'category', x.category,
      'kind', x.kind, 'area', x.area, 'lat', x.lat, 'lng', x.lng, 'image_url', x.image_url, 'price_kind', x.price_kind,
      'price_min', x.price_min, 'price_max', x.price_max, 'timing_kind', x.timing_kind, 'duration_min', x.duration_min,
      'session', nullif(x.fit, '{}'::jsonb), 'in_round', x.in_round, 'selected', x.selected,
      'match_pct', x.match_pct) order by x.n)
      filter (where x.n <= lim), '[]'), count(*) > lim
    into items, more from numbered x;

  return jsonb_build_object('items', items, 'next_cursor', case when more then (skip + lim)::text end,
    'window', jsonb_build_object('window_id', w.id, 'start_at', private.round_instant(w.start_at),
      'end_at', private.round_instant(w.end_at)),
    'version', r.version);
end $$;

commit;
