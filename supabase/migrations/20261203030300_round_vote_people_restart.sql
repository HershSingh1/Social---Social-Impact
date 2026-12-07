-- TEC-168 (PLAN-5 review of PR #146): who approved each activity, how many are free at each time, a fixed activity's
-- session at each time, organizer reminders to members who haven't voted, and starting over or cancelling after a
-- vote with no ballots. Additive: get_round_vote keeps every field it returned. Contract: app/src/features/rounds/contract.ts.
--   * get_round_vote: activities[].voter_ids (members who approved it, earliest ballot first; decision PL2),
--     times[].free_count (eligible members free for the whole time; null when it isn't whole hour cells) and
--     times[].sessions (for each fixed listing paired with the time, its session inside it). Time votes stay counts.
--   * remind_recipients: the shared reminder contract. Only kind 'round_vote' exists so far: the organizer reminds
--     eligible members who have no ballot. One organizer_nudge row per person, linked to the round's pick, at most
--     once per person per 3 hours.
--   * restart_round: from no_votes, a fresh round in shortlisting with the same members, activities, answers,
--     committed time and shortlist. The old round points at it (replaced_by). Same client_key returns the same round.
--   * cancel_round: the organizer ends a round that has no plan (collecting, shortlisting or no_votes).
begin;

alter table public.planning_rounds
  add column replaced_by uuid unique references public.planning_rounds(id) on delete set null,
  add column cancelled_at timestamptz;

create or replace function public.get_round_vote(round_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r public.planning_rounds; elig uuid[];
begin
  perform public.require_profile();
  select * into r from public.planning_rounds p where p.id = get_round_vote.round_id;
  if not found then raise exception 'round_not_found' using errcode = 'P0001'; end if;
  if not private.is_round_member(r.id) then raise exception 'not_a_member' using errcode = '42501'; end if;
  elig := private.round_eligible(r.id);
  return jsonb_build_object('stage', r.stage, 'vote_by', private.round_instant(r.vote_by),
    'eligible', cardinality(elig),
    'voted', (select count(*) from public.round_ballots b where b.round_id = r.id and b.user_id = any (elig)),
    'activities', (select coalesce(jsonb_agg(jsonb_build_object('experience_id', s.experience_id,
        'approvals', cardinality(v.ids), 'voter_ids', to_jsonb(v.ids)) order by s.position), '[]')
      from public.round_shortlist s
      cross join lateral (
        select coalesce(array_agg(x.user_id order by b.submitted_at, x.user_id), '{}') as ids
        from public.round_ballot_activities x
        join public.round_ballots b on b.round_id = x.round_id and b.user_id = x.user_id
        where x.round_id = r.id and x.experience_id = s.experience_id and x.user_id = any (elig)) v
      where s.round_id = r.id),
    'times', (select coalesce(jsonb_agg(jsonb_build_object('time_id', c.id, 'start_at', private.round_instant(c.start_at),
        'end_at', private.round_instant(c.end_at), 'ordinal', c.ordinal,
        'experience_ids', (select coalesce(jsonb_agg(p.experience_id order by p.experience_id), '[]')
                           from public.round_time_pairs p where p.time_id = c.id),
        'votes', (select count(*) from public.round_ballots b
                  where b.round_id = r.id and b.time_id = c.id and b.user_id = any (elig)),
        'free_count', private.round_window_free(r.id, elig, c.start_at, c.end_at),
        'sessions', (select coalesce(jsonb_agg(jsonb_build_object('experience_id', e.id) || f.fit order by e.id), '[]')
                     from public.round_time_pairs p
                     join public.experiences e on e.id = p.experience_id
                     cross join lateral (select private.round_fit(e, c.start_at, c.end_at, r.time_zone) as fit) f
                     where p.time_id = c.id and e.timing_kind = 'fixed' and f.fit is not null))
        order by c.ordinal), '[]') from public.round_time_candidates c where c.round_id = r.id),
    'totals_version', r.totals_version, 'version', r.version, 'result', r.close_result,
    'replaced_by', r.replaced_by);
end $$;

-- Round vote reminders, reached through public.remind_recipients with kind 'round_vote' (context_id is a round).
-- Exactly one of recipient_ids and all_pending. People who aren't
-- pending, were reminded about this vote in the last 3 hours or turned nudges off are skipped. A retry with the same
-- client_key writes nothing new and returns the first call's sent count.
create function private.remind_round_vote(context_id uuid, client_key uuid, recipient_ids uuid[], all_pending boolean)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  r public.planning_rounds; event text; pending uuid[]; asked uuid[]; sent integer;
begin
  if remind_round_vote.client_key is null then raise exception 'client_key_required' using errcode = 'P0001'; end if;
  if coalesce(remind_round_vote.all_pending, false) = (remind_round_vote.recipient_ids is not null) then
    raise exception 'invalid_recipients' using errcode = 'P0001';
  end if;
  select * into r from public.planning_rounds p where p.id = remind_round_vote.context_id for update;
  if not found then raise exception 'round_not_found' using errcode = 'P0001'; end if;
  if not private.is_round_member(r.id) then raise exception 'not_a_member' using errcode = '42501'; end if;
  if r.organizer_id <> uid then raise exception 'not_organizer' using errcode = '42501'; end if;
  if r.stage <> 'voting' or r.vote_by <= now() then raise exception 'voting_closed' using errcode = 'P0001'; end if;

  event := 'round_remind:' || r.id || ':' || remind_round_vote.client_key;
  pending := array(select u from unnest(private.round_eligible(r.id)) u
                   where u <> uid and not exists (select 1 from public.round_ballots b
                                                  where b.round_id = r.id and b.user_id = u));
  asked := case when remind_round_vote.all_pending then pending
                else array(select distinct x from unnest(remind_round_vote.recipient_ids) x where x is not null) end;
  perform private.write_notifications(event, 'organizer_nudge',
    array(select u from unnest(asked) u
          where u = any (pending)
            and not exists (select 1 from public.notification_log l
                            where l.pick_id = r.pick_id and l.user_id = u and l.kind = 'organizer_nudge'
                              and l.event_key <> event and l.created_at > now() - interval '3 hours')),
    null, r.pick_id);
  sent := (select count(*) from public.notification_log l where l.event_key = event);
  return jsonb_build_object('sent_count', sent, 'skipped_count', greatest(cardinality(asked) - sent, 0));
end $$;
revoke all on function private.remind_round_vote(uuid, uuid, uuid[], boolean) from public, anon, authenticated;

-- Locks a round for an organizer write.
create function private.round_for_organizer(rid uuid) returns public.planning_rounds
language plpgsql security definer set search_path = '' as $$
declare r public.planning_rounds;
begin
  select * into r from public.planning_rounds p where p.id = rid for update;
  if not found then raise exception 'round_not_found' using errcode = 'P0001'; end if;
  if not private.is_round_member(rid) then raise exception 'not_a_member' using errcode = '42501'; end if;
  if r.organizer_id <> (select auth.uid()) then raise exception 'not_organizer' using errcode = '42501'; end if;
  return r;
end $$;
revoke all on function private.round_for_organizer(uuid) from public, anon, authenticated;

-- Starts over after a vote with no ballots. The new round opens in shortlisting, so the organizer can change the
-- options before Start vote. Its vote runs as long as the last one did and closes before the committed time starts
-- (window_passed when less than an hour is left). Members still active in the group carry over with their answers.
create function public.restart_round(round_id uuid, client_key uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  r public.planning_rounds; n public.planning_rounds; members uuid[]; closes timestamptz; wid uuid;
begin
  if restart_round.client_key is null then raise exception 'client_key_required' using errcode = 'P0001'; end if;
  r := private.round_for_organizer(restart_round.round_id);
  if r.replaced_by is not null then
    select * into n from public.planning_rounds p where p.id = r.replaced_by;
    if n.client_key = restart_round.client_key then
      return jsonb_build_object('round_id', n.id, 'stage', n.stage, 'version', n.version);
    end if;
    raise exception 'already_restarted' using errcode = 'P0001', detail = n.id::text;
  end if;
  if r.stage <> 'no_votes' then raise exception 'not_restartable' using errcode = 'P0001'; end if;
  if exists (select 1 from public.planning_rounds p where p.organizer_id = uid and p.client_key = restart_round.client_key) then
    raise exception 'client_key_reused' using errcode = 'P0001';
  end if;
  closes := least(now() + greatest(coalesce(r.vote_by - r.vote_opened_at, interval '24 hours'), interval '1 hour'),
                  r.selected_start_at);
  if closes < now() + interval '1 hour' then raise exception 'window_passed' using errcode = 'P0001'; end if;
  perform 1 from public.groups g where g.id = r.group_id for update;
  if exists (select 1 from public.planning_rounds p
             where p.group_id = r.group_id and p.stage in ('collecting', 'shortlisting', 'voting')) then
    raise exception 'round_active' using errcode = 'P0001';
  end if;

  insert into public.planning_rounds (group_id, organizer_id, mode, title, description, start_date, end_date, time_zone,
      duration_min, day_start_hour, day_end_hour, collect_by, vote_by, repeat_rule, stage, overlap_version, client_key,
      request_hash)
    values (r.group_id, uid, r.mode, r.title, r.description, r.start_date, r.end_date, r.time_zone, r.duration_min,
      r.day_start_hour, r.day_end_hour, least(r.collect_by, now()), closes, r.repeat_rule, 'shortlisting',
      r.overlap_version, restart_round.client_key, 'restart:' || r.id)
    returning * into n;

  members := private.round_eligible(r.id);
  insert into public.round_members (round_id, user_id, quiz_version, quiz_submitted_at, availability_version,
      availability_submitted_at)
    select n.id, m.user_id, m.quiz_version, m.quiz_submitted_at, m.availability_version, m.availability_submitted_at
    from public.round_members m where m.round_id = r.id and m.user_id = any (members);
  insert into public.round_activities (round_id, experience_id, position)
    select n.id, a.experience_id, a.position from public.round_activities a where a.round_id = r.id;
  insert into public.round_quiz_answers (round_id, user_id, experience_id, value, updated_at)
    select n.id, q.user_id, q.experience_id, q.value, q.updated_at
    from public.round_quiz_answers q where q.round_id = r.id and q.user_id = any (members);
  insert into public.round_slots (round_id, start_at, end_at)
    select n.id, s.start_at, s.end_at from public.round_slots s where s.round_id = r.id;
  insert into public.round_availability (round_id, slot_id, user_id, status, source, updated_at)
    select n.id, ns.id, a.user_id, a.status, a.source, a.updated_at
    from public.round_availability a
    join public.round_slots os on os.id = a.slot_id
    join public.round_slots ns on ns.round_id = n.id and ns.start_at = os.start_at
    where a.round_id = r.id and a.user_id = any (members);
  insert into public.round_windows (round_id, start_at, end_at, created_by)
    values (n.id, r.selected_start_at, r.selected_end_at, uid) returning id into wid;
  insert into public.round_shortlist (round_id, experience_id, position, added_by)
    select n.id, s.experience_id, s.position, s.added_by
    from public.round_shortlist s join public.experiences e on e.id = s.experience_id
    where s.round_id = r.id and e.status = 'published';

  update public.planning_rounds p set selected_window_id = wid, selected_start_at = r.selected_start_at,
      selected_end_at = r.selected_end_at
    where p.id = n.id returning * into n;
  update public.planning_rounds p set replaced_by = n.id, version = p.version + 1 where p.id = r.id;
  return jsonb_build_object('round_id', n.id, 'stage', n.stage, 'version', n.version);
end $$;
revoke all on function public.restart_round(uuid, uuid) from public, anon;
grant execute on function public.restart_round(uuid, uuid) to authenticated;

-- Ends a round that has no plan. A voting round closes first (its vote has to finish); a confirmed one is cancelled
-- through its plan. Cancelling twice returns the same state.
create function public.cancel_round(round_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.planning_rounds;
begin
  perform public.require_profile();
  r := private.round_for_organizer(cancel_round.round_id);
  if r.stage = 'cancelled' then return jsonb_build_object('stage', r.stage, 'version', r.version); end if;
  if r.stage not in ('collecting', 'shortlisting', 'no_votes') then
    raise exception 'not_cancellable' using errcode = 'P0001';
  end if;
  if r.replaced_by is not null then raise exception 'already_restarted' using errcode = 'P0001', detail = r.replaced_by::text; end if;
  update public.planning_rounds p set stage = 'cancelled', cancelled_at = now(), version = p.version + 1
    where p.id = r.id returning * into r;
  return jsonb_build_object('stage', r.stage, 'version', r.version);
end $$;
revoke all on function public.cancel_round(uuid) from public, anon;
grant execute on function public.cancel_round(uuid) to authenticated;

-- remind_recipients is one shared RPC (TEC-173 added it for group invites). It now dispatches on kind. The group
-- invite path below is TEC-173's body unchanged apart from its name; the signature and its errors stay the same.
create function private.remind_group_invite(
  context_id uuid, kind text, recipient_ids uuid[], all_pending boolean, client_key uuid
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  everyone boolean := coalesce(remind_group_invite.all_pending, false);
  named uuid[];
  req jsonb;
  prior_req jsonb;
  prior jsonb;
  wanted uuid[];
  reminded uuid[];
  sent integer;
  total integer;
  result jsonb;
begin
  if remind_group_invite.client_key is null or remind_group_invite.context_id is null then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  if remind_group_invite.kind is distinct from 'group_invite' then raise exception 'unsupported_kind' using errcode = 'P0001'; end if;
  if (remind_group_invite.recipient_ids is null) <> everyone
     or (not everyone and cardinality(remind_group_invite.recipient_ids) not between 1 and 100) then
    raise exception 'invalid_recipients' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct x order by x), '{}') into named from unnest(remind_group_invite.recipient_ids) x where x is not null;
  if not everyone and cardinality(named) = 0 then raise exception 'invalid_recipients' using errcode = '22023'; end if;
  req := jsonb_build_object('kind', remind_group_invite.kind, 'context_id', remind_group_invite.context_id,
    'all_pending', everyone, 'recipient_ids', case when everyone then null else to_jsonb(named) end);

  perform 1 from public.groups g where g.id = remind_group_invite.context_id and g.archived_at is null;
  if not found or not private.is_group_member(remind_group_invite.context_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;

  -- A repeat of a call that reminded someone returns that answer (looked up again under the lock below).
  select r.request, r.result into prior_req, prior from private.remind_requests r
    where r.actor_id = uid and r.client_key = remind_group_invite.client_key and r.created_at > now() - interval '7 days';
  if found then
    if prior_req is distinct from req then raise exception 'client_key_reused' using errcode = 'P0001'; end if;
    return prior;
  end if;

  -- Pending invites in this group that this person manages, and that were asked for. Nothing to do: answer without
  -- locking or storing anything.
  if not exists (
    select 1 from public.group_invites i
      where i.group_id = remind_group_invite.context_id and i.status = 'pending'
        and (everyone or i.recipient_id = any (named))
        and (i.inviter_id = uid or exists (select 1 from public.groups g where g.id = i.group_id and g.owner_id = uid))) then
    return jsonb_build_object('sent_count', 0, 'skipped_count', case when everyone then 0 else cardinality(named) end);
  end if;

  -- Overlapping taps wait here, so the stored answer below is visible to the second one and each person is reminded once.
  perform 1 from public.groups g where g.id = remind_group_invite.context_id and g.archived_at is null for update;
  if not found or not private.is_group_member(remind_group_invite.context_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  delete from private.remind_requests r where (r.actor_id, r.client_key) in (
    select o.actor_id, o.client_key from private.remind_requests o where o.created_at <= now() - interval '7 days'
      order by o.created_at limit 200);
  select r.request, r.result into prior_req, prior from private.remind_requests r
    where r.actor_id = uid and r.client_key = remind_group_invite.client_key;
  if found then
    if prior_req is distinct from req then raise exception 'client_key_reused' using errcode = 'P0001'; end if;
    return prior;
  end if;

  select coalesce(array_agg(i.id order by i.id), '{}') into wanted
    from public.group_invites i
    where i.group_id = remind_group_invite.context_id and i.status = 'pending'
      and (everyone or i.recipient_id = any (named))
      and (i.inviter_id = uid or exists (select 1 from public.groups g where g.id = i.group_id and g.owner_id = uid));

  -- Locked in id order, rechecked under the lock, then stamped. Due means nobody reminded this person in this group
  -- in the last 24 hours, through this invite or any earlier one.
  with due as (
    select i.id from public.group_invites i
      where i.id = any (wanted) and i.status = 'pending'
        and not exists (select 1 from public.group_invites o
          where o.group_id = i.group_id and o.recipient_id = i.recipient_id and o.last_reminded_at > now() - interval '24 hours')
      order by i.id for update
  ), upd as (
    update public.group_invites i set last_reminded_at = now(), remind_count = i.remind_count + 1
      from due where i.id = due.id returning i.id
  )
  select coalesce(array_agg(u.id), '{}') into reminded from upd u;
  sent := cardinality(reminded);
  if sent > 0 then perform private.enqueue_group_invite_reminders(reminded, uid); end if;

  -- Everyone asked for who was not reminded is skipped, whatever the reason. "All pending" asks for the pending
  -- invites the caller manages, so the two numbers always add up to the people the tap was meant for.
  total := case when everyone then cardinality(wanted) else cardinality(named) end;
  result := jsonb_build_object('sent_count', sent, 'skipped_count', total - sent);
  if sent > 0 then
    insert into private.remind_requests (actor_id, client_key, context_id, request, result)
      values (uid, remind_group_invite.client_key, remind_group_invite.context_id, req, result)
      on conflict on constraint remind_requests_pkey do update
        set context_id = excluded.context_id, request = excluded.request, result = excluded.result, created_at = now();
  end if;
  return result;
end $$;
revoke all on function private.remind_group_invite(uuid, text, uuid[], boolean, uuid) from public, anon, authenticated;

create or replace function public.remind_recipients(
  context_id uuid, kind text, recipient_ids uuid[], all_pending boolean, client_key uuid
) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if remind_recipients.kind = 'round_vote' then
    return private.remind_round_vote(remind_recipients.context_id, remind_recipients.client_key,
      remind_recipients.recipient_ids, remind_recipients.all_pending);
  end if;
  return private.remind_group_invite(remind_recipients.context_id, remind_recipients.kind,
    remind_recipients.recipient_ids, remind_recipients.all_pending, remind_recipients.client_key);
end $$;

commit;
