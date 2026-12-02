-- TEC-182. Replace the selected optional detail, or clear all details. Preserve the original setter's behavior.
begin;

create function public.edit_bucket_idea(
  idea_id uuid,
  client_key uuid,
  expected_version integer,
  title text,
  cost_cents integer default null,
  progress_done integer default null,
  progress_total integer default null,
  ends_on date default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  replay boolean;
  result jsonb;
  updated public.bucket_ideas;
begin
  if edit_bucket_idea.idea_id is null or edit_bucket_idea.expected_version is null
     or nullif(btrim(edit_bucket_idea.title), '') is null then
    raise exception 'invalid_edit' using errcode = '22023';
  end if;

  -- The setter owns validation, authorization, versioning and the retry receipt. Take its same lock so a
  -- concurrent retry cannot clear a detail a second time after a separate edit.
  perform pg_advisory_xact_lock(hashtextextended('set_bucket_idea:' || edit_bucket_idea.client_key::text, 0));
  select exists (select 1 from private.bucket_idea_requests r where r.client_key = edit_bucket_idea.client_key) into replay;
  result := public.set_bucket_idea(
    client_key => edit_bucket_idea.client_key, title => edit_bucket_idea.title, idea_id => edit_bucket_idea.idea_id,
    expected_version => edit_bucket_idea.expected_version, cost_cents => edit_bucket_idea.cost_cents,
    progress_done => edit_bucket_idea.progress_done, progress_total => edit_bucket_idea.progress_total,
    ends_on => edit_bucket_idea.ends_on
  );

  if replay or num_nonnulls(edit_bucket_idea.cost_cents, edit_bucket_idea.progress_done,
                           edit_bucket_idea.progress_total, edit_bucket_idea.ends_on) > 0 then
    return result;
  end if;

  update public.bucket_ideas i set cost_cents = null, progress_done = null, progress_total = null, ends_on = null
    where i.id = edit_bucket_idea.idea_id returning * into updated;
  return private.bucket_idea_json(updated);
end
$$;
revoke all on function public.edit_bucket_idea(uuid, uuid, integer, text, integer, integer, integer, date) from public, anon;
grant execute on function public.edit_bucket_idea(uuid, uuid, integer, text, integer, integer, integer, date) to authenticated;

commit;
