# Sidequest

Mobile app for a group of friends in Austin to pick something to do and turn it into a plan with RSVPs.

These are the working rules for every AI coding agent on this repo (Codex, Claude Code, or anything else) and for the people reviewing their work. `CLAUDE.md` imports this file, so there is one copy of the rules. Change them here.

## What to build

Use the live [Sidequest P0–P2 project](https://linear.app/social-impact-finance/project/sidequest-p0-p2-0942a624f45e) for the engineering queue. Read the Tech issue, comments, relations and acceptance criteria. The Figo issues name their handoff section (such as A4 or PLAN-6), frame IDs and relevant code. For a fresh checkout, use the issue and its linked frames. When the local handoff is available at `docs/runs/Figo-engineering-handoff.md`, consult the matching section and screen register for detail.

For Figo issues, follow the current approved product decisions and the issue's acceptance criteria. All users authenticate with Google. Joining a group is optional, and every signed-in user can access Community. Revenue, organization posting, open event groups and demo planning remain outside this release. Preserve legacy data and callers when changing a shared contract. Consult `docs/spec-decisions.md` before changing the data model. Record a new product decision there once the team agrees.

Use the frame IDs in the issue on [Drafts · Claude](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4169-2). Match layout, copy, states and controls using tokens in `app/src/ui/theme.ts`. Cite the node ID in the screen file and PR. If the Figma connection is unavailable, open the frame by its node URL. If a required frame is missing, identify it on the issue and continue independent work.

For earlier P0–P2 issues, use `docs/spec-decisions.md`, then `docs/spec.md`, then the design indexed in `docs/figma-frames.md`. The wireframe supplies flow and copy. `docs/linear.md` and `docs/completion-plan.md` describe that earlier backlog. Use Linear for current status, dependencies and ownership.

## Stack and layout

- `app/`: Expo (React Native) + TypeScript + Expo Router. Routes in `app/src/app` are thin re-exports of screens in `app/src/features/<feature>/`. Shared code: `app/src/ui` (theme, components), `app/src/lib` (supabase client, time, errors). `app/AGENTS.md` has Expo-specific notes.
- `supabase/`: `migrations/`, `tests/` (pgTAP), `seed.sql`.
- Data: react-query for reads (`supabase.from().select()`, RLS decides), `supabase.rpc()` for every write, Realtime only to invalidate queries.

## Rules

1. Clients never write tables. Every write is an RPC; RLS on every table; permissions are checked on the server, and hiding a button is never the only protection.
2. Tables and function signatures in the spec are a team contract. Changing one needs a `spec-decision` issue first.
3. Every create-type write carries a client-generated `client_key`; retries never duplicate.
4. Store the UTC instant and outing time zone. Figo screens display the viewer’s local time and identify the scheduling city in the picker. Reject nonexistent local times at daylight-saving transitions.
5. Every data screen has Loading, Empty, Error (Try again keeps what was on screen) and Ready. Form errors go under the field and never clear input. Slow buttons show progress and can't be double-tapped.
6. Device permissions are asked at the moment of use; every flow works when denied.
7. Accessibility: 44×44 pt targets, works at 200% text, labels on every control, status in words, never color alone.
8. Never log notes, contacts, calendar contents, budgets, photos or raw invite codes.
9. Placeholder catalog rows have `source` starting with `PLACEHOLDER:`.

## Working a Linear issue

1. **Select work.** For an individual assignment, start with the `agent-ready` issue the lead moved to In Progress. When a person hands over the queue (D15), the coordinator may label eligible work `agent-ready`, move it to In Progress and dispatch one agent per issue. Check both Linear’s **Blocked by** relations and dependencies named in the description. Verify prerequisite code has landed in `origin/v2-figma`. Use a build default explicitly recorded on the issue and flag the remaining owner decision in the PR. If a prerequisite or decision prevents implementation, record it and select another eligible issue.
2. **Claim it.** Read the current comments and check open PRs, branches and other In Progress work for overlapping files or contracts. Resume your own active claim or work explicitly handed off by its owner. Skip issues in review and issues claimed by another agent. Leave the Linear assignee as set by the team. Post `Claimed by <agent> for <person>` with the branch and date, then reread the comments. The oldest unreleased claim wins. If another agent has it, post a release for your own claim and move on.
3. **Implement and verify.** Fetch `origin/v2-figma`. Use the issue’s Linear branch and a separate worktree. If prior work exists, inspect its branch and PR before continuing. Check each acceptance criterion against the implementation, run the relevant checks below, and exercise changed screens in the iOS simulator. Keep PRs scoped to one issue and aim for about 400 lines of non-generated code per review.
4. **Hand off for review.** Target `v2-figma`. Include the issue ID, acceptance results and any checks still needing a person. Use `Fixes TEC-NN` on the PR that completes the issue. For a partial delivery or outstanding device evidence, use `Refs TEC-NN` and list what remains. Link the PR and verification results on the issue, update its **In plain words** summary if the scope changed, and move it to In Review. If you stop earlier, release your claim with the branch, what is verified and the next action so the coordinator or lead can return it to Backlog.
5. **Finish the queue.** Developers review and merge under D15. Confirm the full change landed and all acceptance criteria have evidence before marking an issue Done. A person supplies real-device evidence for `needs-device` issues. TEC-172 tracks release verification and TEC-175 covers provider and device work. Keep independent code issues moving while those checks are pending. After each merge or release of a claim, refresh Linear and open PRs before selecting more work.

A dated run specification applies only when the user explicitly activates it for the current run. Follow its scope and cutoff, including any temporary merge or deployment authority. Historical ledgers are handoff notes. Recheck their claims, PRs and integration commit against Linear and GitHub when resuming.

## Setup and verification

- From `app/`, run `npm ci`, then `npm run typecheck`, `npm run lint` and `npm test` for app changes. For Expo APIs and native packages, follow `app/AGENTS.md`.
- For migrations, RPCs or RLS, run `npm ci` and `npm test` in `supabase/tests/`. For Edge Functions, run those commands in `supabase/functions/`. These are the checks in `.github/workflows/ci.yml` and run without hosted credentials.
- To run the app against the dev project, copy `app/.env.example` to the ignored `app/.env`, supply the dev Supabase URL and publishable or anon key, then run `npm run check:env` and `npm run start:dev` from `app/` with an iOS development build. Keep privileged keys in the server environment. Expo embeds `EXPO_PUBLIC_*` values in the app.
