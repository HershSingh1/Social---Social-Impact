-- TEC-178 (M2, decision D24): public experience reviews. A review exists only because its author published it with
-- consent. Nothing is copied from private feedback (feedback.rating and feedback.reason stay private).
--
-- Attended means all of these hold when the review is published:
--   * the caller has an attendance row 'yes' for the plan (report_attendance writes it only for a Going, non-removed
--     invitee, on a sent plan, 2 hours after the current revision ended);
--   * the plan is still sent (not cancelled or a draft), its current revision has ended, and it has an experience;
--   * the caller's RSVP is still Going and not removed, and they are not a removed or blocked member of the plan's group.
-- Plan-link invitees outside the group can therefore publish. Joining a group is optional.
--
-- A review is visible while it is not retracted, not hidden by a reviewer and expires_at is in the future.
-- expires_at is published_at + 28 days. list_public_reviews computes items, count and average from that one set.
begin;

-- Same four tags as private feedback, same order. Adding one means a new migration that replaces this function.
create function private.review_tags() returns text[]
language sql immutable set search_path = '' as $$
  select array['Too pricey', 'Too far', 'Great for groups', 'Bad timing']
$$;
revoke all on function private.review_tags() from public, anon, authenticated;

-- One or two capital letters from a display name; empty when there is no name.
create function private.name_initials(name text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(string_agg(upper(left(w, 1)), '' order by n), '')
  from regexp_split_to_table(btrim(coalesce(name, '')), '\s+') with ordinality t(w, n)
  where w <> '' and n <= 2
$$;
revoke all on function private.name_initials(text) from public, anon, authenticated;

create table public.public_reviews (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid not null references public.plans(id) on delete cascade,
  experience_id uuid not null references public.experiences(id) on delete cascade,
  client_key uuid not null,
  stars integer not null check (stars between 1 and 5),
  tags text[] not null default '{}' check (tags <@ private.review_tags()),
  comment text check (comment is null or char_length(comment) between 1 and 500),
  consent boolean not null check (consent),
  published_at timestamptz not null default now(),
  expires_at timestamptz not null check (expires_at = published_at + interval '672 hours'),
  retracted_at timestamptz,
  hidden_at timestamptz,
  hidden_by uuid references public.profiles(id) on delete set null,
  unique (author_id, plan_id),
  unique (author_id, client_key)
);
create index public_reviews_listing on public.public_reviews(experience_id, published_at desc, id desc)
  where retracted_at is null and hidden_at is null;

alter table public.public_reviews enable row level security;
revoke all on table public.public_reviews from public, anon, authenticated;
grant select on table public.public_reviews to authenticated;
-- The author can read their own row (so the composer can tell whether a review exists). Everyone else reads through
-- list_public_reviews, which hides every private field. No client writes the table.
create policy own_review on public.public_reviews for select to authenticated
  using (author_id = (select auth.uid()));

-- publish_review: idempotent on (caller, client_key). The same key with the same content returns the original review,
-- the same key with different content is client_key_conflict, a second review of the same outing is already_reviewed.
-- Retracting does not reopen the outing: retrying the old key returns state 'retracted'.
create function public.publish_review(plan_id uuid, stars integer, tags text[], comment text,
                                      consent boolean, client_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.require_profile();
  listing uuid;
  review public.public_reviews;
  clean_tags text[];
  clean_comment text := nullif(btrim(comment), '');
begin
  if consent is not true then raise exception 'consent_required' using errcode = 'P0001'; end if;
  if client_key is null then raise exception 'client_key_required' using errcode = 'P0001'; end if;
  if stars is null or stars not between 1 and 5 then raise exception 'invalid_stars' using errcode = 'P0001'; end if;
  if char_length(clean_comment) > 500 then raise exception 'comment_too_long' using errcode = 'P0001'; end if;
  if tags is not null and not (tags <@ private.review_tags()) then raise exception 'invalid_tags' using errcode = 'P0001'; end if;
  select coalesce(array_agg(t order by array_position(private.review_tags(), t)), '{}') into clean_tags
    from (select distinct unnest(coalesce(publish_review.tags, '{}')) t) u;

  -- A lost reply and a retry land here, whatever has happened to the plan since.
  select * into review from public.public_reviews r where r.author_id = actor and r.client_key = publish_review.client_key;
  if not found then
    select p.experience_id into listing
      from public.plans p
      join public.plan_revisions v on v.plan_id = p.id and v.revision = p.current_revision
      join public.attendance a on a.plan_id = p.id and a.user_id = actor and a.attended = 'yes'
      join public.rsvps s on s.plan_id = p.id and s.user_id = actor and s.status = 'going' and s.removed_at is null
      left join public.group_members m on m.group_id = p.group_id and m.user_id = actor
      where p.id = publish_review.plan_id and p.state = 'sent' and p.experience_id is not null
        and v.end_at <= now() and m.removed_at is null and not coalesce(m.blocked, false);
    if not found then raise exception 'not_attended' using errcode = '42501'; end if;

    insert into public.public_reviews as r (author_id, plan_id, experience_id, client_key, stars, tags, comment, consent, expires_at)
      values (actor, publish_review.plan_id, listing, publish_review.client_key, publish_review.stars, clean_tags, clean_comment,
              true, now() + interval '672 hours')
      on conflict do nothing returning * into review;
    if not found then
      -- Either the outing already has a review from this person, or a concurrent call with this key won.
      select * into review from public.public_reviews r where r.author_id = actor and r.client_key = publish_review.client_key;
      if not found then raise exception 'already_reviewed' using errcode = 'P0001'; end if;
    end if;
  end if;

  if (review.plan_id, review.stars, review.tags, review.comment)
     is distinct from (publish_review.plan_id, publish_review.stars, clean_tags, clean_comment) then
    raise exception 'client_key_conflict' using errcode = 'P0001';
  end if;
  return jsonb_build_object('review_id', review.id, 'expires_at', review.expires_at,
    'state', case when review.retracted_at is not null then 'retracted'
                  when review.hidden_at is not null then 'hidden'
                  when review.expires_at <= now() then 'expired' else 'published' end);
end $$;

-- Author only, and a retry is a no-op. Same error for a missing review and someone else's.
create function public.retract_review(review_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.require_profile();
begin
  update public.public_reviews r set retracted_at = coalesce(r.retracted_at, now())
    where r.id = review_id and r.author_id = actor;
  if not found then raise exception 'no_access' using errcode = '42501'; end if;
end $$;

-- {average, count, items, next_cursor}. Items, count and average all come from `visible`, so a review that is hidden,
-- retracted or expired leaves the list and the aggregate in the same read. average is null when count is 0 (never a zero
-- rating). Items are newest first; pass next_cursor back to get the following page.
--   author_name      full name when the reader shares an active group with the author, otherwise null
--   author_initials  always; empty when the author has no name
--   is_mine          the reader's own review, which they can retract
-- No user id of any author is returned.
create function public.list_public_reviews(experience_id uuid, cursor jsonb default null, "limit" integer default 20)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  page_size integer := "limit";
  after_time timestamptz;
  after_id uuid;
begin
  if actor is null then raise exception 'sign_in_required' using errcode = '42501'; end if;
  if page_size is null or page_size not between 1 and 50 then raise exception 'invalid_limit' using errcode = 'P0001'; end if;
  if cursor is not null then
    begin
      after_time := (cursor ->> 'published_at')::timestamptz;
      after_id := (cursor ->> 'id')::uuid;
    exception when others then raise exception 'invalid_cursor' using errcode = 'P0001';
    end;
    if after_time is null or after_id is null then raise exception 'invalid_cursor' using errcode = 'P0001'; end if;
  end if;

  return (
    with visible as materialized (
      select r.id, r.author_id, r.stars, r.tags, r.comment, r.published_at
      from public.public_reviews r
      join public.experiences e on e.id = r.experience_id and e.status = 'published'
      where r.experience_id = list_public_reviews.experience_id
        and r.retracted_at is null and r.hidden_at is null and r.expires_at > now()
    ), batch as (
      select * from visible where after_id is null or (published_at, id) < (after_time, after_id)
      order by published_at desc, id desc limit page_size + 1
    ), page as (
      select * from batch order by published_at desc, id desc limit page_size
    ), shaped as (
      select p.id, p.stars, p.tags, p.comment, p.published_at, p.author_id = actor as is_mine,
        private.name_initials(a.display_name) as author_initials,
        case when exists (
          select 1 from public.group_members mine
          join public.group_members theirs on theirs.group_id = mine.group_id and theirs.user_id = p.author_id
          where mine.user_id = actor and mine.removed_at is null and not mine.blocked
            and theirs.removed_at is null and not theirs.blocked
        ) then a.display_name end as author_name
      from page p join public.profiles a on a.id = p.author_id
    )
    select jsonb_build_object(
      'average', (select round(avg(stars), 2) from visible),
      'count', (select count(*) from visible),
      'items', coalesce((select jsonb_agg(to_jsonb(s) order by s.published_at desc, s.id desc) from shaped s), '[]'::jsonb),
      'next_cursor', case when (select count(*) from batch) > page_size then
        (select jsonb_build_object('published_at', p.published_at, 'id', p.id) from page p order by p.published_at, p.id limit 1)
      end)
  );
end $$;

revoke all on function public.publish_review(uuid, integer, text[], text, boolean, uuid),
  public.retract_review(uuid), public.list_public_reviews(uuid, jsonb, integer) from public, anon, authenticated;
grant execute on function public.publish_review(uuid, integer, text[], text, boolean, uuid),
  public.retract_review(uuid), public.list_public_reviews(uuid, jsonb, integer) to authenticated;

commit;
