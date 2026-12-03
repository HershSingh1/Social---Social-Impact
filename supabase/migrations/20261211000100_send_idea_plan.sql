-- Own idea at a set time (3.1 New plan, "I already have an idea" → Pick a time). send_plan needs a published catalog
-- listing, and start_round refuses mode 'fixed', so a free-text idea had no way to become a plan at a fixed time.
-- send_idea_plan makes the same sent plan as send_plan without a listing: experience_id stays null, the idea's title
-- is the plan's name, and there is no price or booking to snapshot. Additive: send_plan is unchanged.
create function public.send_idea_plan(client_key uuid, group_id uuid, title text, start_local text, end_local text,
  meeting_point text, note text default null, recipients uuid[] default '{}', time_zone text default 'America/Chicago')
  returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid;
  req private.send_plan_requests;
  name text;
  point text;
  note_text text;
  start_utc timestamptz;
  end_utc timestamptz;
  invitees uuid[];
  who uuid;
  pid uuid;
  hash text;
  ts_re constant text := '^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$';
begin
  perform public.require_profile();
  uid := (select auth.uid());
  if client_key is null then raise exception 'invalid_client_key' using errcode = 'P0001'; end if;
  if time_zone is distinct from 'America/Chicago' then raise exception 'invalid_time_zone' using errcode = 'P0001'; end if;
  name := btrim(coalesce(title, ''));
  point := btrim(coalesce(meeting_point, ''));
  note_text := nullif(btrim(coalesce(note, '')), '');
  invitees := coalesce((select array_agg(distinct r order by r) from unnest(recipients) r where r is not null and r <> uid), '{}');
  -- 'idea' in the hash keeps a send_plan key and a send_idea_plan key with the same fields from matching.
  hash := md5(jsonb_build_array('idea', group_id, name, start_local, end_local, point, note_text, invitees, time_zone)::text);

  perform pg_advisory_xact_lock(hashtextextended('send_plan:' || client_key::text, 0));
  select * into req from private.send_plan_requests r where r.client_key = send_idea_plan.client_key;
  if found then
    if req.user_id <> uid or req.payload_hash <> hash then raise exception 'client_key_conflict' using errcode = 'P0001'; end if;
    return req.plan_id;
  end if;

  if not private.is_group_member(group_id) then raise exception 'not_a_member' using errcode = '42501'; end if;
  if exists (select 1 from public.groups g where g.id = send_idea_plan.group_id and g.archived_at is not null) then
    raise exception 'group_archived' using errcode = 'P0001';
  end if;
  if char_length(name) not between 1 and 80 then raise exception 'invalid_title' using errcode = 'P0001'; end if;
  if char_length(point) not between 1 and 200 then raise exception 'invalid_meeting_point' using errcode = 'P0001'; end if;
  if char_length(note_text) > 500 then raise exception 'invalid_note' using errcode = 'P0001'; end if;
  if start_local is null or end_local is null or start_local !~ ts_re or end_local !~ ts_re then
    raise exception 'invalid_times' using errcode = 'P0001';
  end if;
  start_utc := private.local_to_utc(start_local::timestamp);
  end_utc := private.local_to_utc(end_local::timestamp);
  if start_utc <= now() or end_utc <= start_utc then raise exception 'invalid_times' using errcode = 'P0001'; end if;
  foreach who in array invitees loop
    if not exists (select 1 from public.group_members m where m.group_id = send_idea_plan.group_id and m.user_id = who
                   and m.removed_at is null and not m.blocked) then
      raise exception 'recipient_not_a_member' using errcode = 'P0001';
    end if;
  end loop;

  insert into public.plans (group_id, organizer_id, experience_id, experience_name, experience_category,
                            state, current_revision, client_key)
    values (group_id, uid, null, name, 'Own idea', 'sent', 1, client_key) returning id into pid;
  insert into public.plan_revisions (plan_id, revision, start_at, end_at, time_zone, meeting_point, note,
                                     price_snapshot, booking_required)
    values (pid, 1, start_utc, end_utc, time_zone, point, note_text,
            jsonb_build_object('kind', 'unknown', 'min', null, 'max', null), false);
  insert into public.rsvps (plan_id, user_id, status, revision) values (pid, uid, 'going', 1);
  insert into public.rsvps (plan_id, user_id, status, revision)
    select pid, r, 'awaiting', 1 from unnest(invitees) r;
  insert into private.send_plan_requests (client_key, user_id, plan_id, payload_hash) values (client_key, uid, pid, hash);
  return pid;
end $$;
revoke all on function public.send_idea_plan(uuid, uuid, text, text, text, text, text, uuid[], text) from public, anon;
grant execute on function public.send_idea_plan(uuid, uuid, text, text, text, text, text, uuid[], text) to authenticated;
