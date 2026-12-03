-- Off camera: Jordan taps Going and Sam taps Can't go on the plan Maya sent from the pick.
do $$
declare
  pk public.picks := pg_temp.demo_pick();
  pl public.plans;
  who record;
begin
  select * into pl from public.plans p where p.pick_id = pk.id and p.state = 'sent';
  if pl.id is null then raise exception 'No sent plan from the pick yet. Maya taps Plan this, then Send.'; end if;
  for who in select * from pg_temp.acting() loop
    perform pg_temp.act_as(who.id);
    perform public.respond(pl.id, pl.current_revision, case who.name when 'Jordan' then 'going' else 'cant_go' end);
  end loop;
end $$;

select c.* from public.plans p, private.rsvp_counts(p.id) c
where p.pick_id = (pg_temp.demo_pick()).id and p.state = 'sent';
