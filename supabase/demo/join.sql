-- Off camera: Jordan and Sam type Maya's group code on their phones. beat.sh sets demo.code.
do $$
declare
  code text := upper(btrim(coalesce(current_setting('demo.code', true), '')));
  who record;
  result jsonb;
begin
  if code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'Give the 6-character code on Maya''s screen: beat.sh join ABC234';
  end if;
  for who in select * from pg_temp.acting() loop
    perform pg_temp.act_as(who.id);
    result := public.join_group(code);
    if not coalesce((result ->> 'ok')::boolean, false) then
      raise exception '% could not join: %', who.name, result ->> 'error';
    end if;
    perform set_config('demo.group', result ->> 'group_id', false);
  end loop;
end $$;

select g.name as "group", p.display_name as member, m.role
from public.group_members m
join public.groups g on g.id = m.group_id
join public.profiles p on p.id = m.user_id
where m.group_id = current_setting('demo.group')::uuid and m.removed_at is null
order by m.role desc, p.display_name;
