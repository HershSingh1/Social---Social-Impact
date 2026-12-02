# Figo Admin

Figo Admin manages the catalog, collections, moderation, users, groups, plans, albums, notifications and demo data. Google sign-in requires a Figo account listed in `private.reviewers`. Supabase checks that permission on each admin RPC.

## Build and run

From the repository root, use Node.js 26 and run:

```sh
cd admin
npm ci
cp .env.example .env
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the intended Supabase project’s URL and publishable or anon key. Vite embeds these settings in the browser bundle. Keep privileged keys on the server. Enable the Google provider in that project and allow the exact dashboard origin in Authentication → URL Configuration. For local development the origin is `http://localhost:5173`.

```sh
npm run dev
```

Open [Figo Admin locally](http://localhost:5173). Sign in, open **Screens**, and choose **View as** for member-specific previews. Discover uses a selected published listing.

```sh
npm run typecheck
npm test
npm run build
```

The build is in `admin/dist`. If hosting it, serve `index.html` for dashboard routes and register the deployed origin as an Auth redirect.

## Screens data and placeholders

Reference page [Drafts · Claude](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4169-2). The phone is a preview. The adjacent dashboard controls perform the edits.

| Screen | Data, states, and limits |
| --- | --- |
| Discover | Published catalog rows and the listing image or category fallback. Missing date, price, description, and location use the mobile listing copy. The loading skeleton follows Figma 4175:1254. The mockup’s search hint is “Events, places, interests”. The current mobile map search uses “Name, area or activity”. The preview shows one selected listing with distance from central Austin. |
| Plan detail | The plan revision, listing, and active invitees. RSVP edits use the same revision, start-time, organizer, and invitee rules as the app. Maybe is available on plans made by a group vote. The round-plan preview uses the mobile “No reviews yet.” state until that mobile route reads reviews. |
| Group hub | Upcoming plans visible to the selected member. The initial plan error follows Figma 4175:2022. Active rounds, repeating plans, Ideas and Memories are outside the current studio preview. |
| Home | Upcoming plans, outstanding votes and replies, and active groups. Empty cards use mobile copy. A failed refresh keeps content, as in Figma 4175:1742. |
| Activity | Feed and unread state from the database. All, Invites and Reminders use the mobile empty copy. “No activity yet” also matches Figma 4175:1518. The current mobile feed does not offer Figma’s Join action on a group invitation. |
| Profile | The app’s attendance totals, level thresholds, progress and selected interests. The current mobile Profile does not render the bucket card shown in Figma. Bucket List is available as its own preview. |
| Bucket List | Mine and group ideas, including completed ideas and optional cost, count or end date. “Kayak Lady Bird Lake” matches Figma 4199:4471 and the mobile input. The mobile empty copy is used when the selected list is empty. Figma’s example ideas and ratings are illustrative. |
| Album | The selected invitee’s eligible album, after a sent outing ends. The upload affordance requires confirmed attendance and an active RSVP. Reported-by-viewer items are filtered. Photo files and note bodies stay private. The admin preview uses photo metadata and the moderation panel can remove items. |

## Database rollout

Run the database suite from `supabase/tests` with `npm ci` and `npm test`. It exercises a disposable local database with no hosted credentials.

The dashboard uses `20261210000100_admin_content.sql`, `20261210000200_admin_people.sql`, and `20261210000300_admin_screens.sql`, along with the earlier project migrations. Before changing a shared project, verify the target and run `supabase db push --linked --dry-run --include-all`. Review the full list before approving rollout. The Screens migration needs the upstream bucket ideas, profile summary, and planning support. A database with earlier gaps may need those migrations before Screens can start.
