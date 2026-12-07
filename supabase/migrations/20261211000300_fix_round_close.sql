-- Rank in a query so manual and scheduled closes share the same atomic result without
-- deleting all rows from a temporary table, which safeupdate rejects in API sessions.
create or replace function private.close_round_now(rid uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.planning_rounds; elig uuid[]; ballots integer; w record; ex public.experiences;
  t public.round_time_candidates; fit jsonb; pid uuid; tie text; result jsonb;
begin
  select * into r from public.planning_rounds p where p.id = rid for update;
  if not found then raise exception 'round_not_found' using errcode = 'P0001'; end if;
  if r.close_result is not null then return r.close_result; end if;
  if r.stage <> 'voting' then raise exception 'not_voting' using errcode = 'P0001'; end if;

  elig := private.round_eligible(r.id);
  select count(*) into ballots from public.round_ballots b where b.round_id = r.id and b.user_id = any (elig);

  with a as (
    select s.experience_id, s.option_id, s.position,
      (select count(*) from public.round_ballot_activities x
       where x.round_id = r.id and x.experience_id = s.experience_id and x.user_id = any (elig))::integer as approvals
    from public.round_shortlist s where s.round_id = r.id
  ), tv as (
    select c.id, c.start_at, c.end_at, c.ordinal,
      (select count(*) from public.round_ballots b
       where b.round_id = r.id and b.time_id = c.id and b.user_id = any (elig))::integer as votes
    from public.round_time_candidates c where c.round_id = r.id and c.start_at > now()
  ), pair as (
    select a.*, tv.id as time_id, tv.start_at, tv.votes,
      row_number() over (partition by a.experience_id order by tv.votes desc, tv.start_at, tv.ordinal) as tr
    from a
    join public.round_time_pairs p on p.round_id = r.id and p.experience_id = a.experience_id
    join tv on tv.id = p.time_id
    join public.experiences e on e.id = a.experience_id
    where e.status = 'published' and private.round_fit(e, tv.start_at, tv.end_at, r.time_zone) is not null
  ), ranked as (
    select pair.*, lead(pair.approvals) over ranking as rival_approvals,
      lead(pair.start_at) over ranking as rival_start_at,
      row_number() over ranking as position_in_vote
    from pair where pair.tr = 1 and pair.approvals > 0
    window ranking as (order by pair.approvals desc, pair.start_at, pair.position)
  )
  select * into w from ranked where position_in_vote = 1;
  if ballots = 0 or w.experience_id is null then
    result := jsonb_build_object('outcome', 'no_votes', 'plan_id', null, 'winner', null, 'tie_reason', null,
      'counts', jsonb_build_object('ballots', ballots, 'eligible', cardinality(elig)), 'rules_version', 2);
    update public.picks pk set state = 'closed', closed_at = now(), winner_option_id = null, tie_rule = 'no_votes'
      where pk.id = r.pick_id and pk.state = 'open';
    update public.planning_rounds p set stage = 'no_votes', closed_at = now(), close_result = result,
        version = p.version + 1
      where p.id = r.id;
    return result;
  end if;

  tie := case when w.rival_approvals is null or w.rival_approvals < w.approvals then 'most_approvals'
              when w.rival_start_at > w.start_at then 'earliest_start' else 'insertion_order' end;

  select * into ex from public.experiences x where x.id = w.experience_id;
  select * into t from public.round_time_candidates c where c.id = w.time_id;
  -- A fixed listing's plan uses its session inside the window; a flexible one uses the window.
  fit := private.round_fit(ex, t.start_at, t.end_at, r.time_zone);

  update public.picks pk set state = 'planned', closed_at = now(), winner_option_id = w.option_id, tie_rule = tie
    where pk.id = r.pick_id and pk.state = 'open';
  insert into public.plans (group_id, organizer_id, experience_id, experience_name, experience_category, pick_id, state,
                            current_revision, client_key)
    values (r.group_id, r.organizer_id, ex.id, ex.name, ex.category, r.pick_id, 'sent', 1, gen_random_uuid())
    returning id into pid;
  insert into public.plan_revisions (plan_id, revision, start_at, end_at, time_zone, meeting_point, note,
                                     price_snapshot, booking_required)
    values (pid, 1, coalesce((fit ->> 'start_at')::timestamptz, t.start_at),
            coalesce((fit ->> 'end_at')::timestamptz, t.end_at), 'America/Chicago',
            left(coalesce(nullif(btrim(ex.meeting_point), ''), nullif(btrim(ex.address), ''), nullif(btrim(ex.area), ''),
                          ex.name), 200),
            null, jsonb_build_object('kind', ex.price_kind, 'min', ex.price_min, 'max', ex.price_max), ex.booking_required);
  insert into public.rsvps (plan_id, user_id, status, revision) values (pid, r.organizer_id, 'going', 1);
  insert into public.rsvps (plan_id, user_id, status, revision)
    select pid, u, 'awaiting', 1 from unnest(elig) u where u <> r.organizer_id;

  result := jsonb_build_object('outcome', 'confirmed', 'plan_id', pid,
    'winner', jsonb_build_object('experience_id', w.experience_id, 'time_id', w.time_id), 'tie_reason', tie,
    'counts', jsonb_build_object('ballots', ballots, 'eligible', cardinality(elig), 'approvals', w.approvals,
                                 'time_votes', w.votes),
    'rules_version', 2);
  update public.planning_rounds p set stage = 'confirmed', plan_id = pid, closed_at = now(), close_result = result,
      version = p.version + 1
    where p.id = r.id;
  return result;
end $$;
