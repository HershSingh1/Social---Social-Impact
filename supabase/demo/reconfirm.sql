-- Off camera: after Maya moves the time, Jordan confirms Going on the new time.
do $$
declare
  pk public.picks := pg_temp.demo_pick();
  pl public.plans;
begin
  select * into pl from public.plans p where p.pick_id = pk.id and p.state = 'sent';
  if pl.id is null then raise exception 'No sent plan from the pick yet.'; end if;
  if not exists (select 1 from public.rsvps r where r.plan_id = pl.id and r.user_id = pg_temp.person('jordan')
                 and r.status = 'needs_reconfirm') then
    raise exception 'Jordan has nothing to reconfirm. Run the rsvp beat, then Maya moves the time.';
  end if;
  perform pg_temp.act_as(pg_temp.person('jordan'));
  perform public.respond(pl.id, pl.current_revision, 'going');
end $$;

select c.* from public.plans p, private.rsvp_counts(p.id) c
where p.pick_id = (pg_temp.demo_pick()).id and p.state = 'sent';
