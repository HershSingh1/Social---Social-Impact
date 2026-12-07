-- Keep full-window availability and add aggregate counts for partial availability and reminder recipients.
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
    'pending_reminders', (select count(*) from unnest(elig) u(uid)
      where u.uid <> r.organizer_id and not exists (
        select 1 from public.round_ballots b where b.round_id = r.id and b.user_id = u.uid)),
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
        'free_count', f.full_count,
        'partial_free_count', (select count(distinct a.user_id) - f.full_count
          from public.round_slots sl join public.round_availability a on a.slot_id = sl.id
          where sl.round_id = r.id and sl.start_at >= c.start_at and sl.end_at <= c.end_at
            and a.user_id = any (elig) and a.status = 'free'),
        'sessions', (select coalesce(jsonb_agg(jsonb_build_object('experience_id', e.id) || f.fit order by e.id), '[]')
                     from public.round_time_pairs p
                     join public.experiences e on e.id = p.experience_id
                     cross join lateral (select private.round_fit(e, c.start_at, c.end_at, r.time_zone) as fit) f
                     where p.time_id = c.id and e.timing_kind = 'fixed' and f.fit is not null))
        order by c.ordinal), '[]') from public.round_time_candidates c
        cross join lateral (select private.round_window_free(r.id, elig, c.start_at, c.end_at) as full_count) f
        where c.round_id = r.id),
    'totals_version', r.totals_version, 'version', r.version, 'result', r.close_result,
    'replaced_by', r.replaced_by);
end $$;
