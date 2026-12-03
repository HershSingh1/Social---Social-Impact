-- Jordan and Sam, the two friends who act off camera. Safe to run again.
-- They have no password or Google identity, so nobody can sign in as them; beat.sh acts for them.
-- The profile row comes from the on_auth_user_created trigger; the name goes through set_profile as each person.
insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
values
  ('00000000-0000-0000-0000-000000000000', pg_temp.person('jordan'), 'authenticated', 'authenticated',
   'jordan@demo.sidequest.invalid', '{"provider": "demo", "providers": ["demo"]}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', pg_temp.person('sam'), 'authenticated', 'authenticated',
   'sam@demo.sidequest.invalid', '{"provider": "demo", "providers": ["demo"]}', '{}', now(), now(), '', '', '', '')
on conflict (id) do nothing;

do $$
declare who record;
begin
  for who in select * from pg_temp.acting() loop
    perform pg_temp.act_as(who.id);
    perform public.set_profile(display_name => who.name);
  end loop;
end $$;

select p.display_name from public.profiles p
where p.id in (pg_temp.person('jordan'), pg_temp.person('sam')) order by 1;
