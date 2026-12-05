-- TEC-162 (PLAN-3b backend): the organizer commits the round's time window. Additive; get_round_overlap is unchanged.
--   * round_windows: every window ever committed for a round, one row per distinct interval, so a window_id stays the
--     same when the organizer commits the same interval again. PLAN-4 suggestions key on it.
--   * planning_rounds.selected_window_id points at the committed row. select_round_window also writes
--     selected_start_at/selected_end_at, which get_round_overlap already reads as the committed selection when no
--     preview is passed, counted with the current answers. Best stays derived, so later answer or membership changes can
--     move best but never the selection.
--   * Committing advances collecting to shortlisting. A re-commit is allowed while shortlisting, before the vote opens.
begin;

create table public.round_windows (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.planning_rounds(id) on delete cascade,
  start_at timestamptz not null,
  end_at timestamptz not null,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (end_at > start_at),
  constraint round_windows_interval unique (round_id, start_at, end_at),
  unique (round_id, id)
);

-- The composite key pins the committed window to the same round.
alter table public.planning_rounds add column selected_window_id uuid,
  add constraint planning_rounds_selected_window foreign key (id, selected_window_id)
    references public.round_windows(round_id, id);

alter table public.round_windows enable row level security;
revoke all on table public.round_windows from public, anon, authenticated;
grant select on table public.round_windows to authenticated;
create policy round_member_windows on public.round_windows for select to authenticated
  using (private.is_round_member(round_id));

-- Commits [start_at, end_at) as the round's selection. Organizer only, and the organizer must still be an active member.
-- The window must be exactly duration_min long and tiled by this round's own cells. expected_version is compare-and-set
-- on planning_rounds.version: a mismatch raises stale_round with the current version in detail and writes nothing.
-- Committing the window that is already committed returns it unchanged at any version, so a lost reply can be retried.
create function public.select_round_window(round_id uuid, start_at timestamptz, end_at timestamptz, expected_version integer)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  r public.planning_rounds; elig uuid[]; f integer; wid uuid;
  w_start timestamptz := select_round_window.start_at;
  w_end timestamptz := select_round_window.end_at;
begin
  -- The same row lock put_round_availability takes, so the count returned matches the answers at commit time.
  select * into r from public.planning_rounds p where p.id = select_round_window.round_id for update;
  if not found then raise exception 'round_not_found' using errcode = 'P0001'; end if;
  if not private.is_round_member(r.id) then raise exception 'not_a_member' using errcode = '42501'; end if;
  if r.organizer_id <> uid then raise exception 'not_organizer' using errcode = '42501'; end if;
  if r.stage not in ('collecting', 'shortlisting') then raise exception 'selection_closed' using errcode = 'P0001'; end if;

  if w_start is null or w_end is null or w_end - w_start <> make_interval(mins => r.duration_min) then
    raise exception 'invalid_window' using errcode = 'P0001';
  end if;
  elig := private.round_eligible(r.id);
  -- Null unless the round's own hourly cells tile the range: off-grid, a gap, or another round's cells all fail.
  f := private.round_window_free(r.id, elig, w_start, w_end);
  if f is null then raise exception 'invalid_window' using errcode = 'P0001'; end if;

  if r.selected_window_id is not null and r.selected_start_at = w_start and r.selected_end_at = w_end then
    wid := r.selected_window_id;
  else
    if expected_version is distinct from r.version then
      raise exception 'stale_round' using errcode = 'P0001', detail = r.version::text;
    end if;
    insert into public.round_windows (round_id, start_at, end_at, created_by) values (r.id, w_start, w_end, uid)
      on conflict on constraint round_windows_interval do nothing
      returning id into wid;
    if wid is null then
      select w.id into wid from public.round_windows w
        where w.round_id = r.id and w.start_at = w_start and w.end_at = w_end;
    end if;
    update public.planning_rounds p set selected_window_id = wid, selected_start_at = w_start, selected_end_at = w_end,
        version = p.version + 1, stage = 'shortlisting'
      where p.id = r.id
      returning * into r;
  end if;

  return jsonb_build_object('window_id', wid, 'round_version', r.version,
    'selected', jsonb_build_object('start_at', private.round_instant(w_start), 'end_at', private.round_instant(w_end),
      'free', f, 'eligible', cardinality(elig)));
end $$;
revoke all on function public.select_round_window(uuid, timestamptz, timestamptz, integer) from public, anon;
grant execute on function public.select_round_window(uuid, timestamptz, timestamptz, integer) to authenticated;

commit;
