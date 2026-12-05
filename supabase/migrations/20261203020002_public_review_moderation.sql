-- TEC-178 (M2): a reviewer can hide a public review. The hide is written to an append-only log that no client reads,
-- and the review leaves list_public_reviews and its average in the same read (hidden_at is part of the visible set).
begin;

-- No foreign key on review_id: the log outlives a review deleted with its author's account. It holds no review text.
create table private.review_moderation_log (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null check (action = 'hide'),
  reason text check (reason is null or char_length(reason) between 1 and 300),
  created_at timestamptz not null default now()
);
revoke all on table private.review_moderation_log from public, anon, authenticated;

-- Reviewers only (private.is_reviewer). Hiding twice keeps the first actor and time and writes no second log row.
-- A reviewer who is not one, and a review that does not exist, get distinct errors: reviewers are an internal role.
create function public.hide_public_review(review_id uuid, reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.require_profile();
  clean_reason text := nullif(btrim(reason), '');
begin
  if not private.is_reviewer() then raise exception 'not_reviewer' using errcode = '42501'; end if;
  if char_length(clean_reason) > 300 then raise exception 'reason_too_long' using errcode = 'P0001'; end if;
  update public.public_reviews r set hidden_at = now(), hidden_by = actor
    where r.id = hide_public_review.review_id and r.hidden_at is null;
  if found then
    insert into private.review_moderation_log (review_id, actor_id, action, reason)
      values (hide_public_review.review_id, actor, 'hide', clean_reason);
  elsif not exists (select 1 from public.public_reviews r where r.id = hide_public_review.review_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end $$;
revoke all on function public.hide_public_review(uuid, text) from public, anon, authenticated;
grant execute on function public.hide_public_review(uuid, text) to authenticated;

commit;
