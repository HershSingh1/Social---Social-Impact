-- The demo's Outdoors rows, for a database that already holds the catalog (the hosted dev project).
-- Same values as the rows in `supabase/seed.sql`; keep the two in step. Safe to run again: it updates rows that
-- exist by name and inserts the ones that are missing. Sources keep their PLACEHOLDER: prefix (AGENTS.md rule 9).
-- The photos are public domain on Wikimedia Commons; seed.sql lists their pages.
begin;

with demo (name, category, description, lat, lng, area, address, provider_name, price_kind, price_min, price_max,
           timing_kind, hours_text, duration_min, booking_required, booking_url, source, image_url) as (values
('Barton Springs swim', 'Outdoors',
 'Spring-fed pool in Zilker Park. The City of Austin page says entry is free until fees resume on March 13, 2027 (then $5 for Austin adults, $9 for visitors). On Thursdays the pool closes from 9 a.m. to 7 p.m. for cleaning.',
 30.2640, -97.7713, 'Zilker', '2201 William Barton Dr', 'City of Austin Parks and Recreation',
 'free', 0, 0, 'flexible', '5 a.m. to 10 p.m. daily; Thursdays closed 9 a.m. to 7 p.m.', 120,
 false, null, 'PLACEHOLDER: City of Austin Barton Springs page, checked by web search Dec 2 (https://www.austintexas.gov/bartonsprings)',
 'https://upload.wikimedia.org/wikipedia/commons/thumb/c/cf/360_Barton_Springs_5July08_%289%29.JPG/960px-360_Barton_Springs_5July08_%289%29.JPG'),
('Mount Bonnell', 'Outdoors',
 'Hilltop viewpoint over Lake Austin in Covert Park, about 781 feet up. Free to visit, with parking at the base of the stairs. Sunset is popular; the park closes at 10 p.m.',
 30.3211, -97.7735, 'West Austin', '3800 Mount Bonnell Rd', 'City of Austin Parks and Recreation',
 'free', 0, 0, 'flexible', '5 a.m. to 10 p.m. daily', 60,
 false, null, 'PLACEHOLDER: City of Austin historic parks page, checked by web search Dec 2 (https://www.austintexas.gov/parks/programs/historic-austin-parks)',
 'https://upload.wikimedia.org/wikipedia/commons/thumb/6/68/Mount_Bonnell_2008.jpg/960px-Mount_Bonnell_2008.jpg'),
('Hill of Life picnic', 'Outdoors',
 'Pack a picnic and take the Hill of Life trail down into the Barton Creek Greenbelt. The first half mile is a steep, rocky descent to the creek, so wear proper shoes and bring water. Free; street parking by the trailhead is paid from 8 a.m. to 8 p.m.',
 30.2751, -97.8252, 'West Lake Hills', '1712 Camp Craft Rd', 'City of Austin Parks and Recreation',
 'free', 0, 0, 'flexible', null, 120,
 false, null, 'PLACEHOLDER: City of Austin Barton Creek Greenbelt page, checked by web search Dec 2 (https://www.austintexas.gov/parks/locations/barton-creek-greenbelt)',
 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/0a/BartonCreekGreenbelt.jpg/960px-BartonCreekGreenbelt.jpg'),
('Barton Creek Greenbelt', 'Outdoors',
 'Free hiking, mountain biking and climbing trails with several trailheads. The pin is the Spyglass trailhead; others include Gus Fruh, Loop 360 and Hill of Life.',
 30.2578, -97.7876, 'Barton Hills', '1601 Spyglass Dr', 'City of Austin Parks and Recreation',
 'free', 0, 0, 'flexible', null, null,
 false, null, 'PLACEHOLDER: City of Austin Barton Creek Greenbelt page, found by web search (https://www.austintexas.gov/parks/locations/barton-creek-greenbelt)', null)
), updated as (
  update public.experiences e set
    category = d.category, description = d.description, lat = d.lat, lng = d.lng, area = d.area,
    address = d.address, provider_name = d.provider_name, price_kind = d.price_kind,
    price_min = d.price_min, price_max = d.price_max, timing_kind = d.timing_kind, hours_text = d.hours_text,
    duration_min = d.duration_min, booking_required = d.booking_required, booking_url = d.booking_url,
    source = d.source, image_url = d.image_url, version = e.version + 1
  from demo d
  where e.name = d.name and e.origin = 'catalog'
    and (e.description, e.lat, e.lng, e.area, e.address, e.hours_text, e.duration_min, e.source, e.image_url)
      is distinct from (d.description, d.lat, d.lng, d.area, d.address, d.hours_text, d.duration_min, d.source, d.image_url)
  returning e.name
)
insert into public.experiences
  (name, category, description, lat, lng, area, address, provider_name, price_kind, price_min, price_max,
   timing_kind, hours_text, duration_min, booking_required, booking_url, source, image_url)
select d.name, d.category, d.description, d.lat, d.lng, d.area, d.address, d.provider_name, d.price_kind,
  d.price_min, d.price_max, d.timing_kind, d.hours_text, d.duration_min, d.booking_required, d.booking_url, d.source,
  d.image_url
from demo d
where not exists (select 1 from public.experiences e where e.name = d.name and e.origin = 'catalog');

commit;

select name, area, price_kind, lat is not null and lng is not null as on_map, image_url is not null as photo, status
from public.experiences
where name in ('Mount Bonnell', 'Barton Springs swim', 'Hill of Life picnic', 'Barton Creek Greenbelt')
order by name;
