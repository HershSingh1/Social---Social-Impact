// Rehearses the demo without Docker: migrations, seed.sql, then every step of supabase/demo/README.md.
// Maya's steps call the same RPCs her phone does; Jordan's and Sam's run the beat scripts. Stops at the first
// step whose result differs from what the phones should show.
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const demo = new URL('../demo/', import.meta.url);
const sql = async name => readFile(new URL(name, demo), 'utf8');
const db = new PGlite();
const MAYA = 'de300000-0000-4000-8000-0000000000aa';

// Same shape as Supabase where the scripts touch it: auth.users columns people.sql writes, and an auth.uid()
// that reads either claim setting.
await db.exec(`
  create role anon; create role authenticated;
  create schema auth; create schema extensions; create schema storage;
  create table auth.users (
    id uuid primary key, instance_id uuid, aud text, role text, email text, raw_app_meta_data jsonb,
    raw_user_meta_data jsonb, created_at timestamptz, updated_at timestamptz, confirmation_token text,
    recovery_token text, email_change_token_new text, email_change text);
  create table storage.buckets (id text primary key, name text not null, public boolean not null default false,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key, bucket_id text not null references storage.buckets(id),
    name text not null, metadata jsonb, unique (bucket_id, name));
  alter table storage.objects enable row level security;
  create function auth.uid() returns uuid language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as
    $$select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb$$;
  grant usage on schema public, auth, extensions, storage to anon, authenticated;
  create publication supabase_realtime;
  alter default privileges in schema public grant all on tables to anon, authenticated;
`);
const migrations = new URL('../migrations/', import.meta.url);
for (const f of (await readdir(migrations)).filter(f => f.endsWith('.sql')).sort())
  await db.exec(await readFile(new URL(f, migrations), 'utf8'));
await db.exec(await readFile(new URL('../seed.sql', import.meta.url), 'utf8'));

const rows = async (text, params) => (await db.query(text, params)).rows;
const one = async (text, params) => (await rows(text, params))[0];
let failed = false;
const check = (label, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed = true;
  console.log(`${ok ? 'ok' : 'not ok'} - ${label}${ok ? '' : `\n  expected ${JSON.stringify(expected)}\n  got      ${JSON.stringify(actual)}`}`);
  if (!ok) throw new Error(label);
};
const fails = async (label, run, message) => {
  try { await run(); check(label, 'no error', message); }
  catch (error) { check(label, String(error.message).includes(message), true); }
};

// The beat as beat.sh sends it: prelude, both settings, the step.
const beat = async (step, { code = '', who = '' } = {}) => (await db.exec(`${await sql('prelude.sql')}
  select set_config('demo.code', '${code}', false), set_config('demo.who', '${who}', false);
  ${await sql(`${step}.sql`)}`)).at(-1).rows;
const asMaya = text => db.transaction(async tx => {
  await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [MAYA]);
  return (await tx.query(text)).rows;
});

try {
  // Catalog: the demo rows exist, can be found under Outdoors + Under $25, and have a pin.
  const total = Number((await one('select count(*) from public.experiences')).count);
  check('seed loads 101 experiences', total, 101);
  const before = await rows('select md5(e::text) h from public.experiences e order by id');
  await db.exec(await sql('catalog.sql'));
  check('catalog.sql changes nothing on a seeded database',
    await rows('select md5(e::text) h from public.experiences e order by id'), before);
  const outdoorsUnder25 = (await rows(`select name, lat is not null and lng is not null as pin, address is not null as meet,
    image_url is not null as photo
    from public.experiences where status = 'published' and category = 'Outdoors'
      and (price_kind = 'free' or (price_kind in ('exact', 'estimated') and coalesce(price_max, price_min) <= 25))
    order by name`));
  for (const name of ['Barton Springs swim', 'Hill of Life picnic', 'Mount Bonnell'])
    check(`${name} shows under Outdoors + Under $25 with a pin, a meeting point and a photo`,
      outdoorsUnder25.find(row => row.name === name), { name, pin: true, meet: true, photo: true });
  check('every Outdoors + Under $25 row has a pin', outdoorsUnder25.filter(row => !row.pin).map(row => row.name), []);

  // People.
  await db.exec(`insert into auth.users (id) values ('${MAYA}')`);
  await asMaya(`select public.set_profile(display_name => 'Maya')`);
  check('people beat names Jordan and Sam', (await beat('people')).map(row => row.display_name), ['Jordan', 'Sam']);
  await beat('people');
  check('people beat runs twice', Number((await one(`select count(*) from public.profiles`)).count), 3);

  // 1. Maya creates Friends; Jordan and Sam join with the code.
  const group = (await asMaya(`select public.create_group(gen_random_uuid(), 'Friends') g`))[0].g;
  await fails('join beat refuses a wrong code', () => beat('join', { code: 'ZZZZZZ' }), 'could not join: wrong_code');
  const members = await beat('join', { code: group.code });
  check('Friends lists Maya, Jordan and Sam', members.map(row => `${row.member} ${row.role}`), ['Maya owner', 'Jordan member', 'Sam member']);

  // 2. Maya adds the three to a pick and opens voting.
  await fails('vote beat before Open voting says what to do', () => beat('vote'), 'Run the join beat, then tap Open voting');
  const ids = Object.fromEntries((await rows(`select name, id from public.experiences
    where name in ('Mount Bonnell', 'Barton Springs swim', 'Hill of Life picnic')`)).map(row => [row.name, row.id]));
  const options = JSON.stringify(['Mount Bonnell', 'Barton Springs swim', 'Hill of Life picnic']
    .map(name => ({ experience_id: ids[name], proposed_start: null })));
  const pickId = (await asMaya(`select public.create_pick('${group.group_id}', '${options}'::jsonb,
    now() + interval '24 hours', null, gen_random_uuid()) id`))[0].id;

  // 3. Jordan, then Sam, vote. Maya also votes against Mount Bonnell, the worst case for the script.
  check('tallies after Jordan', (await beat('vote', { who: 'jordan' })).map(row => row.points), [2, 1, 0]);
  check('tallies after Sam', (await beat('vote', { who: 'sam' })).map(row => row.points), [4, 1, 1]);
  await asMaya(`select public.cast_vote(o.id, case e.name when 'Mount Bonnell' then 'no' else 'yes' end)
    from public.pick_options o join public.experiences e on e.id = o.experience_id where o.pick_id = '${pickId}'`);

  // 4. Close voting now.
  await asMaya(`select public.close_pick('${pickId}')`);
  const closed = await one(`select e.name, p.tie_rule from public.picks p join public.pick_options o on o.id = p.winner_option_id
    join public.experiences e on e.id = o.experience_id where p.id = $1`, [pickId]);
  check('Mount Bonnell wins with the rule sentence', closed, { name: 'Mount Bonnell', tie_rule: 'Mount Bonnell wins with the most points (4).' });

  // 5. Plan this: next Friday at 6 PM Austin time, for the experience's 60 minutes, to everyone in the group.
  await fails('rsvp beat before Send says what to do', () => beat('rsvp'), 'Maya taps Plan this, then Send');
  const friday = (await one(`select (d + ((5 - extract(isodow from d)::int + 7) % 7 + 7) * interval '1 day')::date::text f
    from (select (now() at time zone 'America/Chicago')::date d) x`)).f;
  const planId = (await asMaya(`select public.send_plan(gen_random_uuid(), '${group.group_id}', '${ids['Mount Bonnell']}',
    '${friday}T18:00', '${friday}T19:00', '3800 Mount Bonnell Rd', null,
    array['de300000-0000-4000-8000-000000000001', 'de300000-0000-4000-8000-000000000002']::uuid[], '${pickId}') id`))[0].id;
  const counts = async () => { const c = await one('select * from private.rsvp_counts($1)', [planId]);
    return { going: c.going, awaiting: c.awaiting, cant_go: c.cant_go, needs_reconfirm: c.needs_reconfirm }; };
  check('plan reads 1 Going, 2 Awaiting', await counts(), { going: 1, awaiting: 2, cant_go: 0, needs_reconfirm: 0 });

  // 6. Jordan Going, Sam Can't go.
  await fails('reconfirm beat before the time moves says what to do', () => beat('reconfirm'), 'Jordan has nothing to reconfirm');
  check('rsvp beat: 2 Going, 1 Can’t go', (await beat('rsvp')).map(c => [c.going, c.awaiting, c.cant_go]), [[2, 0, 1]]);

  // 7. Maya moves the time an hour later; Jordan reconfirms.
  await asMaya(`select public.edit_plan('${planId}', '{"start_local": "${friday}T19:00", "end_local": "${friday}T20:00"}')`);
  check('the move asks Jordan to reconfirm', await counts(), { going: 1, awaiting: 0, cant_go: 1, needs_reconfirm: 1 });
  check('reconfirm beat: 2 Going, 1 Can’t go again', (await beat('reconfirm')).map(c => [c.going, c.cant_go, c.needs_reconfirm]), [[2, 1, 0]]);

  // Rehearse again.
  check('reset beat takes Jordan and Sam out of Friends', Number((await beat('reset'))[0].still_in_groups), 0);
} catch (error) {
  if (!failed) { console.log(`not ok - ${error.message}`); failed = true; }
} finally {
  await db.close();
}
if (failed) process.exitCode = 1;
