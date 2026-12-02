# Figo Admin

Internal dashboard for managing Figo content and people: the listing catalog, seasonal collections, moderation queues, plus users, groups, plans, album media, notifications and demo data. Vite, React, TypeScript, Supabase, TanStack Query.

## Who can use it

Anyone who signs in with Google and is in `private.reviewers`. After sign-in the app calls `admin_whoami()`; everyone else sees a "You're not an admin" screen. The check is only a convenience: every RPC enforces it again on the server (error `42501`, `not_reviewer`). The app only ever holds the anon key. Never put a service-role key in `.env`, since Vite embeds `VITE_*` values in the bundle.

## Setup

1. `cd admin && npm install`
2. `cp .env.example .env` and fill in the dev project's URL and anon key.
3. In the Supabase dashboard (Authentication, URL Configuration), add `http://localhost:5173` to the redirect URLs and make sure the Google provider is on.
4. `npm run dev` and open http://localhost:5173.

Other scripts: `npm run typecheck`, `npm test`, `npm run build`.

## Layout

- `src/api.ts`: every RPC, typed against the backend contract. Start here if a field name or return shape differs from the SQL.
- `src/lib/`: pure helpers with tests (payload builder, error field map, needs-checking, collection season).
- `src/pages/`: one file per screen. People screens read jsonb through `lib/json.ts` and list unknown fields under "More fields", so small key mismatches show up as blanks rather than crashes.
