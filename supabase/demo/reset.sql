-- Before a rehearsal: Jordan and Sam leave every group, so the next beats find only Maya's new group.
-- Their accounts stay. Maya's old groups stay too; archive them in Figo Admin if they clutter her list.
do $$
declare
  who record;
  g uuid;
begin
  for who in select * from pg_temp.acting() loop
    perform pg_temp.act_as(who.id);
    for g in select m.group_id from public.group_members m
             where m.user_id = who.id and m.removed_at is null and not m.blocked loop
      perform public.leave_group(g);
    end loop;
  end loop;
end $$;

select count(*) as still_in_groups from public.group_members m
where m.user_id in (pg_temp.person('jordan'), pg_temp.person('sam')) and m.removed_at is null;
