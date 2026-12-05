-- TEC-167 (PLAN-5/6 backend): private ballots, time proposals, the atomic close and Maybe replies.
-- Additive: no existing RPC signature changes. Contract: app/src/features/rounds/contract.ts.
--   * round_ballots + round_ballot_activities: one ballot per (round, voter), the approved activities and one time.
--     Owner-only reads; the group sees counts through get_round_vote.
--   * round_time_pairs: which shortlisted activity fits which time candidate, written when a candidate is added and
--     frozen from then on. A Friday-only show never gets a Saturday pair.
--   * close_round_vote: under the round row lock, ranks activities by approvals and takes the most-voted compatible
--     time, then creates the plan, revision 1 and RSVPs in the same transaction. The plan_sent outbox rows come from the
--     existing notify_plan_invitee trigger. The result is frozen on the round, so a repeat or a racing close returns it.
--   * Legacy guard: private.close_pick_now dispatches a round's linked pick to the round close (cron and close_pick
--     both go through it), and votes or new options on a linked pick are refused. Unlinked picks behave as before.
--   * respond_v2 adds Maybe for plans made by a round. A material change moves Maybe to needs_reconfirm.
begin;

create table public.round_time_pairs (
  round_id uuid not null,
  time_id uuid not null,
  experience_id uuid not null,
  primary key (round_id, time_id, experience_id),
  foreign key (round_id, time_id) references public.round_time_candidates(round_id, id) on delete cascade,
  foreign key (round_id, experience_id) references public.round_shortlist(round_id, experience_id) on delete cascade
);

create table public.round_ballots (
  round_id uuid not null,
  user_id uuid not null,
  time_id uuid not null,
  ballot_version integer not null default 1 check (ballot_version >= 1),
  last_mutation_id uuid not null,
  submitted_at timestamptz not null default now(),
  primary key (round_id, user_id),
  foreign key (round_id, user_id) references public.round_members(round_id, user_id) on delete cascade,
  foreign key (round_id, time_id) references public.round_time_candidates(round_id, id) on delete cascade
);
create index round_ballots_time on public.round_ballots(round_id, time_id);

create table public.round_ballot_activities (
  round_id uuid not null,
  user_id uuid not null,
  experience_id uuid not null,
  primary key (round_id, user_id, experience_id),
  foreign key (round_id, user_id) references public.round_ballots(round_id, user_id) on delete cascade,
  foreign key (round_id, experience_id) references public.round_shortlist(round_id, experience_id) on delete cascade
);
create index round_ballot_activities_experience on public.round_ballot_activities(round_id, experience_id);

alter table public.round_time_candidates add column client_key uuid,
  add constraint round_time_candidates_client_key unique (round_id, client_key);
alter table public.planning_rounds add column totals_version integer not null default 0 check (totals_version >= 0),
  add column closed_at timestamptz, add column close_result jsonb;

-- Maybe is a reply only respond_v2 writes, and only on a round's plan.
alter table public.rsvps drop constraint rsvps_status_check,
  add constraint rsvps_status_check check (status in ('going', 'maybe', 'cant_go', 'awaiting', 'needs_reconfirm'));

alter table public.round_time_pairs enable row level security;
alter table public.round_ballots enable row level security;
alter table public.round_ballot_activities enable row level security;
revoke all on table public.round_time_pairs, public.round_ballots, public.round_ballot_activities
  from public, anon, authenticated;
grant select on table public.round_time_pairs, public.round_ballots, public.round_ballot_activities to authenticated;
create policy round_member_time_pairs on public.round_time_pairs for select to authenticated
  using (private.is_round_member(round_id));
create policy own_round_ballot on public.round_ballots for select to authenticated
  using (user_id = (select auth.uid()) and private.is_round_member(round_id));
create policy own_round_ballot_activities on public.round_ballot_activities for select to authenticated
  using (user_id = (select auth.uid()) and private.is_round_member(round_id));

-- A new time candidate pairs with every shortlisted, published activity that fits it.
create function private.add_round_time_pairs() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.round_time_pairs (round_id, time_id, experience_id)
    select new.round_id, new.id, s.experience_id
    from public.round_shortlist s
    join public.experiences e on e.id = s.experience_id
    join public.planning_rounds r on r.id = s.round_id
    where s.round_id = new.round_id and e.status = 'published'
      and private.round_fit(e, new.start_at, new.end_at, r.time_zone) is not null
  on conflict do nothing;
  return new;
end $$;
revoke all on function private.add_round_time_pairs() from public, anon, authenticated;
create trigger add_round_time_pairs after insert on public.round_time_candidates
  for each row execute function private.add_round_time_pairs();

-- Candidates added by open_round_vote before this migration.
insert into public.round_time_pairs (round_id, time_id, experience_id)
  select c.round_id, c.id, s.experience_id
  from public.round_time_candidates c
  join public.planning_rounds r on r.id = c.round_id
  join public.round_shortlist s on s.round_id = c.round_id
  join public.experiences e on e.id = s.experience_id
  where e.status = 'published' and private.round_fit(e, c.start_at, c.end_at, r.time_zone) is not null
on conflict do nothing;

-- A pick linked to a round takes ballots only: cast_vote and add_option are refused on it.
create function private.refuse_round_pick_writes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  if tg_table_name = 'votes' then
    select o.pick_id into pid from public.pick_options o where o.id = new.option_id;
  else
    pid := new.pick_id;
  end if;
  if exists (select 1 from public.planning_rounds r where r.pick_id = pid) then
    raise exception 'round_ballot_required' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function private.refuse_round_pick_writes() from public, anon, authenticated;
create trigger refuse_round_pick_votes before insert or update on public.votes
  for each row execute function private.refuse_round_pick_writes();
create trigger refuse_round_pick_options before insert on public.pick_options
  for each row execute function private.refuse_round_pick_writes();

-- Close one round. Callers: close_round_vote, and close_pick_now for the linked pick (organizer close_pick and the
-- close_due_picks cron). Takes the round row lock that submit_round_ballot and propose_round_time take, so ballots
-- after this see the frozen result. Ranking: approvals of eligible voters, then the activity's resolved time start,
-- then shortlist position. Each activity's time is its most-voted compatible candidate (earliest start, then ordinal).
-- Compatible means a stored pair, the listing still published and fitting, and a start still ahead.
create function private.close_round_now(rid uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.planning_rounds; elig uuid[]; ballots integer; w record; rival record; ex public.experiences;
  t public.round_time_candidates; fit jsonb; pid uuid; tie text; result jsonb;
begin
  select * into r from public.planning_rounds p where p.id = rid for update;
  if not found then raise exception 'round_not_found' using errcode = 'P0001'; end if;
  if r.close_result is not null then return r.close_result; end if;
  if r.stage <> 'voting' then raise exception 'not_voting' using errcode = 'P0001'; end if;

  elig := private.round_eligible(r.id);
  select count(*) into ballots from public.round_ballots b where b.round_id = r.id and b.user_id = any (elig);

  create temp table if not exists round_close_rank (experience_id uuid, option_id uuid, position integer,
    approvals integer, time_id uuid, start_at timestamptz, votes integer, rn integer) on commit drop;
  delete from round_close_rank;
  insert into round_close_rank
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
  )
  select pair.experience_id, pair.option_id, pair.position, pair.approvals, pair.time_id, pair.start_at, pair.votes,
    row_number() over (order by pair.approvals desc, pair.start_at, pair.position)::integer
  from pair where pair.tr = 1 and pair.approvals > 0;

  select * into w from round_close_rank where rn = 1;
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

  select * into rival from round_close_rank where rn = 2;
  tie := case when rival.experience_id is null or rival.approvals < w.approvals then 'most_approvals'
              when rival.start_at > w.start_at then 'earliest_start' else 'insertion_order' end;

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
revoke all on function private.close_round_now(uuid) from public, anon, authenticated;

-- Legacy close keeps its body under a new name; close_pick_now now dispatches by rules version. A round close that
-- fails is logged and left open, so one bad round never stops the cron closing other picks.
alter function private.close_pick_now(uuid) rename to close_pick_legacy;
create function private.close_pick_now(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare rid uuid;
begin
  select r.id into rid from public.planning_rounds r where r.pick_id = target and r.vote_rules_version >= 2;
  if rid is null then
    perform private.close_pick_legacy(target);
    return;
  end if;
  begin
    perform private.close_round_now(rid);
  exception when others then
    raise warning 'close_round_now failed for round %: %', rid, sqlerrm;
  end;
end $$;
revoke all on function private.close_pick_now(uuid) from public, anon, authenticated;

create function private.round_ballot_result(b public.round_ballots, totals integer) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('ballot_version', b.ballot_version, 'submitted_at', private.round_instant(b.submitted_at),
    'totals_version', totals) $$;
revoke all on function private.round_ballot_result(public.round_ballots, integer) from public, anon, authenticated;

-- Replaces the caller's ballot: 1 to 5 shortlisted activities and one time candidate that fits at least one of them.
-- The same mutation_id returns the stored result, even after the cutoff. Sending the ballot already stored is a no-op
-- at any version; a change is compare-and-set on ballot_version (0 before the first submit), stale_ballot otherwise.
create function public.submit_round_ballot(round_id uuid, activity_ids uuid[], time_id uuid,
  expected_ballot_version integer, mutation_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  r public.planning_rounds; b public.round_ballots; had boolean; n integer; ids uuid[];
begin
  if submit_round_ballot.mutation_id is null then raise exception 'mutation_id_required' using errcode = 'P0001'; end if;
  select * into r from public.planning_rounds p where p.id = submit_round_ballot.round_id for update;
  if not found then raise exception 'round_not_found' using errcode = 'P0001'; end if;
  if not private.is_round_member(r.id) then raise exception 'not_a_member' using errcode = '42501'; end if;
  select * into b from public.round_ballots x where x.round_id = r.id and x.user_id = uid;
  had := found;
  if had and b.last_mutation_id = submit_round_ballot.mutation_id then
    return private.round_ballot_result(b, r.totals_version);
  end if;
  if r.stage <> 'voting' or r.vote_by <= now() then raise exception 'voting_closed' using errcode = 'P0001'; end if;

  n := coalesce(cardinality(activity_ids), 0);
  ids := array(select distinct x from unnest(activity_ids) x where x is not null order by x);
  if n = 0 or cardinality(ids) <> n then raise exception 'invalid_ballot' using errcode = 'P0001'; end if;
  if (select count(*) from public.round_shortlist s where s.round_id = r.id and s.experience_id = any (ids)) <> n then
    raise exception 'activity_not_in_vote' using errcode = 'P0001';
  end if;
  if submit_round_ballot.time_id is null or not exists (select 1 from public.round_time_candidates c
      where c.round_id = r.id and c.id = submit_round_ballot.time_id) then
    raise exception 'time_not_in_vote' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.round_time_pairs p
      where p.round_id = r.id and p.time_id = submit_round_ballot.time_id and p.experience_id = any (ids)) then
    raise exception 'incompatible_choice' using errcode = 'P0001';
  end if;

  if had and b.time_id = submit_round_ballot.time_id and ids = array(
      select x.experience_id from public.round_ballot_activities x
      where x.round_id = r.id and x.user_id = uid order by x.experience_id) then
    return private.round_ballot_result(b, r.totals_version);
  end if;
  if expected_ballot_version is distinct from (case when had then b.ballot_version else 0 end) then
    raise exception 'stale_ballot' using errcode = 'P0001',
      detail = (case when had then b.ballot_version else 0 end)::text;
  end if;

  insert into public.round_ballots (round_id, user_id, time_id, last_mutation_id)
    values (r.id, uid, submit_round_ballot.time_id, submit_round_ballot.mutation_id)
  on conflict on constraint round_ballots_pkey do update set time_id = excluded.time_id,
    ballot_version = public.round_ballots.ballot_version + 1, last_mutation_id = excluded.last_mutation_id,
    submitted_at = now()
  returning * into b;
  delete from public.round_ballot_activities x where x.round_id = r.id and x.user_id = uid and x.experience_id <> all (ids);
  insert into public.round_ballot_activities (round_id, user_id, experience_id)
    select r.id, uid, x from unnest(ids) x
  on conflict do nothing;
  update public.planning_rounds p set totals_version = p.totals_version + 1 where p.id = r.id
    returning p.totals_version into r.totals_version;
  -- A complete ballot drops the one-hour pick reminder (drop_answered_reminder).
  insert into public.pick_voter_status (pick_id, user_id, complete) values (r.pick_id, uid, true)
  on conflict (pick_id, user_id) do update set complete = true;
  return private.round_ballot_result(b, r.totals_version);
end $$;
revoke all on function public.submit_round_ballot(uuid, uuid[], uuid, integer, uuid) from public, anon;
grant execute on function public.submit_round_ballot(uuid, uuid[], uuid, integer, uuid) to authenticated;

-- Any active voter suggests another time while the vote is open. It must be duration_min long, made of the round's own
-- cells, still ahead, and fit at least one shortlisted activity. An interval already offered returns its id. The same
-- client_key returns the same candidate; reusing it for another interval is refused. At most 10 candidates.
create function public.propose_round_time(round_id uuid, start_at timestamptz, end_at timestamptz, client_key uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  r public.planning_rounds; c public.round_time_candidates;
  w_start timestamptz := propose_round_time.start_at;
  w_end timestamptz := propose_round_time.end_at;
begin
  if propose_round_time.client_key is null then raise exception 'client_key_required' using errcode = 'P0001'; end if;
  select * into r from public.planning_rounds p where p.id = propose_round_time.round_id for update;
  if not found then raise exception 'round_not_found' using errcode = 'P0001'; end if;
  if not private.is_round_member(r.id) then raise exception 'not_a_member' using errcode = '42501'; end if;
  select * into c from public.round_time_candidates x where x.round_id = r.id and x.client_key = propose_round_time.client_key;
  if found then
    if c.start_at is distinct from w_start or c.end_at is distinct from w_end then
      raise exception 'client_key_reused' using errcode = 'P0001';
    end if;
    return jsonb_build_object('time_id', c.id, 'ordinal', c.ordinal, 'version', r.version);
  end if;
  if r.stage <> 'voting' or r.vote_by <= now() then raise exception 'voting_closed' using errcode = 'P0001'; end if;

  if w_start is null or w_end is null or w_end - w_start <> make_interval(mins => r.duration_min) or w_start <= now()
     or private.round_window_free(r.id, private.round_eligible(r.id), w_start, w_end) is null then
    raise exception 'invalid_window' using errcode = 'P0001';
  end if;
  select * into c from public.round_time_candidates x where x.round_id = r.id and x.start_at = w_start and x.end_at = w_end;
  if found then return jsonb_build_object('time_id', c.id, 'ordinal', c.ordinal, 'version', r.version); end if;
  if (select count(*) from public.round_time_candidates x where x.round_id = r.id) >= 10 then
    raise exception 'too_many_times' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.round_shortlist s join public.experiences e on e.id = s.experience_id
      where s.round_id = r.id and e.status = 'published' and private.round_fit(e, w_start, w_end, r.time_zone) is not null) then
    raise exception 'not_compatible' using errcode = 'P0001';
  end if;

  insert into public.round_time_candidates (round_id, start_at, end_at, ordinal, created_by, client_key)
    select r.id, w_start, w_end, coalesce(max(x.ordinal), 0) + 1, uid, propose_round_time.client_key
    from public.round_time_candidates x where x.round_id = r.id
    returning * into c;
  update public.planning_rounds p set version = p.version + 1, totals_version = p.totals_version + 1 where p.id = r.id
    returning p.version into r.version;
  return jsonb_build_object('time_id', c.id, 'ordinal', c.ordinal, 'version', r.version);
end $$;
revoke all on function public.propose_round_time(uuid, timestamptz, timestamptz, uuid) from public, anon;
grant execute on function public.propose_round_time(uuid, timestamptz, timestamptz, uuid) to authenticated;

-- Counts only: approvals per activity, ballots per time and who has voted in total. Never whose choice is whose.
create function public.get_round_vote(round_id uuid) returns jsonb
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
        'approvals', (select count(*) from public.round_ballot_activities x
                      where x.round_id = r.id and x.experience_id = s.experience_id and x.user_id = any (elig)))
        order by s.position), '[]') from public.round_shortlist s where s.round_id = r.id),
    'times', (select coalesce(jsonb_agg(jsonb_build_object('time_id', c.id, 'start_at', private.round_instant(c.start_at),
        'end_at', private.round_instant(c.end_at), 'ordinal', c.ordinal,
        'experience_ids', (select coalesce(jsonb_agg(p.experience_id order by p.experience_id), '[]')
                           from public.round_time_pairs p where p.time_id = c.id),
        'votes', (select count(*) from public.round_ballots b
                  where b.round_id = r.id and b.time_id = c.id and b.user_id = any (elig)))
        order by c.ordinal), '[]') from public.round_time_candidates c where c.round_id = r.id),
    'totals_version', r.totals_version, 'version', r.version, 'result', r.close_result);
end $$;
revoke all on function public.get_round_vote(uuid) from public, anon;
grant execute on function public.get_round_vote(uuid) to authenticated;

-- Closes the vote. The organizer can close any time while voting; after vote_by any active member can, so a late cron
-- is never a blocker. Once closed, any active member gets the frozen result back.
create function public.close_round_vote(round_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_profile(); r public.planning_rounds;
begin
  select * into r from public.planning_rounds p where p.id = close_round_vote.round_id;
  if not found then raise exception 'round_not_found' using errcode = 'P0001'; end if;
  if not private.is_round_member(r.id) then raise exception 'not_a_member' using errcode = '42501'; end if;
  if r.close_result is null and r.stage <> 'voting' then raise exception 'not_voting' using errcode = 'P0001'; end if;
  if r.close_result is null and r.organizer_id <> uid and r.vote_by > now() then
    raise exception 'not_organizer' using errcode = '42501';
  end if;
  return private.close_round_now(r.id);
end $$;
revoke all on function public.close_round_vote(uuid) from public, anon;
grant execute on function public.close_round_vote(uuid) to authenticated;

create function private.rsvp_counts_v2(target uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'going', count(*) filter (where status = 'going'), 'maybe', count(*) filter (where status = 'maybe'),
    'cant_go', count(*) filter (where status = 'cant_go'), 'awaiting', count(*) filter (where status = 'awaiting'),
    'needs_reconfirm', count(*) filter (where status = 'needs_reconfirm'))
  from public.rsvps where plan_id = target and removed_at is null $$;
revoke all on function private.rsvp_counts_v2(uuid) from public, anon, authenticated;

-- respond with Maybe and five counts. Same refusals as respond, in the same order. Maybe is only for a plan a round
-- created (maybe_not_supported), so a legacy client never meets a fifth bucket. The organizer stays Going.
create function public.respond_v2(plan_id uuid, revision integer, status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.require_profile(); p public.plans; rev public.plan_revisions;
begin
  if respond_v2.status is null or respond_v2.status not in ('going', 'maybe', 'cant_go') then
    raise exception 'invalid_status' using errcode = 'P0001';
  end if;
  select * into p from public.plans pl where pl.id = respond_v2.plan_id for update;
  if not found or p.state = 'draft' or not exists (
    select 1 from public.rsvps r where r.plan_id = p.id and r.user_id = uid and r.removed_at is null) then
    raise exception 'not_invited' using errcode = '42501';
  end if;
  if p.state = 'cancelled' then raise exception 'plan_cancelled' using errcode = 'P0001'; end if;
  select * into rev from public.plan_revisions v where v.plan_id = p.id and v.revision = p.current_revision;
  if rev.start_at <= now() then raise exception 'answers_locked' using errcode = 'P0001'; end if;
  if respond_v2.revision is distinct from p.current_revision then
    raise exception 'stale_revision' using errcode = 'P0001', detail = p.current_revision::text;
  end if;
  if p.organizer_id = uid and respond_v2.status <> 'going' then
    raise exception 'organizer_cannot_decline' using errcode = 'P0001';
  end if;
  if respond_v2.status = 'maybe' and not exists (select 1 from public.planning_rounds r where r.plan_id = p.id) then
    raise exception 'maybe_not_supported' using errcode = 'P0001';
  end if;
  update public.rsvps r set status = respond_v2.status, revision = p.current_revision
    where r.plan_id = p.id and r.user_id = uid;
  return jsonb_build_object('revision', p.current_revision, 'counts', private.rsvp_counts_v2(p.id));
end $$;
revoke all on function public.respond_v2(uuid, integer, text) from public, anon;
grant execute on function public.respond_v2(uuid, integer, text) to authenticated;

-- A new revision (edit_plan or the listing-change job) moves Maybe to needs_reconfirm and tells those people, with the
-- same per-revision event key notify_material_change uses for Going.
create function private.reconfirm_maybe() returns trigger
language plpgsql security definer set search_path = '' as $$
declare who uuid[];
begin
  if new.current_revision > old.current_revision and new.state = 'sent' then
    with f as (
      update public.rsvps r set status = 'needs_reconfirm'
        where r.plan_id = new.id and r.removed_at is null and r.status = 'maybe' and r.user_id <> new.organizer_id
        returning r.user_id)
    select array_agg(f.user_id) into who from f;
    if who is not null then
      perform private.write_notifications('material_change:' || new.id || ':' || new.current_revision,
        'material_change', who, new.id, null);
    end if;
  end if;
  return new;
end $$;
revoke all on function private.reconfirm_maybe() from public, anon, authenticated;
create trigger reconfirm_maybe after update of current_revision on public.plans
  for each row execute function private.reconfirm_maybe();

commit;
