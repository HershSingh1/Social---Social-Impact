-- beat.sh loads this before every beat. Session-only helpers in pg_temp: nothing here is stored in the database.
-- Jordan and Sam act through the same RPCs a phone calls, as themselves, so every server rule still applies.

create or replace function pg_temp.person(name text) returns uuid language sql immutable as $$
  select case lower(name)
    when 'jordan' then 'de300000-0000-4000-8000-000000000001'::uuid
    when 'sam' then 'de300000-0000-4000-8000-000000000002'::uuid
  end
$$;

-- auth.uid() reads either setting, depending on the Supabase version.
create or replace function pg_temp.act_as(person uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', person::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', person, 'role', 'authenticated')::text, true);
end $$;

-- Who a beat acts for: demo.who is 'jordan', 'sam' or unset for both.
create or replace function pg_temp.acting() returns table (name text, id uuid) language sql stable as $$
  select n, pg_temp.person(n) from unnest(array['Jordan', 'Sam']) n
  where coalesce(nullif(current_setting('demo.who', true), ''), 'both') in ('both', lower(n))
$$;

-- The newest pick in a group that both Jordan and Sam are active members of.
create or replace function pg_temp.demo_pick() returns public.picks language sql stable as $$
  select p.* from public.picks p
  where (select count(*) from public.group_members m
         where m.group_id = p.group_id and m.removed_at is null and not m.blocked
           and m.user_id in (pg_temp.person('jordan'), pg_temp.person('sam'))) = 2
  order by p.created_at desc limit 1
$$;
