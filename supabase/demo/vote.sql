-- Off camera: Jordan and Sam vote on Maya's open pick. Mount Bonnell gets 4 points from them, every other option
-- at most 1, so it wins however Maya votes (her Yes on another option makes it 3 at most).
do $$
declare
  pk public.picks := pg_temp.demo_pick();
  who record;
  opt record;
begin
  if pk.id is null or pk.state <> 'open' then
    raise exception 'No open pick in a group with Jordan and Sam. Run the join beat, then tap Open voting.';
  end if;
  if not exists (select 1 from public.pick_options o join public.experiences e on e.id = o.experience_id
                 where o.pick_id = pk.id and e.name = 'Mount Bonnell') then
    raise exception 'Mount Bonnell is not an option in the open pick.';
  end if;
  for who in select * from pg_temp.acting() loop
    perform pg_temp.act_as(who.id);
    for opt in select o.id, e.name from public.pick_options o join public.experiences e on e.id = o.experience_id
               where o.pick_id = pk.id loop
      perform public.cast_vote(opt.id, case
        when opt.name = 'Mount Bonnell' then 'yes'
        when who.name = 'Jordan' and opt.name = 'Barton Springs swim' then 'maybe'
        when who.name = 'Sam' and opt.name = 'Hill of Life picnic' then 'maybe'
        else 'no' end);
    end loop;
  end loop;
end $$;

select e.name as option, t.yes, t.maybe, t.no, t.yes * 2 + t.maybe as points
from public.pick_options o
join public.experiences e on e.id = o.experience_id
left join public.option_tallies t on t.option_id = o.id
where o.pick_id = (pg_temp.demo_pick()).id
order by o.position;
