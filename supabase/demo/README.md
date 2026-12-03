# Demo run sheet

Maya is a real Google account on the phone being filmed. Jordan and Sam are two demo accounts that act off camera:
`beat.sh` signs a SQL session in as each of them and calls the same functions their phones would, so the server
applies its usual rules and Maya's phone updates through Realtime (and its 5-second refresh) the way it would for
real friends. Nobody can sign in to the app as Jordan or Sam.

Run every command from the repository root. Add `--remote` to act on the linked Supabase project (the one the
demo phones use); without it the commands run against a local `supabase start`.

## Once per database

```bash
supabase/demo/beat.sh catalog --remote
```

```bash
supabase/demo/beat.sh people --remote
```

`catalog` adds Hill of Life picnic and corrects Mount Bonnell, Barton Springs swim and Barton Creek Greenbelt.
A fresh database already has them from `supabase/seed.sql`. `people` creates Jordan and Sam. Both are safe to
run again.

## Before each run-through

```bash
supabase/demo/beat.sh reset --remote
```

Jordan and Sam leave every group, so the next steps find only the group Maya is about to create. Maya's groups
from earlier run-throughs stay in her list; archive them in Figo Admin if they get in the way.

## During the demo

| On camera (Maya) | Off camera |
| --- | --- |
| Creates **Friends**; the code appears. | `beat.sh join <code> --remote` with the code on her screen. Jordan and Sam appear in the member list. |
| Opens the map, sets Outdoors and Under $25, scrolls pins and list, adds Mount Bonnell, Barton Springs swim and Hill of Life picnic to the pick, taps **Open voting**. | |
| Watches the tallies. | `beat.sh vote jordan --remote`, then `beat.sh vote sam --remote`. Running them apart lets the tallies move twice. |
| Taps **Close voting now**. | Result: "Mount Bonnell wins with the most points (4)." It still wins if Maya votes Yes on the other two. |
| Taps **Plan this**, picks Friday evening, sends. The plan reads 1 Going, 2 Awaiting reply. | |
| Watches the plan. | `beat.sh rsvp --remote`: Jordan Going, Sam Can't go. The plan reads 2 Going, 1 Can't go. |
| Moves the time 1 hour later. Jordan shows Needs reconfirmation. | `beat.sh reconfirm --remote`: Jordan is Going again. |

Each beat prints what the phones should now show. If a beat runs too early it stops and says which step comes first
(for example, voting before Maya taps Open voting).

## Things to know on the day

- The Hill of Life trailhead is about 2 km west of where the map opens. Open it from the list, or pinch out once
  to show its pin.
- Pick a Friday that is still ahead: answers lock once the plan starts.
- Mount Bonnell's address fills in the meeting point, and its 60-minute visit sets the end time.

## Rehearse without a phone

```bash
cd supabase/tests && npm ci && npm run demo
```

This loads every migration and `supabase/seed.sql` into an in-memory database and runs the whole flow above, with
Maya's steps called the way her phone calls them. Each step prints `ok` or what differed.
