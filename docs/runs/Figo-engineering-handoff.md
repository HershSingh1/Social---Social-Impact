# Figo engineering handoff

**2 December 2026 · Sidequest iOS · v2-figma · d71fbb7**

**Release scope.** Ship the frontend on Drafts · Claude, including Google-only sign-in, Google Calendar sync and Premium Community. Organization posting and open event groups are the two explicit exceptions. The group-planning loop is the first integration milestone. The release gate covers the entire applicable screen register, including secondary actions, permissions, empty states and Community access for all signed-in users.

The connected Sidequest project contains multiple checkouts. Its README identifies the origin as **HershSingh1/Social---Social-Impact** and the working branch as **v2-figma**. The GitHub branch head and the local Git object both resolved to `d71fbb72024768794a3ed6a196a14a2dbe1596ed`. The app identifies itself as Sidequest and the finalized welcome screen reads FIGO. Keep package IDs, deep links and storage keys stable pending a separate brand decision. [Branch snapshot](https://github.com/HershSingh1/Social---Social-Impact/commit/d71fbb72024768794a3ed6a196a14a2dbe1596ed) [README.md](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/README.md) [Drafts · Claude · 4169:2](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4169-2)

**Audit basis.** This is a static source-to-design comparison of that commit. The screen register covers all 121 phone frames on Drafts · Claude, including tap states and both Welcome frames. The text guide and component board are additional references. The published app, live Supabase project, provider credentials, production content and device behavior are unverified. Examples in Figma and this handoff are fixtures. Production listings, prices, photos, names and reviews require their own sources and permission to display them. [Text formats & spacing · 4212:5070](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4212-5070) [Overlays & components · 4186:1542](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4186-1542) [supabase/seed.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/seed.sql)

**Contents**

[Decisions approved for the shipped build](#decisions-approved-for-the-shipped-build) · [Prioritized engineering backlog](#prioritized-engineering-backlog) · [Server architecture and authorization](#server-architecture-and-authorization) · [API contracts and shared types](#api-contracts-and-shared-types) · [Frontend navigation and design system](#frontend-navigation-and-design-system) · [Overnight engineering queue](#overnight-engineering-queue) · [Delivery roadmap and release gates](#delivery-roadmap-and-release-gates) · [Screen register and API mapping](#screen-register-and-api-mapping)

## Decisions approved for the shipped build

These product decisions supersede conflicting defaults in the audited branch. Carry them into the repository decision register and frame map when implementation begins. The schema and RPC names later in this handoff remain engineering proposals. [docs/spec-decisions.md](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/docs/spec-decisions.md) [docs/figma-frames.md](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/docs/figma-frames.md)

| Decision | What the user experiences | Engineering acceptance |
|---|---|---|
| Design and access | Drafts · Claude governs new work. Google is the sole sign-in path. Joining a group remains optional at the end of onboarding. | Remove email-code entry and guard retired auth routes. Verify new and returning Google accounts, cancellation, retry, and pending invite links. Inventory legacy email-only accounts before changing production auth settings and provide a verified transition that preserves membership and history. Apple Calendar remains a device integration. [1.2 Join with Code · 4223:5169](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5169) |
| Quiz and availability | Each outing has its own quiz. A person counts as free only when free for the whole window. Below the grid, Best stays first and the current selection stays second, even when identical. | Changing the selected window changes suggestions. Changing a round answer preserves personal interests. Unanswered slots stay unknown. [Best times → best time selected · 4228:6695](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4228-6695) [Best times → alternate time selected · 4228:6862](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4228-6862) |
| Voting | Choose multiple activities and one time. Activity approvals decide the winning activity. Choose its most-voted compatible time. Break ties by earliest compatible start, then order added. | A Friday-only show can never win a Saturday slot. Show aggregate totals and who submitted while keeping individual choices private. [3.6 Vote · revised · 4207:4571](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4207-4571) |
| Confirmation and RSVP | A valid winning pair creates one plan automatically. Zero ballots creates none. Yes, Maybe, No and No reply are distinct. | A material change to time or meeting point asks Yes and Maybe respondents to reconfirm. Concurrent closes create one plan. [Vote closed · Confirmed · 4171:1489](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4171-1489) [3.7 Plan Details & RSVP · 4223:5688](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5688) |
| Time zones | Everyone sees the same outing in their own local time. The picker makes the scheduling city clear. | Preserve the instant and outing zone. A 6 PM Austin outing in December appears at 7 PM in New York. Test travel and daylight-saving boundaries. [Text formats & spacing · 4212:5070](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4212-5070) |
| Content and privacy | Ship personal event publishing, public organizer information, explicitly published four-week reviews and opt-in group location. Organization posting and open event groups are future work. | Omit the organization posting selector, dependent verification flow and open-event-group switch. Keep preview, moderation, the personal publish action and the public organizer page functional. [4.6 Post an Event · 4223:6111](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-6111) [Organizer page · 4197:3750](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4197-3750) |
| Calendar and Premium | Ship Google Calendar syncing. Premium is visual branding. Every signed-in user can browse the Community list/map, open details, plan with their group and share experiences. | Verify the Premium badges and equal access with two ordinary accounts, including direct links. Frame 4174:1761 may be used as dismissible informational content. Entering Community goes straight to the feature. The build has no purchase, subscription, entitlement, pricing or restore flow. [6.5 Calendar & notifications · 4169:491](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4169-491) [Discover · Community · 4174:1178](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4174-1178) [Upgrade to Premium · 4174:1761](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4174-1761) |

**Remaining release inputs.** Configure production Google OAuth for release. For public iOS App Store distribution, Apple guideline 4.8 generally requires an equivalent login option for apps using Google for their primary account unless an exception applies. Confirm Figo’s eligibility or bring the distribution decision back to the owner before submission. [Apple App Review Guidelines §4.8](https://developer.apple.com/app-store/review/guidelines/#login-services)

## Prioritized engineering backlog

P0, P1 and P2 describe build order. Every in-scope feature across the three priorities is required for the shipped build. The 121-frame register includes one future-only verification frame for traceability and marks the two excluded controls on the mixed-purpose publishing screen. Seasonal surfaces already drawn are included. The previously deferred welcome animation and additional seasonal concepts remain future work beyond the finalized designs.

**Implemented** means the stated subfeature has a branch implementation. **Partial** means reusable code exists and a named gap remains. **Missing** means no matching end-to-end implementation was found in the reviewed routes, features and schema. **Unverified** means the answer depends on a running environment or external service. A source audit establishes neither deployment nor test passage.

### A1 · Sign in and finish onboarding

**P0 · Partial.** Dependencies: None.

Google/email auth, profile, private interests/spend and a standalone join exist. Step 3 currently finishes setup.

**Acceptance.** From fresh install: Google only → profile → interests or Skip → calendar or Continue → optional six-character code. Skip opens Home with zero memberships. Join previews then opens that lobby. Invalid code and username preserve input. Resume a pending group/plan link once after auth, ahead of the quiz offer. Existing accounts bypass the new prompt. Verify Google is the only user-accessible sign-in method, including through direct navigation.

[1.1 Welcome · 4223:5138](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5138) · [app/src/features/auth/ProfileSetupScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/auth/ProfileSetupScreen.tsx) · [app/src/features/auth/AuthGate.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/auth/AuthGate.tsx) · [app/src/features/groups/JoinScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/groups/JoinScreen.tsx)

### A2 · Group roles and invite codes

**P0 · Implemented.** Dependencies: A1.

Owner transfer, removal, revocation, regeneration and leave are wired through authenticated RPCs.

**Acceptance.** Only the owner sees management actions. A member can leave. Transfer succeeds atomically to an active member, retaining the former owner as a member. Owner must transfer before leaving other members. Revoked codes fail and current members keep access.

[Group menu · owner · 4170:352](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4170-352) · [app/src/features/groups/GroupManage.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/groups/GroupManage.tsx) · [app/src/features/groups/manage.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/groups/manage.ts) · [supabase/migrations/20261112000100_group_management.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261112000100_group_management.sql)

### A3 · Home, lobby and group navigation

**P0 · Partial.** Dependencies: A1 A2.

Home, create, roster, code sharing, saved ideas and past outings exist. The current three-tab shell and combined group view differ.

**Acceptance.** Both plus buttons open New group/New plan. From a tab ask for a group, from a group use it. Name required, code generated on create. Lobby shows copy/share and real invitation statuses. Hub routes to the active plan step, ideas and memories. Activity bell opens the feed.

[2.1 Home · revised · 4208:4869](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4208-4869) · [app/src/features/home/HomeScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/home/HomeScreen.tsx) · [app/src/features/groups/GroupDetailScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/groups/GroupDetailScreen.tsx) · [app/src/features/groups/CreateGroupSheet.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/groups/CreateGroupSheet.tsx)

### PLAN-1 · Start a planning round

**P0 · Partial.** Dependencies: A2 D1.

Existing pick builder requires catalog options. Local direct plan and saved ideas supply useful inputs. No common pre-vote round.

**Acceptance.** Help us decide sends a quiz. Own idea accepts title, optional description and fixed or find-a-time mode. One saved idea can be proposed, several go to selection. Persist range, group, deadline and repeat intent. Retry returns one round.

[3.1 New Plan · 4223:5388](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5388) · [app/src/features/picks/PickBuilderScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/picks/PickBuilderScreen.tsx) · [app/src/features/plans/PlanDraftScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/plans/PlanDraftScreen.tsx) · [app/src/features/plans/draft.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/plans/draft.ts)

### PLAN-2 · Plan-specific quiz

**P0 · Partial.** Dependencies: PLAN-1.

Current ten category cards update private global interests. Group progress and round-specific activity answers are missing.

**Acceptance.** Yes/Maybe/No on an activity affects this round alone. Resume at the next unanswered card. Show aggregate completion. All finished or collection deadline unlocks suggestions even with nonresponders.

[3.2 Activity Quiz · 4223:5462](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5462) · [app/src/features/quiz/QuizScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/quiz/QuizScreen.tsx) · [app/src/features/quiz/quiz.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/quiz/quiz.ts) · [supabase/migrations/20261117011500_interests.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261117011500_interests.sql)

### PLAN-3 · Mark and rank hourly availability

**P0 · Partial.** Dependencies: PLAN-1.

Manual/calendar free-busy and private per-option tallies exist. Hour grid, candidate windows and intersection ranking are missing.

**Acceptance.** Tap or accessible button edits a cell; drag edits several. Save atomically. 3.4 scrolls from 10 AM through 10 PM to Top overlapping times. Best stays first; selected stays second, even when identical. Initially show No time selected. Tapping best or a grid range enables Use selected time.

[3.3 Mark Availability · 4223:5512](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5512) · [app/src/features/availability/api.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/availability/api.ts) · [app/src/features/calendar/overlap.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/calendar/overlap.ts) · [supabase/migrations/20261119010100_set_availability_source.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261119010100_set_availability_source.sql)

### PLAN-4 · Suggestions and experience detail

**P0 · Partial.** Dependencies: PLAN-2 PLAN-3 D1.

Catalog detail, personal affinity and adding pick options exist. No group/time suggestion query or revised selection screen.

**Acceptance.** Use selected time filters results. Incompatible fixed sessions are excluded. Compact 28 pt Add to vote/Added to vote control gets a separate 44 pt target. Card opens experience with About and the review region. Omit card notes and Details links. Back preserves choices. Empty offers time/filter change. Start vote disabled at one choice, enabled with two.

[3.5 Group Suggestions · 4223:5632](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5632) · [app/src/features/discovery/ExperienceDetailScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/discovery/ExperienceDetailScreen.tsx) · [app/src/features/quiz/quiz.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/quiz/quiz.ts) · [app/src/features/picks/api.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/picks/api.ts)

### PLAN-5 · Activity and time ballot

**P0 · Partial.** Dependencies: PLAN-4.

Legacy per-option Yes/Maybe/No, private votes, aggregate progress, close job and scoring exist. Separate time ballot, submit/change and revised ranking are new.

**Acceptance.** Select multiple activities and a time, suggest a valid alternative, submit and change before close. Confirmation toast only on commit. Deadline or close freezes totals. Open and closed reuse cards, Details and aggregate bars. Zero ballots offers restart or cancel.

[3.6 Vote · revised · 4207:4571](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4207-4571) · [app/src/features/picks/PickVotingScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/picks/PickVotingScreen.tsx) · [app/src/features/picks/api.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/picks/api.ts) · [supabase/migrations/20261110000900_close_pick.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261110000900_close_pick.sql)

### PLAN-6 · Automatic confirmation and RSVP

**P0 · Partial.** Dependencies: PLAN-5.

Plan revision, send, Going/Can't go, roster, reconfirm and link flows exist. Current winner needs organizer action. Maybe is absent.

**Acceptance.** Successful close creates exactly one plan and opens it without draft/send. 3.7 shows image, venue, directions, tickets, full About, review region, Yes/Maybe/No and counts. No reply stays distinct from Maybe. Two devices converge on the same revision. Stale response refetches.

[3.7 Plan Details & RSVP · 4223:5688](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5688) · [app/src/features/plans/PlanScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/plans/PlanScreen.tsx) · [app/src/features/plans/plan.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/plans/plan.ts) · [app/src/features/plans/draft.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/plans/draft.ts) · [supabase/migrations/20261110001000_respond.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261110001000_respond.sql)

### D1 · Discover catalog, filters and map

**P0 · Partial.** Dependencies: A1.

Map/list, local search, date/price/category filtering and published catalog reads exist. Event/place taxonomy, revised price/distance filters and feed ranking need alignment.

**Acceptance.** List and map agree for a given city/query/filter. A pin previews the same item as its card. Clear filters recovers empty search. Permission denial allows a city choice. Cards use event/place meta order and mark unknown values explicitly.

[4.1 Discover · revised · 4208:5127](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4208-5127) · [app/src/features/discovery/MapListScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/discovery/MapListScreen.tsx) · [app/src/features/discovery/filters.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/discovery/filters.ts) · [app/src/features/discovery/useExperiences.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/discovery/useExperiences.ts)

### D2 · Event detail and send to group

**P0 · Partial.** Dependencies: D1 A2 PLAN-1.

Save, booking and routes to draft/pick exist. Final group selector and send-as action need integration.

**Acceptance.** Detail has About, location, price, availability of tickets, save and Plan this. Group picker supports new group, proposed plan or vote option. Sending twice creates one item. Back restores catalog context. Hide or explain unavailable actions.

[4.4 Event detail · 4169:333](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4169-333) · [app/src/features/discovery/ExperienceDetailScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/discovery/ExperienceDetailScreen.tsx) · [app/src/features/discovery/SaveSheet.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/discovery/SaveSheet.tsx) · [app/src/features/plans/StartPlanButton.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/plans/StartPlanButton.tsx)

### S1 · Shared states and text system

**P0 · Partial.** Dependencies: None.

Loading/empty/error, cards, sheet, type and colors exist. Exact formatters, component variants and consistent stale-content handling need parity.

**Acceptance.** Initial load, empty, refresh with cached content and first-load failure each have a distinct rendering. Field errors keep input. Check retry, 200% text, 44 pt targets, screen reader, no double submits and focus return after sheets.

[Error · Home (kept content) · 4175:1742](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4175-1742) · [app/src/ui/index.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/ui/index.tsx) · [app/src/ui/theme.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/ui/theme.ts) · [app/src/lib/time.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/lib/time.ts)

### V1 · Deployment and device evidence

**P0 gate · Unverified.** Dependencies: Per slice.

Static source and tests were inspected. Hosted migrations, cron, auth settings, device entitlements, delivery and real catalog rights were not exercised.

**Acceptance.** Record environment, commit, test results and device build. Verify two accounts plus an outsider, Google callback, denied permissions, real push and calendar round trip. Check approved catalog provenance before pilot. For release sign-off cover the full screen register, Google-only auth, cloud sync and universal access to Premium-labeled features.

[Drafts · Claude · 4169:2](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4169-2) · [docs/dev-project.md](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/docs/dev-project.md) · [docs/development-builds.md](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/docs/development-builds.md) · [supabase/functions/notify/index.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/functions/notify/index.ts)

### A4 · Direct invitations and lobby reminders

**P1 · Partial.** Dependencies: A2 A3 N1.

Device contact invitation exists. Existing plan nudge targets unanswered plan invitees. Pending group invites, account matching and lobby reminder receipts need separate contracts.

**Acceptance.** Denied contacts still allows code sharing. One reminder targets one pending invite. Remind all returns actual recipient count. An accepted, declined or revoked invite cannot be reminded. No contact list upload for a badge.

[2.3 Group lobby · 4169:193](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4169-193) · [app/src/features/invites/InviteFromContacts.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/invites/InviteFromContacts.tsx) · [app/src/features/invites/contacts.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/invites/contacts.ts) · [app/src/features/notifications/nudge.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/notifications/nudge.ts)

### D3 · Social discovery and approximate map

**P1 · Missing.** Dependencies: D1 A2.

Location-assisted browsing exists. Group-scoped approximate pins, midpoint, interested roster and public organizer surface have no matching end-to-end contract.

**Acceptance.** Separate device access from sharing with a named group. Default off. Revocation removes the spot. Midpoint uses current opt-ins only. Return friend names only to eligible viewers and initials/aggregate for others. Organizer lists published upcoming/past events.

[Location sharing opt-in · 4171:472](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4171-472) · [app/src/features/discovery/MapListScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/discovery/MapListScreen.tsx) · [app/src/features/discovery/area.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/discovery/area.ts) · [app/src/features/groups/api.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/groups/api.ts)

### D4 · Publish and review an event

**P1 · Partial.** Dependencies: D1.

Pending submissions, moderation, image picking and reviewed publication exist. The finalized personal compose/preview flow needs integration.

**Acceptance.** Preview the same draft used by Publish. Multiline description, full-width location and price, scrolling body and fixed CTA work with keyboard and large text. Submit returns pending. Only approved posts surface in Discover. Use the signed-in personal posting identity. Omit organization posting and open event groups.

[4.6 Post an Event · 4223:6111](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-6111) · [app/src/features/discovery/SuggestionScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/discovery/SuggestionScreen.tsx) · [app/src/features/discovery/ReviewQueueScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/discovery/ReviewQueueScreen.tsx) · [app/src/features/discovery/suggestions.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/discovery/suggestions.ts)

### C1 · Calendar providers and notification preferences

**P1 · Partial.** Dependencies: A1 PLAN-3 PLAN-6.

Device calendars, per-group consent, local event copy and push preferences exist. Google account sync, freshness, target calendar, quiet hours and free-window alerts differ.

**Acceptance.** Separate sign-in, calendar read and write consent. Show last successful sync and revoked state. Denied users can mark free/busy manually. Disconnect clears that source and target. A repeated add/update creates one calendar entry. Connect a Google account whose calendar is absent from the device, change an event at the provider, sync and verify updated overlap. Revoking calendar consent preserves app sign-in.

[6.5 Calendar & notifications · 4169:491](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4169-491) · [app/src/features/calendar/device.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/calendar/device.ts) · [app/src/features/calendar/CalendarSettingsScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/calendar/CalendarSettingsScreen.tsx) · [app/src/features/calendar/addToCalendar.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/calendar/addToCalendar.ts) · [app/src/features/notifications/NotificationSettingsScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/notifications/NotificationSettingsScreen.tsx)

### N1 · Activity feed and notifications

**P1 · Partial.** Dependencies: A2 PLAN-5 PLAN-6.

Push sender, outbox, settings and plan nudges exist. User-readable durable Activity feed and Activity tab are missing.

**Acceptance.** All, Invites and Reminders have correct membership-scoped rows. Accept/decline updates both roster and feed. Tapping stale notifications leads to a recoverable unavailable state. Quiet hours suppress delivery without losing the in-app item.

[6.1 Activity · 4223:6160](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-6160) · [app/src/features/notifications/NotificationHost.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/notifications/NotificationHost.tsx) · [app/src/features/notifications/route.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/notifications/route.ts) · [supabase/migrations/20261118020400_notification_outbox.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261118020400_notification_outbox.sql)

### M2 · Public experience reviews

**P1 · Missing.** Dependencies: D1 PLAN-6; M1 composer.

Existing shared feedback returns group counts. There is no public star/comment stream.

**Acceptance.** Read published reviews for the last 28 days on detail and 3.7, with tags, optional comment, count and matching average. Zero shows an honest empty section. Author can retract; hidden/expired reviews disappear from list and aggregate together.

[Event detail · Public reviews · 4171:1747](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4171-1747) · [app/src/features/feedback/feedback.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/feedback/feedback.ts) · [supabase/migrations/20261118030200_feedback_preferences.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261118030200_feedback_preferences.sql)

### U1 · Profile and account settings

**P1 · Partial.** Dependencies: A1 PLAN-6.

Profile data, photo/defaults, interests and account deletion exist. Profile tab, stats, level detail and finalized settings organization are incomplete.

**Acceptance.** Profile opens from tab; edit interests sheet saves at three or more. Stats use confirmed attendance and distinct places. Display approved level thresholds. Settings links to prefs and calendar. Sign-out clears private state; deletion handles owned groups and organized plans.

[6.3 My Profile · 4223:6224](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-6224) · [app/src/features/auth/ProfileDefaultsScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/auth/ProfileDefaultsScreen.tsx) · [app/src/features/auth/SettingsScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/auth/SettingsScreen.tsx) · [app/src/features/auth/ProfilePhotoControl.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/auth/ProfilePhotoControl.tsx)

### X1 · Community with Premium visual labels

**P1 · Missing.** Dependencies: D1 D4 M2.

Reviewed local spots exist. The finalized Community browsing, detail, sharing and Premium visual treatment need implementation.

**Acceptance.** Every signed-in user can enter Community, browse list/map, view details, plan and submit experiences. Premium badges appear as designed. An informational sheet is dismissible and never blocks entry. Test identical access for two accounts and direct links. Keep moderation and group privacy checks.

[Discover · Community · 4174:1178](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4174-1178) · [app/src/features/discovery/localSpots.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/discovery/localSpots.tsx) · [app/src/features/discovery/SuggestionScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/discovery/SuggestionScreen.tsx) · [docs/spec-decisions.md](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/docs/spec-decisions.md)

### M1 · Memories, album and group feedback

**P2 · Partial.** Dependencies: PLAN-6.

Private upload, group sharing, outing reports and private feedback exist. Dedicated album/viewer experience, stats and optional public review differ.

**Acceptance.** Open an eligible past outing, add photos with per-item progress, swipe/view/share with explicit action. Denial keeps album usable. Rating saves immediately. Only explicit public submission produces a review; photo permissions stay independent.

[6.2 Album · revised · 4208:5370](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4208-5370) · [app/src/features/album/AlbumSection.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/album/AlbumSection.tsx) · [app/src/features/album/api.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/album/api.ts) · [app/src/features/outings/PastOutings.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/outings/PastOutings.tsx) · [app/src/features/feedback/feedback.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/feedback/feedback.ts)

### U2 · Personal and group bucket lists

**P2 · Partial.** Dependencies: A2 D1 PLAN-1.

Group catalog-based bucket items and personal saves exist. Mine/group switcher, free-text ideas and progress need new semantics.

**Acceptance.** Mine is private; group entries require membership. Add one optional detail (cost, progress or end date). New entry appears atop To do. Mark done once; Plan prefills the idea. Group hub Ideas reads the same list.

[6.4 Bucket List · 4223:6286](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-6286) · [app/src/features/bucket/BucketList.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/bucket/BucketList.tsx) · [app/src/features/bucket/bucket.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/bucket/bucket.ts) · [supabase/migrations/20261118020200_bucket_list_collections.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261118020200_bucket_list_collections.sql)

### U3 · Recurring plans and history

**P2 · Partial.** Dependencies: PLAN-6 M1.

Repeat rules, organizer reminders, plan-again drafts and group history exist. Integrate 3.1 repeat intent, stop confirmation and hub rows.

**Acceptance.** Turning repeat off cancels future reminders. Past events remain visible to permitted viewers. Starting another occurrence creates a new draft and checks current price.

[Group hub → stop repeating · 4192:3722](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4192-3722) · [app/src/features/plans/RepeatControl.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/plans/RepeatControl.tsx) · [app/src/features/plans/PlanAgainScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/plans/PlanAgainScreen.tsx) · [supabase/migrations/20261118030400_repeat_rule.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261118030400_repeat_rule.sql)

### X2 · Seasonal Discover and bucket-list surfaces

**P2 · Partial.** Dependencies: D1 U2.

Dated collections already exist; the seasonal design pass and welcome animation were explicitly deferred.

**Acceptance.** Discover opens the seasonal collection; eligible bucket-list ideas show their end date. Test valid, empty and expired collections. Additional undrawn seasonal concepts and welcome motion remain future work.

[Discover → seasonal · 4196:3575](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4196-3575) · [app/src/features/bucket/collections.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/bucket/collections.ts) · [app/src/features/auth/WelcomeScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/auth/WelcomeScreen.tsx) · [supabase/migrations/20261118020200_bucket_list_collections.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261118020200_bucket_list_collections.sql)

## Server architecture and authorization

Retain Expo/React Native/TypeScript, Expo Router, TanStack Query and Supabase Auth, Postgres/RLS, RPC, Realtime, Storage, Edge Functions and scheduled database work. Reads normally use PostgREST with RLS, mutations use RPC, and clients use authorized change events to invalidate queries. Keep multi-row operations, deadline comparisons and aggregation in Postgres. Use Edge Functions for provider calls, media processing and queued delivery. The client holds transient UI state, drafts and device permission handles. [app/package.json](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/package.json) [app/src/app/_layout.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/app/_layout.tsx) [app/src/lib/supabase.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/lib/supabase.ts) [supabase/migrations/20261110000100_core.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261110000100_core.sql)

### Existing data and access boundaries

| Principal or data | Branch boundary to preserve | Engineering consequence |
|---|---|---|
| Account and profile | Require a signed-in account and completed profile for protected writes. Own profile/defaults, budget and interests are private. Shared roster reads use get_profile_cards. | Derive the actor from auth.uid(). Issue offers, reminders, activity, avatar URLs and caches in the viewer’s scope. Never ship a service key in the app. [app/src/features/auth/AuthGate.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/auth/AuthGate.tsx) [app/src/features/groups/api.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/groups/api.ts) |
| Member and group owner | Active, unblocked membership controls group access. Owner-only code, removal and transfer operations check the current owner on the server. Last owner leaving alone can archive the group. | Recheck authority after a sheet opens. Handle simultaneous leave/transfer and stale invite. Keep code membership distinct from joining a single plan with its token. [supabase/migrations/20261112000100_group_management.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261112000100_group_management.sql) [app/src/features/plans/PlanLinkScreen.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/plans/PlanLinkScreen.tsx) |
| Pick organizer and plan organizer | The pick creator controls close/cancel; an organizer controls plan edits, invitees and nudges. A group owner can be a different person. Invitees see the plan and its permitted RSVP roster. | A new automated close runs as a narrowly privileged database operation. A group owner gains no right to private votes or another organizer’s private plan by virtue of ownership. [supabase/migrations/20261110000900_close_pick.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261110000900_close_pick.sql) [supabase/migrations/20261110001000_respond.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261110001000_respond.sql) |
| Reviewer and public organizer | Existing reviewers adjudicate submissions. A published listing can identify its host. | Serve public host information and approved upcoming/past events. Personal publishing uses the existing moderation queue. Organization onboarding, verification and publishing administration belong to future work. [supabase/migrations/20261117150000_reviewer_capability.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261117150000_reviewer_capability.sql) |
| Photos, feedback and location | Album objects are private. Authenticated album-photo re-encodes uploads before private storage. Feedback is personal unless shared as aggregate counts. | Re-authorize signed media access, expiry, delete/report and audience expansion. Keep public reviews in their own publication flow. Proposed group map returns coarse opted-in spots with expiry and current membership checks. [supabase/functions/album-photo/index.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/functions/album-photo/index.ts) [app/src/features/feedback/feedback.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/feedback/feedback.ts) |
| Account deletion | Existing transaction handles owned groups, organized plans, membership, author links and vote recounts. | Extend cleanup to provider credentials, map shares, invites, review identity and new round inputs. Revoke sessions, cancel queued work, wipe user-specific drafts and media caches. [supabase/migrations/20261117000119_delete_account_listings.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261117000119_delete_account_listings.sql) |

### Proposed schema changes

Use additive migrations. Existing profiles, groups, group_members, join_codes, experiences, picks, pick_options, votes, option_tallies, pick_voter_status, plans, plan_revisions, rsvps, saves, submissions, calendar_shares, feedback, album_items, bucket_items and notification_log remain useful. Maintain their current signatures for released clients. Model pre-vote collaboration separately because create_pick already requires 2–5 published experience options, one open pick per group and a deadline about 1 hour to 7 days out. [supabase/migrations/20261118010100_availability.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261118010100_availability.sql) [supabase/migrations/20261110000100_core.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261110000100_core.sql)

| Proposed relation or change | Keys, constraints and authorized reads |
|---|---|
| planning_rounds | UUID PK, group_id, organizer_id, mode, title, optional description, start/end local dates, IANA zone, duration_min, collect_by, vote_by, repeat_rule, stage, version, selected_window_id, pick_id and plan_id. Unique organizer/client_key and unique linked pick/plan. Enforce date order, future deadlines and one active round per group unless product chooses otherwise. Members read shared metadata. |
| round_members / round_quiz_answers | Composite (round_id,user_id) eligibility and submitted timestamps; answers keyed by (round,user,experience). Snapshot eligible members, revoke access immediately on removal. Only the caller reads raw answers. Expose completion counts. Keep global interests untouched. |
| round_slots / round_availability / round_windows | Unique (round,start_at), end_at greater than start_at. Private answer keyed by (slot,user), status free/busy plus source and source connection; unset has no row. Unique candidate (round,start,end). Selection references a window of that same round. Group reads only aggregates and its own entries. |
| round_shortlist / time_candidates / ballots | Ordered unique (round,experience); time candidate has validated interval and ordinal; immutable stable option IDs after opening except authorized time proposals. One submitted ballot per (round,voter), private child activity approvals plus one time_choice. Store configuration/rules version at open and eligible activity/time pairs. |
| Existing picks and plans | Link a v2 round to its pick when voting starts. Branch close jobs must dispatch by rules version and respect a single lock. A unique round/plan relation and a stable confirmation key prevent duplicate sends. Extend RSVP status, counts, helpers and edit/reconfirm jobs for Maybe through a versioned RPC. |
| group_invites / activity_items / quiet_hours | Invite keyed by id and group/recipient with at most one pending, inviter, timestamps and state. Recipient-scoped feed keyed by (event_key,recipient) with cursor (created_at,id), category, target id and read_at. Private quiet hours store start/end wall clock and IANA zone. Retain current outbox as a service-only delivery queue. |
| calendar_connections / group_location_shares | Connection owner/provider, scopes, token reference in private secret storage, last_success_at, revocation and sync version. Keep device calendar IDs local. Coarse group share PK (group,user), opt-in timestamp, precision and expiry. Delete on revoke/leave. Separate calendar write destination from read sources. |
| Public organizers and listings | Use a public-safe host record (id, name, sourced verification status) and a host FK on listings. Only trusted catalog/reviewer processes maintain host attribution. Personal submissions belong to the authenticated user. Store event/place kind, session, duration and venue for filtering. |
| public_reviews / experience_interest | Review linked to author, attended plan and experience, stars 1–5, tags, optional comment, explicit consent, moderation state, published/expires timestamps. One per author/outing, with read predicate on status and 28-day cutoff. Interest unique (user,experience); expose allowed identities or counts. |
| bucket_ideas / profile summaries | Personal owner XOR group scope, catalog FK or free-text title; at most one optional detail (cost, target/count, end date). Derive completed stats from attendance once per attended outing; exclude cancelled plans and unknown attendance. |

For new RPCs, enforce row scope before returning even an aggregate. Apply RLS and explicit grants to every new table/view. Use fixed search paths and narrowly scoped privileged functions where the caller cannot read underlying rows. Index membership lookups, group/stage/deadline, round+time, listing session lookups, review expiry and recipient+cursor. Bound date ranges and result sizes. Test member departure, blocked users and cross-group ID substitution for every new write. [supabase/tests/core_rls.test.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/tests/core_rls.test.sql)

### Release behavior at the scope boundary

Core planning works with manual availability and a signed-in account. Test the core loop independently while provider, social and Premium work proceeds. Release acceptance requires every applicable frontend control to work with real authorized data or its designed empty/denied state. Feature flags support staged testing; turn on every in-scope feature for its intended audience in the release candidate.

For eligibility, freeze candidate membership at round creation, exclude removed/blocked accounts immediately, and let later joiners participate in the next round by default. Count a voter once after a complete ballot and a respondent once after an explicit availability submission (a submitted all-busy grid counts). An unset cell represents unknown. Never use a blank response as permission to infer availability. Use the intersection of eligible respondents across a window; for example, if only Ana is free at 2 PM and only Ben is free at 3 PM, a two-hour window has zero members free throughout.

### Round state and concurrency

1. **Create.** Keep unsent form drafts on the phone with a per-account create key. Sending a quiz or proposing a plan creates shared state. The fixed-time own-idea path bypasses quiz and availability. Extend the catalog-only plan reference with a private round idea/snapshot so a free-text proposal never silently becomes a public listing. One saved idea can use the same path. Several enter selection.
2. **Collect.** Server records eligibility, private quiz responses, manual availability and consented provider answers. Missing answers remain unknown. Manual decisions take precedence over automatic answers. Finalize the quiz on completion or collection deadline. Keep that deadline distinct from the vote cutoff. Never block a whole group on permission denial.
3. **Compute.** Generate hourly half-open cells [start,end) in the round zone, filtered to the date range; 10 AM–10 PM is the shown viewport. Proposed default: compare equal-duration windows (the frame illustrates four hours). For each candidate count distinct active members free for **every** covered cell. Per-cell totals cannot answer this query. Unknown and busy contribute zero free; denominator remains eligible members. Break equal counts by earliest start, then stable ID. If no one has marked time, return no best. If answers exist but every overlap is zero, explain and offer edit/alternate. Store UTC instants; reject missing DST hours, disambiguate repeated wall times.
4. **Select.** Best is derived; selected is independently set by user action. A changing aggregate can change best without moving selected. The read model always exposes both. Before “Use selected time” revalidate window/version. Show the new count if another member changed an answer. Only committing the selection advances the round.
5. **Shortlist.** Filter published, eligible activities to actual sessions that fit the window or viable flexible hours/duration. Unknown timing gets explicit treatment. Rank by consented group signals on server, apply group_budget_hidden only when at least three members have opted in with caps, and return at most a coarse match indicator. Hide percentage badges unless the scoring model defines them. Never infer who constrained the budget. The sample 10 AM market card in a 2–6 PM selection is illustrative. Do not reproduce that mismatch in matching logic.
6. **Vote.** Organizer freezes the activity shortlist and initial time candidates. Proposed v2 ballot atomically replaces a user’s set of approved activities and single time choice. A suggested time must fit round limits and at least one activity. Validate server time before write inside the same lock used by close. Realtime broadcasts tallies and completion only. Changing a ballot adjusts the aggregate exactly once.
7. **Close.** Approved rule for incompatible independent winners: rank activities by approval count, then choose the most-voted compatible time for that activity; break ties by earliest compatible start, then immutable insertion order. Validate at submission that a ballot includes at least one activity and one time choice. Handle an invalidated or withdrawn candidate as a recoverable exception before confirmation. Record the rule and counts with the result. On zero submitted ballots create no plan. Restart creates a fresh round with a new key. Under a row lock, one server transaction freezes results, resolves the winning pair, validates recipients and booking data, creates plan/revision/RSVPs and outbox rows. On failure roll back; do not show “Confirmed” with a missing plan. Keep legacy close behavior for existing picks.
8. **Respond.** Yes → going, No → cant_go, Maybe → maybe; awaiting means no reply. Only current invitees may answer before start against current revision. Preserve existing organizer restrictions until decided. Material edits invalidate relevant responses; Maybe moves to needs_reconfirm on material change. All active invitees count once. Calendar copy, ticket purchase and RSVP are independent actions. Cancellation and removed listings retain history and disable invalid actions.

[app/src/features/plans/drafts.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/plans/drafts.ts) [app/src/features/picks/api.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/picks/api.ts) [supabase/migrations/20261110000900_close_pick.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261110000900_close_pick.sql) [supabase/migrations/20261110001100_edit_plan.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261110001100_edit_plan.sql) [Best times → best time selected · 4228:6695](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4228-6695) [Best times → alternate time selected · 4228:6862](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4228-6862) [Vote closed · No votes · 4171:1634](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4171-1634)

### Provider, notification and error handling

- **Calendar.** Existing expo-calendar reduces events to time/flags on-device and stores calendar selections locally. Per-group consent guards calendar-sourced writes; disabling removes derived answers. Device revocation is checked when the app can run. Separate cloud Google OAuth from Google identity. Request minimum free/busy scope; request write scope only on choosing a destination. Keep refresh tokens private and treat invalid grants as reconnect-required. Proposed 15-minute cloud sync is a target with backoff and last-success status, never a guarantee for background iOS execution. Recompute only consented future cells; purge superseded provider answers after reauthorization or disconnection. [app/src/features/calendar/device.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/calendar/device.ts) [app/src/features/calendar/prefill.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/calendar/prefill.ts) [supabase/migrations/20261118020300_calendar_shares.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261118020300_calendar_shares.sql) [app/src/features/calendar/addToCalendar.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/calendar/addToCalendar.ts)
- **Push and reminders.** Extend the transactional notification outbox and Expo sender. Existing seven preference kinds and organizer plan nudges are separate from new group-invite, nonvoter and shared-free-window events. Deduplicate on event and recipient, recheck eligibility/preferences before delivery, respect local quiet hours across midnight and DST, and expire stale deadline reminders. Use generic lock-screen copy and authorized deep links. Delivery failure should not undo a vote. Record only operational identifiers and retry metadata. [supabase/functions/notify/send.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/functions/notify/send.ts) [app/src/features/notifications/kinds.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/notifications/kinds.ts) [app/src/features/notifications/nudge.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/notifications/nudge.ts)
- **Location, contacts and external links.** Keep own search location separate from group sharing. Choose a city manually when permission is denied. Use approximate, opt-in, per-group positions; conceal midpoint when too few opt in to avoid revealing another individual. Decide minimum group size/age of fixes before launch. Device-only contact selection and system messaging remain available; ship the “On Figo” badge using a consented, narrow contact lookup with abuse limits. Use native share/photo/date surfaces, Apple Maps for directions and Safari for approved booking URLs. Never claim a ticket was purchased or a contact was delivered an invite from a share-sheet dismissal. [app/src/features/invites/contacts.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/invites/contacts.ts) [Event detail → directions · 4197:3475](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4197-3475) [Plan → Get tickets · 4193:3886](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4193-3886)
- **Error recovery.** Offline reads keep last authorized data with refresh notice. First-load errors offer retry. On 401 refresh auth once then preserve a safe continuation; on 403/revoked membership evict restricted rows and exit. Wrong/expired code and validation errors retain input. Conflict or stale_revision refetches before resubmit. Back off transient 429/5xx using the same client key. No silent replay of an expired vote, destructive action or an RSVP against an obsolete revision. Use correlation IDs and coarse outcome metrics; redact invites, photos, raw ballots, contacts, calendar payloads, budgets and review text.

## API contracts and shared types

Use the existing Supabase client. Operation names in the screen register are RPC names unless marked as a table read, native action or local interaction. The **proposed** operations below describe wire contracts for review. Add them alongside the existing functions, generate database types from the approved migration and keep view-model conversion in the feature module. No separate HTTP server is required.

### Current wire contracts at the audited commit

| Operation | Request → result | Behavior to preserve |
|---|---|---|
| create_group / preview_group_code / join_group | {client_key: UUID,name: string} → {group_id,code,expires_at}. Preview and join each take {code}. Preview returns ok + group_name/owner_name/already_member. Join returns ok + group_id/already_member or ok:false + error. | Only show the preview for the current successful code. Preview lacks the final card’s member count; add a scoped count. Existing limits are 30 active members and 20 groups per user. Five bad attempts trigger a minute cooldown. [supabase/migrations/20261110000600_join_by_code.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261110000600_join_by_code.sql) |
| set_calendar_share / set_availability | {group_id,enabled} → void. {option_id,status: free/busy/null,source?: manual/calendar} → void. | Calendar source requires group opt-in. Manual overrides persist. A calendar clear affects only a calendar row. This contract keys by pick option. [supabase/migrations/20261119010100_set_availability_source.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261119010100_set_availability_source.sql) |
| create_pick / cast_vote / close_pick | {group_id,options:[{experience_id,proposed_start}],deadline,starred,client_key,availability?} → UUID. {option_id,value: yes/maybe/no/null} → void. {pick_id} → void. | One open pick per group and 2–5 options. Legacy score and no-vote behavior remain scoped to legacy picks. [app/src/features/picks/api.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/picks/api.ts) |
| send_plan / respond | {client_key,group_id,experience_id,start_local,end_local,meeting_point,note,recipients,pick_id,time_zone,acknowledged} → UUID. {plan_id,revision,status: going/cant_go} → row array of counts. | Send atomically and retry with same key. Stale answer, cancelled plan, time lock or noninvitee returns a named refusal. [app/src/features/plans/draft.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/plans/draft.ts) [supabase/migrations/20261110001000_respond.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/migrations/20261110001000_respond.sql) |
| set_save / submit_listing / review_submission | {experience_id,group_id,saved} → void (group_id null for personal). {client_key,payload,kind?} → submission UUID. {id,decision,reason?} → void. | Review states include pending, approved, needs_changes and rejected. Errors can carry a field map. Only approved content is published. [app/src/features/discovery/saves.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/discovery/saves.ts) [app/src/features/discovery/suggestions.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/discovery/suggestions.ts) |
| set_feedback / feedback_summary | {plan_id,rating,tags,reason,shared} → void. {plan_id} → aggregate counts. | Values are would_do_again/maybe/not_for_me. Never convert this into named stars or public comments. [app/src/features/feedback/feedback.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/feedback/feedback.ts) |

**Example of an existing RSVP.** This request goes to Supabase RPC respond with the caller’s authenticated session. The response has one counts row. A repeated request for the same revision and status leaves one RSVP.

```json
{"plan_id":"00000000-0000-4000-8000-000000000041","revision":2,"status":"going"}
```

```json
[{"going":3,"awaiting":1,"cant_go":1,"needs_reconfirm":0}]
```

### Proposed v2 operations

Use UUIDs for entity IDs and client-generated keys, RFC 3339 UTC instants for stored times, IANA names for zones, ISO dates for local date ranges, and integer cents or the existing exact numeric dollar fields at the adapter boundary. Keyed creates return the original result for identical retries and reject key reuse with a different request. Command results should include the server revision. Compare-and-set protects edits derived from shared state. Separate the round configuration version from a viewer’s ballot/availability version so unrelated members can submit concurrently.

| Proposed RPC | Inputs → successful response | Authorization and failure |
|---|---|---|
| start_round | client_key, group_id, mode, title, idea or experience_ids, date_range, duration_min, time_zone, collect_by, vote_by, repeat_rule → {round_id,stage,version} | Active member; enforce future date/window bounds, one active round and allowed modes. Include authorized existing round id on collision. |
| put_round_quiz | round_id, answers[{experience_id,value}], complete, expected_answer_version → {answer_version,completed,eligible} | Self only; only assigned activities and collecting stage. Idempotent retry of the same desired set. |
| put_round_availability | round_id, changes[{slot_id,status,source}], expected_answer_version, mutation_id → {answer_version,updated,overlap_version} | Self only. Bounded batch, slots belong to round, source consent valid, manual precedence. Atomic all-or-none. |
| get_round_overlap / select_round_window | round_id, optional preview window → {cells,best,selected,eligible,responded,overlap_version}. Commit round_id, start_at,end_at,expected_version → {window_id,round_version}. | Active member can inspect. Proposed organizer commits shared selection. Grid taps preview locally or by read; a stale commit returns latest version for reconfirmation. |
| list_round_suggestions / set_round_shortlist | round_id,window_id,filters,cursor,limit → {items,next_cursor}. Command round_id,experience_id,selected,expected_version → {experience_ids,version}. | Eligible member reads group aggregate. Proposed organizer curates before opening. Enforce approved listing, time fit and deduplication. Bounded paging with stable sort. |
| open_round_vote / propose_round_time | round_id,expected_version,client_key → {pick_id,stage,version}. Proposed time: round_id,start_at,end_at,client_key → {time_id}. | Organizer opens with 2–5 distinct activities and a valid compatible time. Active voter can suggest a time before close. Deduplicate equal intervals. |
| submit_round_ballot / close_round_vote | round_id,activity_ids,time_id,expected_ballot_version,mutation_id → {ballot_version,submitted_at,totals_version}. Close round_id → {outcome,plan_id,winner,tie_reason}. | Eligible voter acts for self. Organizer or scheduled job closes. Repeated close returns frozen result. Vote submitted after server cutoff returns voting_closed. |
| respond_v2 | plan_id,revision,status (going/maybe/cant_go) → {revision,counts} | Active invitee; validate current revision, cancel and start time. Add maybe to aggregate atomically. Older clients cannot safely render five buckets; gate new round plans by supported client/version. |
| list_activity / act_on_invite / remind_recipients | filter,cursor,limit → {items,next_cursor}; invite_id,action → {state,group_id?}; context_id,kind,recipient_ids or all_pending,client_key → {sent_count,skipped_count}. | Recipient reads/acts on own invite. Recheck target scope and status before deep link. Reminder actor must manage the invite or organize the round. Deduplicate and rate-limit. |
| list_public_reviews / publish_review / retract_review | experience_id,cursor,limit → {average,count,items,next_cursor}; plan_id,stars,tags,comment,consent,client_key → {review_id,state,expires_at?}; review_id → void. | Only explicitly published, currently visible reviews count. Verify attendance and text bounds. Author can retract; reviewer can hide with audit. Do not return private identity fields. |
| connect_calendar / sync_calendar / disconnect_calendar | provider, OAuth state and callback through authenticated function; connection_id + client_key → {job_id,status}; connection_id → {disconnected_at}. | Verify owner and OAuth state/PKCE. Job rechecks ownership, consent and revocation before writing; a late callback cannot recreate a disconnected share. |
| Community list / detail / submit | Signed-in session and cursor or experience ID → published items or detail. Submission with client_key → moderation state. | Apply normal authentication, authorship, group privacy and moderation. The Premium badge is presentation metadata. All accounts use the same contracts. |
| set_group_location / set_interest / profile_summary | group_id,enabled,coarse_fix?,expires_at? → {enabled}; experience_id,interested → {interested,count}; self → {plans_done,places_visited,groups,level}. | Active group member controls own disclosure. Apply privacy filtering server-side. Stats derive from distinct records. Throttle location updates. |
| list_organizer_events / submit_listing | host_id, time_filter, cursor → public host and approved events; existing personal submit_listing accepts reviewed event fields → submission UUID. | Validate the authenticated author on submit. Display trusted host attribution. Reviewer approval publishes the event. |
| list_bucket_ideas / set_bucket_idea / community | scope + cursor → {items,next_cursor}; client_key,scope,title or experience_id,detail? → {idea_id,version}. Community uses ordinary authenticated access. | Check personal/group ownership, counters and expiry. Reuse approved catalog submission pipeline for moderation. |

**Shared application types.** These proposed DTOs define the new boundary. Existing modules already own Plan, PickDetail, RsvpStatus and AvailabilityAnswer. Adapt them at feature entry points; do not reinterpret a legacy awaiting value as Maybe.

```ts
type Id = string
type Instant = string
type Stage = 'collecting' | 'shortlisting' | 'voting' | 'confirmed' | 'no_votes' | 'cancelled'
type Interval = { start_at: Instant, end_at: Instant }
type OverlapWindow = Interval & { free: number, eligible: number }
type OverlapView = {
  cells: Array<Interval & { free: number, busy: number, unknown: number }>
  best: OverlapWindow | null
  selected: OverlapWindow | null
  eligible: number
  responded: number
  overlap_version: number
}
type RoundBallot = { activity_ids: Id[], time_id: Id, ballot_version: number }
type Reply = 'going' | 'maybe' | 'cant_go' | 'awaiting' | 'needs_reconfirm'
type CountsV2 = Record<Reply, number>
type CloseResult =
  | { outcome: 'confirmed', plan_id: Id, winner: { experience_id: Id, time_id: Id }, tie_reason: string }
  | { outcome: 'no_votes', plan_id: null, winner: null, tie_reason: null }
type CommandError = { code: string, field?: string, retryable: boolean, current_version?: number }
```

**Example overlap response.** The response below illustrates one cell of a longer grid. Both summary rows can refer to the same interval when the person taps Best. Selecting Friday changes only the selected row. In Austin the best window is Saturday 2–6 PM and the selected window is Friday 6–10 PM.

```json
{
  "cells":[{"start_at":"2026-12-12T20:00:00Z","end_at":"2026-12-12T21:00:00Z","free":6,"busy":0,"unknown":0}],
  "best":{"start_at":"2026-12-12T20:00:00Z","end_at":"2026-12-13T00:00:00Z","free":6,"eligible":6},
  "selected":{"start_at":"2026-12-12T00:00:00Z","end_at":"2026-12-12T04:00:00Z","free":5,"eligible":6},
  "eligible":6,"responded":6,"overlap_version":18
}
```

**Example submit_round_ballot request and response.** UUIDs are fictional. If a network reply is lost, resend the same mutation ID. A different edit from a stale device returns a version conflict, with its unsent selection kept locally.

```json
{"round_id":"00000000-0000-4000-8000-000000000010","activity_ids":["00000000-0000-4000-8000-000000000021"],"time_id":"00000000-0000-4000-8000-000000000033","expected_ballot_version":0,"mutation_id":"00000000-0000-4000-8000-000000000099"}
```

```json
{"ballot_version":1,"submitted_at":"2026-12-08T18:03:00Z","totals_version":13}
```

```json
{"code":"stale_ballot","current_version":2,"retryable":false}
```

Map PostgREST SQLSTATE and named refusals into typed UI errors at the adapter. Current join failures can be successful transport responses with ok:false. Existing listing validation can return a JSON field map in error.details. A raw 200 or a transport retry alone does not establish domain success. [app/src/features/groups/join.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/groups/join.ts) [app/src/features/discovery/suggestions.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/discovery/suggestions.ts)

## Frontend navigation and design system

Keep thin Expo Router routes in app/src/app, feature-owned screens/adapters in app/src/features, shared UI in app/src/ui and cross-feature formatting in app/src/lib. Preserve current deep links (/join, /plan-link, /pick/[id], /plan/[id], /experience/[id]). Add round steps under a stable round ID, a group lobby accessible after joining, and Activity/Profile tabs. The central plus opens a sheet on the current tab. Preserve the existing submission screen via Discover/Post an event. Activity notifications, share links and tab taps must resolve through the same guarded destinations. [app/src/app/(tabs)/_layout.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/app/%28tabs%29/_layout.tsx) [app/src/app/_layout.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/app/_layout.tsx) [app/src/features/auth/AuthGate.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/auth/AuthGate.tsx)

**Screen ownership.** Keep ExperienceDetail as a shared composition with hero, sourcing, venue/directions, price/tickets, About and public reviews. Add RSVP/roster only under plan authorization. Suggestion cards route their whole surface to this detail; vote cards retain their explicit Details action. Use one VoteOptionCard for editable and frozen results. Use one availability grid with personal-edit and group read/select modes. Give the bottom action a safe-area inset and pad scroll content so the last row and all reviews remain reachable. [3.5 Group Suggestions · 4223:5632](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5632) [3.6 Vote · revised · 4207:4571](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4207-4571) [Vote closed · Confirmed · 4171:1489](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4171-1489) [3.7 Plan Details & RSVP · 4223:5688](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5688)

**Data ownership.** TanStack Query holds server reads. Scope private keys by viewer and group/round/plan ID. Include selection, filters and cursor in suggestions/list keys. Keep route params to IDs, never raw calendar/ballot data. UI state owns tentative grid selection, active sheet, text inputs, multi-select ballot and scroll. AsyncStorage retains account-scoped local drafts with a stable client key. The current pick draft uses a single device key; scope or discard it on account change, and migrate legacy data without exposing another account’s draft. Clear private caches on sign-out, blocked membership and revocation. [app/src/features/picks/api.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/picks/api.ts) [app/src/features/discovery/FiltersContext.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/discovery/FiltersContext.tsx) [app/src/features/plans/drafts.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/plans/drafts.ts)

**Mutation behavior.** Disable double-submit and keep field drafts while awaiting confirmation. A save/shortlist toggle can update optimistically with rollback and immediate invalidation. Close, publish, review, consent and destructive actions wait for authoritative results. A ballot can show a local check immediately, but “Vote sent” requires an accepted version. Invalidate the round and Home/Hub on progress, plan/activity on close, and plan/roster/home after RSVP. Subscribe only to permitted aggregate rows. Unsubscribe on route exit, refetch on foreground/resume, and keep the existing polling fallback for a dropped Realtime channel. Realtime is an invalidation hint. [app/src/features/picks/api.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/picks/api.ts) [app/src/features/plans/usePlan.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/plans/usePlan.ts)

### Token and component mappings

| Figma rule | Existing code mapping | Required adjustment or test |
|---|---|---|
| Display / Title 2 / Headline / Subhead | type.display 30/36, title2 19/24, headline 16/22, subhead 13/18; Jakarta for display/titles/headline, Inter for subhead. | Use the style’s semantic role. A sheet title and a field value get different hierarchy. Test 200% text with full-width inputs. |
| Callout / Caption / Caption Strong / Overline | type.callout 14/20, caption and captionStrong 12/16, overline 11/14. text/primary → color.text; secondary → textSecondary; tertiary → textTertiary. | Apply uppercasing in the overline style. Existing theme flags tertiary contrast; use a legible semantic variant for essential small text. Error caption → orangeInk, 6 pt below field. |
| Edges, gaps, cards | inset.screen 20, space.lg 16, md 12, xl 24, xxl 32. Scale 4, 8, 12, 16, 20, 24, 32; 2/6 only for dense internals. | Sections 16 apart, list cards 12. Default card padding 16 all sides, dense 12. Current cardX/cardY is 16/12. Add named variants, retain existing call sites during migration. |
| Corners and controls | radius.lg 16 cards, radius.md 12 fields/buttons, radius.pill chips. minTap 44; color.primary/ onPrimary and heat[0..3]. | Existing small/input radius 10 requires a revised variant. Disabled 40% with accessibilityState.disabled. Compact button visually 28 pt; add hitSlop or a 44 pt container and keep it distinct from card navigation. Avatar overlap exactly 8 pt, max four then +N. |
| Sheets, feedback and inputs | Extend Button, TextField, Label, AvatarStack, Card, Sheet, Empty, Loading, ErrorState and Screen footer. | Standard action menu, confirmation, picker, permission rationale, denied/Open Settings, system stand-in, toast ~3s, busy button and inline error. Text area starts at 120 pt, scrolls/grows for long descriptions. Use real native sheets for OS actions. |
| Repeated elements | Icon tile, IconButton, Segmented, Search bar, Section header, Progress bar and Premium tag are families on the component board. | Use parameters for size, selected state, icon, label and progress. Announce free/busy counts and selection in words. Expose a tap alternative to drag, meaningful headings and focus restoration. |

[Text formats & spacing · 4212:5070](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4212-5070) [Overlays & components · 4186:1542](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4186-1542) [app/src/ui/theme.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/ui/theme.ts) [app/src/ui/index.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/ui/index.tsx) [app/src/ui/fonts.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/ui/fonts.ts)

### Formatting acceptance examples

Format at render time from raw values. Store normal case and data primitives. Use the final guide as the formatter fixture set. [Text formats & spacing · 4212:5070](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4212-5070)

- **Date/time.** Short weekday, month and day; year only outside the current year. Compact “6 PM”, full “6:00 PM”, same-period range “6:00–11:00 PM”, crossing noon “11 AM–2 PM”. Date ranges use spaced en dash. Card overline “SAT, NOV 15 · 6 PM”. Relative time uses minutes under an hour, hours under a day, then Yesterday or a date. Deadlines under 24h count down; longer ones show day and full time. Duration under an hour in minutes, otherwise hours to one decimal. Render the stored instant in the viewer’s zone.
- **Money/distance/rating.** Zero → Free, exact 18 → $18, fractional → $12.50, range → $5–10, mixed → Free–$10, starting price → $35+. Plan says “each”, detail “per person”. Place price level is 1–4 dollar signs. Miles use one decimal under 10, whole from 10. Rating uses one decimal and actual review count, e.g. 4.5★ (2.1k). Unknown price or no reviews never appears as zero.
- **People and metadata.** “1 vote” / “4 votes”, “4 of 6 voted”, “Maya +23 interested” on cards and “Maya and 23 others interested” on detail. Lists use full name and “(you)”; sentences first name; nonfriends initials only. Fact separator is a spaced middle dot. Event = price · distance · category. Place = price level · rating · distance · category. Experience = timing · cost. Plan = date · time · group. Map pin = price · day/time.
- **Copy and clipping.** Sentence case, overlines uppercase via style. Two-line title, one-line meta (drop the last fact first), three-line card description, full description on detail. Verb-first button label, up to three words plus a count/name where useful. Missing field uses a meaningful placeholder. A bucket item shows author and its single chosen detail. Verify long names, large counts, unknown location, midnight and current-year boundaries.

## Overnight engineering queue

The owner authorized the December 2–3 overnight coordinator to create or reuse scoped Linear issues, mark eligible work ready, dispatch implementation agents, update issues, open PRs and merge run-owned PRs into v2-figma. This is a time-limited exception to the human-merge rule in D15. Apply existing branch protections. Reconcile existing claims and open PRs first. After CI passes and acceptance criteria are verified, merge, refresh the base, mark the issue complete and release dependent work. [AGENTS.md](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/AGENTS.md) [docs/spec-decisions.md](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/docs/spec-decisions.md)

**Authorized window.** Wednesday, December 2 at 10:00 PM through Thursday, December 3 at 7:00 AM America/Chicago. Keep at most three implementation agents active across the run. Use separate issue branches and worktrees. Start with Google-only onboarding and optional join, shared card/text formatting and round-contract fixtures. Continue eligible downstream tasks as merges land. Stop dispatch, writes and merges at the cutoff. Report merged/open PRs, checks, blockers and the next eligible issue.

| Edge case | Default for the first implementation |
|---|---|
| Which people and window count? | Start with four-hour windows on the hourly grid. Snapshot current group members at round creation, immediately exclude removals, and include later joiners in the next round. |
| Who commits the shared choice? | All eligible members can answer, inspect overlap and vote. The round organizer commits the selected window, curates the shortlist and opens the vote. |
| What if the winning plan has incomplete data? | Validate compatible time, venue and existing booking/price acknowledgment requirements before opening the ballot. A normal close then needs no second organizer send. If the listing is withdrawn during voting, show the exception and a recovery action. Never fabricate booking or price data. |
| What may agents decide? | Make reversible implementation choices consistent with Figma and these decisions. Record remaining assumptions and tests in the PR. If an unresolved question blocks a ticket, put it aside and continue other eligible work. |
| What happens overnight? | Agents update Linear, publish branches, test, open PRs and merge verified run-owned changes into v2-figma. Keep production deployments, production account changes and Figma edits outside this window. Leave failed, unverified or protected PRs open and continue independent work. |

## Delivery roadmap and release gates

Each row is a vertical slice that can be reviewed on its own. Split contract, client and QA tasks into existing Linear issues when possible. Use small PRs to v2-figma and the merge authority described in the overnight queue. D13 removes the blanket real-phone gate for starting the next phase; device-dependent acceptance still needs device evidence. The milestone sequence below is a proposal, with no calendar dates or owner assignments. [AGENTS.md](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/AGENTS.md) [docs/spec-decisions.md](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/docs/spec-decisions.md) [docs/linear.md](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/docs/linear.md)

| Milestone | Backend and data | Mobile and parallel work | Exit evidence |
|---|---|---|---|
| 0 · Record approved scope | Translate the approved decisions into compatible versioned contracts. Pin fixtures and migration order. | Map the final frames to routes and test cases. Start Google OAuth setup and the shared Premium badge/component work in parallel. | Decision register aligned, two explicit scope exceptions recorded, tests specified for the remaining frames. |
| 1 · Join and discover | Reuse auth, preview/join, owner RPCs and published catalog. Add safe preview count. | Parallel teams deliver optional final join and pending-link arbitration; shell/group chooser and shared states; catalog/detail and formatter parity. | Fresh user skips to empty Home, second user joins by code, both navigate to one catalog detail. Owner permissions and denied states verified. |
| 2 · Find a time | Add rounds, quiz participation and hourly slot writes; then overlap projection and versioned selection. | Once payload fixtures are agreed, build 3.1–3.4 in parallel with SQL, plus manual grid accessibility. Cloud sync runs as a parallel release workstream. | Two members submit different ranges. One changes a cell while the other selects. Best and selected remain correct across refresh, reentry and DST. |
| 3 · Confirm and RSVP | Deliver eligible suggestions, shortlist, atomic ballots, compatible result, close transaction, outbox and versioned RSVP. | Build cards/detail, editable/frozen vote and plan RSVP against fixtures. Keep legacy pick/send screens functional. | One selected chip cannot start vote; two can. Equal-score, no-vote, late-call, duplicate-close and stale-RSVP tests pass. Both accounts see one confirmed plan, correct counts and truthful review empty state. **Internal core milestone.** |
| 4 · Integrations and publishing | Deliver Google cloud sync, recipient feed, true invites, quiet hours, public reviews, host reads and personal-event moderation. | Build Google connect/sync/disconnect, Apple device calendar settings, Activity, personal publish/preview, organizer detail, profile and social map. | A Google-only cloud calendar change updates overlap. Revocation removes derived answers. Verify event review and publication, push deep links and the 28-day review cutoff. |
| 5 · Community, memories and release | Deliver moderated Community submissions, bucket progress and attendance summaries. | Deliver the Premium visual treatment, Community list/map/detail/share, seasonal discovery/bucket views, shared albums and plan-again. | Verify two ordinary signed-in accounts can use the same Community features through normal navigation and direct links. Exercise every applicable frame and action on the release build and record device evidence. |

**Shipped-build acceptance.** QA records each screen ID, route or trigger, required account or group role, observed result and release-candidate build. Exercise every applicable screen and state. On 4.6 confirm personal publishing, preview, submission and moderation end to end. The future organization verification frame (4171:1063), its posting selector and the open-event-group switch are the explicit exceptions. Test Google sign-in separately from calendar read/write consent, then verify syncing a changed cloud event and handling disconnect/reconnect. Verify Premium badges and identical Community access for every signed-in account, including deep links, publishing and the return path to group planning.

**First mergeable tickets.** Start with these scoped changes using the approved product behavior.

1. **Mobile · optional join.** Modify ProfileSetupScreen, onboarding state and AuthGate arbitration. Reuse JoinScreen and the existing preview/join RPCs. Add returning-account, Skip, invalid-code and pending-link cases. No new membership API is needed to ship Skip.
2. **Design system · card and form primitives.** Add the dense card and 28 pt visual button variants behind shared props, plus date/price/meta formatter tests. Reuse them first on catalog detail and event preview; keep wide touch targets and accessible labels.
3. **Backend · contract fixture and access matrix.** Write round/slot/ballot examples and expected outputs for two members plus an outsider. Land additive tables and RLS before enabling a single new UI write. Verify a retry and a cross-group ID fail safely.
4. **QA · golden planning sequence.** Capture a non-production catalog with one compatible session, one incompatible session and a flexible place. Model no data, partial responses, identical best/selected, alternate-empty, tied votes, no votes and two simultaneous closes. Reuse the same fixtures in pgTAP and mobile tests.

**Parallel ownership.** One engineer owns round migrations and contract fixtures, another owns Home/round routing, a third owns catalog/detail/card primitives, and QA owns deterministic clocks, multiactor fixtures and device evidence. Rotate ownership per slice. Keep one owner for app/src/ui/theme.ts, route registration, migrations per domain and shared DTOs in each merge window. Land additive SQL and compatible reads before enabling the new client. Publish tiny fixture responses early so frontend can proceed without production catalog or Google credentials.

**Migration and rollback.** Introduce contract_version and a feature flag for new rounds. Legacy rows default to v1; their vote rules and finalized outcomes remain immutable. Backfill only deterministic metadata. Create a new round only for an explicit new start. Deploy new RPCs, RLS policies and tests first, then dual-readable app screens, then enable a small cohort. Observe failures by operation/rules version, duplicate-confirm attempts, rejected post-deadline writes, sync age and outbox lag. Disable creation of new v2 rounds on regression; keep reads and recovery for in-flight rounds. Do not backfill public reviews or calendar consent from old private data.

**Verification plan.**

- **Postgres and authorization.** Extend existing pgTAP suites for private rows, tallies, expiry, owner/member/outsider, blocked or removed member, retries with conflicting payloads, transaction rollback and no cross-group FK references. Race deadline job vs organizer close vs ballot write against real Postgres with separate connections. Local PGlite tests complement that concurrency check. [supabase/tests/core_rls.test.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/tests/core_rls.test.sql) [supabase/tests/close_pick.test.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/tests/close_pick.test.sql) [supabase/tests/availability_source.test.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/tests/availability_source.test.sql) [supabase/tests/respond.test.sql](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/tests/respond.test.sql) [supabase/tests/run.mjs](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/tests/run.mjs)
- **Logic and contracts.** Assert whole-window intersection with alternating free members, absent answers, equal-scoring windows and no overlap. Check best=selected vs alternate/empty. Test incompatible activity/time winners, vote ties, zero voters, Maybe counts, and 28-day review cutoff. Replay old pick and plan responses against new adapters. Use fixed dates and synthetic IDs.
- **Component and navigation.** Run app typecheck, lint and Jest. Exercise refresh with cached content, retry retaining input, back from detail keeping shortlist, filter/map parity, accidental card presses vs compact CTA, screen-reader order, long text + keyboard and updated role while sheet is open. Add navigation tests for new/returning accounts, pending links, join/skip and deep-linked confirmed plans. [app/package.json](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/package.json) [app/src/features/discovery/__tests__/maplist.test.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/discovery/__tests__/maplist.test.tsx) [app/src/features/__tests__/tabs.test.tsx](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/app/src/features/__tests__/tabs.test.tsx)
- **Staging and device.** Run pgTAP via the existing supabase/tests package and the existing app checks. Verify migration versions, cron, push delivery, provider callback, writable calendar permission, photo sanitization, deny/revoke, offline recovery and deletion in a designated test environment. Capture device/build, two-account trace, expected vs actual and outstanding scope. Check feed/cache reauthorization after removal. Use licensed catalog data and explicitly published reviews for release readiness. [docs/development-builds.md](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/docs/development-builds.md) [supabase/tests/package.json](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/tests/package.json) [supabase/functions/notify/notify.test.ts](https://github.com/HershSingh1/Social---Social-Impact/blob/d71fbb72024768794a3ed6a196a14a2dbe1596ed/supabase/functions/notify/notify.test.ts)

## Screen register and API mapping

Each linked frame below belongs to page 4169:2. The ticket column points to the acceptance criteria and branch evidence above. “New” denotes a proposed server contract or read model. “Local” and “native” mark interactions that need no new network operation. Variants share the parent screen’s route and its authorized data.

### Onboarding & Access
| Screen and Figma ID | Backlog | Data and action |
|---|---|---|
| [1.1 Welcome · 4223:5138](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5138) | A1 | Welcome / native Google OAuth, exchangeCodeForSession; Google is the sole sign-in path. The two Welcome frames share one route. |
| [1.1 Welcome · 4223:5156](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5156) | A1 | Welcome / native Google OAuth, exchangeCodeForSession; Google is the sole sign-in path. The two Welcome frames share one route. |
| [1.2 Join with Code · 4223:5169](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5169) | A1 | Optional join → preview_group_code then join_group → lobby. Skip → Home. Drop stale preview when input changes. |
| [1.3 Profile Setup · 4223:5216](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5216) | A1 | Profile step → set_profile; inline username_taken; optional photo upload. |
| [1.4 Interests & Budget · 4223:5251](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5251) | A1 | Interests → set_interests and set_profile_defaults for spend; Skip advances without a group membership. |
| [1.5 Calendar · revised · 4208:4707](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4208-4707) | A1 C1 | Onboarding calendar rationale → native request on tap; new Google connector for cloud account. Denied/Open Settings or Continue → final join. |
| [Welcome → Google sign-in · 4191:1599](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4191-1599) | A1 | Welcome / native Google OAuth, exchangeCodeForSession; Google is the sole sign-in path. The two Welcome frames share one route. |
| [Welcome → sign-in failed · 4191:1656](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4191-1656) | A1 | OAuth cancelled/error → stay on Welcome, Retry; no authenticated reads. |
| [Join with code → invalid code · 4191:1701](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4191-1701) | A1 | Optional join → preview_group_code then join_group → lobby. Skip → Home. Drop stale preview when input changes. |
| [Profile setup → username taken · 4191:1804](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4191-1804) | A1 | Profile step → set_profile; inline username_taken; optional photo upload. |
| [Calendar & permissions → pre-prompt · 4191:1909](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4191-1909) | A1 C1 | Onboarding calendar rationale → native request on tap; new Google connector for cloud account. Denied/Open Settings or Continue → final join. |
| [Calendar & permissions → denied · 4191:2051](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4191-2051) | A1 C1 | Onboarding calendar rationale → native request on tap; new Google connector for cloud account. Denied/Open Settings or Continue → final join. |

### Home & Groups
| Screen and Figma ID | Backlog | Data and action |
|---|---|---|
| [2.1 Home · revised · 4208:4869](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4208-4869) | A3 | Home → current useHome/plans hub and group summaries; new round progress, Activity badge and next-action destination. |
| [2.2 New group · 4169:19](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4169-19) | A3 | New group → local name validation, create_group. Show only a code returned by the server. Persist the authorized group photo. |
| [2.3 Group lobby · 4169:193](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4169-193) | A3 A4 | Lobby → groups/group_members/get_profile_cards plus new pending invites; copy/share persistent group code. |
| [2.4 Group Hub · 4223:5309](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5309) | A3 | Group hub → roster, open pick and accessible plans; new round stage projection, group_history for past outings. |
| [Tab bar + → create menu · 4192:1785](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4192-1785) | A3 | Shared local Create sheet → New group or New plan; preserve current tab. |
| [+ → New plan → pick group · 4192:2079](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4192-2079) | A3 | New plan picker → active group memberships, then group-scoped new round route. |
| [New group → photo · 4192:2269](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4192-2269) | A3 | Native camera/library → local preview; attach authorized group image after create. |
| [New group → contacts pre-prompt · 4192:2481](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4192-2481) | A4 | Contacts rationale/native permission; declined → invite code, Settings. No server read for the address book. |
| [New group → contacts denied · 4192:2622](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4192-2622) | A4 | Contacts rationale/native permission; declined → invite code, Settings. No server read for the address book. |
| [New group → name missing · 4192:2755](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4192-2755) | A3 | New group → local name validation, create_group. Show only a code returned by the server. Persist the authorized group photo. |
| [New group → Share code · 4192:2878](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4192-2878) | A3 | Native Share or Clipboard on issued code; display copy receipt. |
| [Lobby → Copy · 4192:3004](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4192-3004) | A3 | Native Share or Clipboard on issued code; display copy receipt. |
| [Lobby → Remind Sam · 4192:3149](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4192-3149) | A4 | New remind_recipients in group-invite context; individual or all_pending; toast reflects returned count or target. |
| [Group menu · member · 4170:167](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4170-167) | A2 | Role-bound local menu; current roster determines presentation, server validates revoke_code/regenerate_code/remove_member/transfer_owner/leave_group. |
| [Group menu · owner · 4170:352](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4170-352) | A2 | Role-bound local menu; current roster determines presentation, server validates revoke_code/regenerate_code/remove_member/transfer_owner/leave_group. |
| [Confirm · Leave group · 4170:538](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4170-538) | A2 | Confirm → leave_group; handle owner_must_transfer and return to valid group list. |
| [Confirm · Remove member · 4170:684](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4170-684) | A2 | Confirm → remove_member; refresh roster, permission-scoped caches and changed denominator. |
| [Transfer ownership · 4170:830](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4170-830) | A2 | Choose active member → transfer_owner; reload menus for both viewers. |
| [Confirm · Revoke code · 4170:995](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4170-995) | A2 | Confirm → revoke_code; regenerate_code provides fresh code and expiry. |
| [Group hub → Ideas · 4192:3259](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4192-3259) | U2 | Group Ideas → group_bucket_list, proposed list_bucket_ideas; Plan preselects idea for 3.1. |
| [Group hub → Memories · 4192:3524](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4192-3524) | M1 | Group Memories → group_history; accessible outing opens its album. |
| [Group hub → stop repeating · 4192:3722](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4192-3722) | U3 | Confirm → set_repeat with cleared rule; refresh upcoming recurrence. |
| [Lobby → Remind all · 4225:10074](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4225-10074) | A4 | New remind_recipients in group-invite context; individual or all_pending; toast reflects returned count or target. |
| [Lobby → Remind Priya · 4225:10157](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4225-10157) | A4 | New remind_recipients in group-invite context; individual or all_pending; toast reflects returned count or target. |

### Planning Flow
| Screen and Figma ID | Backlog | Data and action |
|---|---|---|
| [3.1 New Plan · 4223:5388](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5388) | PLAN-1 | Round entry → group context, local mode form, new start_round. Fixed-time direct plan can reuse send_plan. |
| [New plan · I already have an idea · 4171:1194](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4171-1194) | PLAN-1 | Own idea → local date wheel or date range; new private idea snapshot. Send fixed proposal or start availability collection. |
| [New plan · I already have an idea · Find a time · 4216:5053](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4216-5053) | PLAN-1 | Own idea → local date wheel or date range; new private idea snapshot. Send fixed proposal or start availability collection. |
| [New plan · Pick from saved ideas · 4171:1348](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4171-1348) | PLAN-1 U2 | Read group_bucket_list and personal saves; select one for proposal or several for shortlist. |
| [3.2 Activity Quiz · 4223:5462](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5462) | PLAN-2 | New round quiz query + put_round_quiz; done view reads aggregate completion. |
| [3.3 Mark Availability · 4223:5512](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5512) | PLAN-3 | Read own slots; native prefill with consent; put_round_availability writes manual edit batch. |
| [3.4 Best times · hourly · 4207:4786](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4207-4786) | PLAN-3 | get_round_overlap → grid plus Best/current rows. Local tap previews range; select_round_window commits CTA, then suggestions. |
| [3.5 Group Suggestions · 4223:5632](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5632) | PLAN-4 | list_round_suggestions(window,filters); set_round_shortlist and open_round_vote. Alternate time may return an empty list. |
| [3.6 Vote · revised · 4207:4571](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4207-4571) | PLAN-5 | Load round ballot + own ballot + aggregate tallies; propose_round_time, submit_round_ballot. Submitted → Change vote before cutoff. |
| [Vote closed · Confirmed · 4171:1489](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4171-1489) | PLAN-5 PLAN-6 | Frozen close_round_vote result → read-only Vote cards, then authorized plan_id. |
| [Vote closed · No votes · 4171:1634](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4171-1634) | PLAN-5 | Read outcome no_votes; restart with a new client_key or cancel the unconfirmed round; zero plans created. |
| [3.7 Plan Details & RSVP · 4223:5688](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5688) | PLAN-6 M2 | fetchPlan + experience + list_public_reviews; respond_v2. Who’s going reads the plan-authorized RSVP roster. |
| [New plan → Voting deadline · 4193:2533](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4193-2533) | PLAN-1 U3 | Local deadline/repeat pickers; persist choices at start_round, apply set_repeat after successful confirmation. |
| [New plan → Repeat · 4193:2721](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4193-2721) | PLAN-1 U3 | Local deadline/repeat pickers; persist choices at start_round, apply set_repeat after successful confirmation. |
| [New plan → sending · 4193:2864](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4193-2864) | PLAN-1 | Pending start_round; reuse client_key after lost reply. |
| [Quiz → done · 4193:2987](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4193-2987) | PLAN-2 | New round quiz query + put_round_quiz; done view reads aggregate completion. |
| [Vote → submitted · 4209:4968](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4209-4968) | PLAN-5 | Load round ballot + own ballot + aggregate tallies; propose_round_time, submit_round_ballot. Submitted → Change vote before cutoff. |
| [Vote → Remind · 4209:5113](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4209-5113) | PLAN-5 N1 | New remind_recipients in vote context, restricted to eligible non-submitters; show actual result. |
| [Vote → tie-breaker · 4209:5207](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4209-5207) | PLAN-5 | Local tie explanation from frozen rules version; use same logic at server closure. |
| [Plan → who’s going · 4193:3675](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4193-3675) | PLAN-6 M2 | fetchPlan + experience + list_public_reviews; respond_v2. Who’s going reads the plan-authorized RSVP roster. |
| [Plan → Get tickets · 4193:3886](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4193-3886) | PLAN-6 | Validated booking URL → native Safari. Missing URL shows provider information; no RSVP mutation. |
| [Best times → best time selected · 4228:6695](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4228-6695) | PLAN-3 | get_round_overlap → grid plus Best/current rows. Local tap previews range; select_round_window commits CTA, then suggestions. |
| [Best times → alternate time selected · 4228:6862](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4228-6862) | PLAN-3 | get_round_overlap → grid plus Best/current rows. Local tap previews range; select_round_window commits CTA, then suggestions. |
| [Experience detail · Cap City Comedy · 4229:7065](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4229-7065) | PLAN-4 M2 | Shared experience route → published experience, proposed list_public_reviews; Back retains planning selection. |
| [Experience detail · Farmers market + picnic · 4229:7171](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4229-7171) | PLAN-4 M2 | Shared experience route → published experience, proposed list_public_reviews; Back retains planning selection. |
| [Plan → Share · 4230:6874](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4230-6874) | PLAN-6 | Authorized create_plan_link as appropriate → native Share. Recipient preview_plan_link/join_plan grants plan-only access. |
| [Suggestions → added to vote · 4230:7050](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4230-7050) | PLAN-4 | list_round_suggestions(window,filters); set_round_shortlist and open_round_vote. Alternate time may return an empty list. |
| [Suggestions → alternate time · 4230:7156](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4230-7156) | PLAN-4 | list_round_suggestions(window,filters); set_round_shortlist and open_round_vote. Alternate time may return an empty list. |

### Discover
| Screen and Figma ID | Backlog | Data and action |
|---|---|---|
| [4.1 Discover · revised · 4208:5127](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4208-5127) | D1 | useExperiences with shared search/filter state → Discover, search or see-all. Proposed paged read once catalog outgrows local filtering. |
| [4.2 Filters · 4223:5749](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5749) | D1 | Local filter draft or city picker; Apply updates shared list/map criteria and distance origin. |
| [4.3 Map View · 4223:5823](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5823) | D1 D3 | Published map data → selected pin preview. Proposed group-scoped approximate positions; navigation to detail/send. |
| [4.4 Event detail · 4169:333](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4169-333) | D2 M2 | Published experience + saves; new list_public_reviews, organizer and interest summaries; date/booking fallbacks. |
| [Event detail · Public reviews · 4171:1747](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4171-1747) | D2 M2 | Published experience + saves; new list_public_reviews, organizer and interest summaries; date/booking fallbacks. |
| [Organizer page · 4197:3750](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4197-3750) | D3 D4 | New verified organizer read + upcoming/past approved experiences by organization; public-safe fields. |
| [4.5 Plan This · Send to Group · 4223:6063](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-6063) | D2 | Eligible group picker; proposed plan uses local draft/send_plan; vote option uses add_option or new round selection. Toast after server commit. |
| [4.6 Post an Event · 4223:6111](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-6111) | D4 | Compose/preview → same local draft, submit_listing extension; personal posting. Exclude organization posting and the open-event-group toggle. |
| [Post an event · Submitted · 4171:941](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4171-941) | D4 | Read own submission state. Pending until review_submission approval; edit/resubmit needs_changes. |
| [Verify organization · 4171:1063](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4171-1063) | D4 | Future-only frame tied to organization posting. Excluded from this release. |
| [Discover → location · 4196:2990](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4196-2990) | D1 | Local filter draft or city picker; Apply updates shared list/map criteria and distance origin. |
| [Discover → search results · 4196:3256](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4196-3256) | D1 | useExperiences with shared search/filter state → Discover, search or see-all. Proposed paged read once catalog outgrows local filtering. |
| [Discover → see all · 4196:3424](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4196-3424) | D1 | useExperiences with shared search/filter state → Discover, search or see-all. Proposed paged read once catalog outgrows local filtering. |
| [Discover → seasonal · 4196:3575](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4196-3575) | X2 | Ship the dated collection read with working event cards, details and an empty state. |
| [Map → pin preview · 4196:3726](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4196-3726) | D1 D3 | Published map data → selected pin preview. Proposed group-scoped approximate positions; navigation to detail/send. |
| [Map → group picker · 4196:4148](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4196-4148) | D3 | Group picker reads memberships; new set_group_location after separate opt-in. Group switch clears previous scoped pins. |
| [Event detail → saved · 4196:4495](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4196-4495) | D2 | set_save(desired state); refresh saves/map. Roll back failed optimistic toggle. |
| [Event detail → add to calendar · 4196:4602](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4196-4602) | C1 D2 | Native calendar permission and event copy; persist original record linkage, confirm only after write. |
| [Event detail → directions · 4197:3475](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4197-3475) | D2 | Native Apple Maps with venue coordinates or address; recover when missing. |
| [Event detail → interested · 4197:3581](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4197-3581) | D3 | New interest roster projection with named friends and initials for others; toggle via set_interest. |
| [Plan this → sent · 4197:3919](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4197-3919) | D2 | Eligible group picker; proposed plan uses local draft/send_plan; vote option uses add_option or new round selection. Toast after server commit. |
| [Post an event → preview · 4197:4026](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4197-4026) | D4 | Compose/preview → same local draft, submit_listing extension; personal posting. Exclude organization posting and the open-event-group toggle. |
| [Post an event → location · 4197:4130](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4197-4130) | D4 | Native/place search, date/time wheel, photo source → local event draft; approved uploader for cover. No publish on picker dismissal. |
| [Post an event → date and time · 4197:4333](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4197-4333) | D4 | Native/place search, date/time wheel, photo source → local event draft; approved uploader for cover. No publish on picker dismissal. |
| [Post an event → cover photo · 4197:4431](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4197-4431) | D4 | Native/place search, date/time wheel, photo source → local event draft; approved uploader for cover. No publish on picker dismissal. |
| [Location sharing opt-in · 4171:472](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4171-472) | D3 | Group picker reads memberships; new set_group_location after separate opt-in. Group switch clears previous scoped pins. |

### Activity, Memories & Profile
| Screen and Figma ID | Backlog | Data and action |
|---|---|---|
| [6.1 Activity · 4223:6160](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-6160) | N1 | New list_activity(All/Invites/Reminders), act_on_invite or authorized navigation to vote/plan/album. |
| [6.2 Album · revised · 4208:5370](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4208-5370) | M1 M2 | Read album items, group_history, own feedback and attendance; optional explicit public review command. |
| [6.3 My Profile · 4223:6224](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-6224) | U1 | Own profile + new profile_summary, level thresholds as approved configuration; local levels sheet. |
| [6.4 Bucket List · 4223:6286](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-6286) | U2 | group_bucket_list or personal saves; proposed list_bucket_ideas/set_bucket_idea for Mine/group free-text and progress. |
| [6.5 Calendar & notifications · 4169:491](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4169-491) | C1 | Read provider status, local writable calendars and notification prefs; persist selected write destination or None. |
| [Settings · 4170:1141](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4170-1141) | U1 | Settings → calendar/notifications/profile prefs; signOut or confirm delete_account. Clear private caches and device bindings. |
| [Activity → Invites · 4198:3841](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4198-3841) | N1 | New list_activity(All/Invites/Reminders), act_on_invite or authorized navigation to vote/plan/album. |
| [Activity → Reminders · 4198:4042](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4198-4042) | N1 | New list_activity(All/Invites/Reminders), act_on_invite or authorized navigation to vote/plan/album. |
| [Album → Add photos · 4198:4175](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4198-4175) | M1 | Native photo picker → authenticated album-photo → add_album_item; retry each item with stable key. |
| [Album → uploading · 4198:4374](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4198-4374) | M1 | Native photo picker → authenticated album-photo → add_album_item; retry each item with stable key. |
| [Album → photo viewer · 4198:4490](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4198-4490) | M1 | Authorized private media URL in swipe viewer; native Share on explicit tap. Existing share_album_item changes audience and is a different action. |
| [Album → share photo · 4198:4603](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4198-4603) | M1 | Authorized private media URL in swipe viewer; native Share on explicit tap. Existing share_album_item changes audience and is a different action. |
| [Album → rating saved · 4198:4720](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4198-4720) | M1 M2 | set_feedback for private rating. New publish_review only on explicit opt-in and confirmed public content. |
| [Profile → edit interests · 4209:5305](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4209-5305) | U1 | Fetch own interests; set_interests on Save, disabled under three selected. |
| [Profile → levels · 4199:4317](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4199-4317) | U1 | Own profile + new profile_summary, level thresholds as approved configuration; local levels sheet. |
| [Bucket list → add · 4199:4471](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4199-4471) | U2 | group_bucket_list or personal saves; proposed list_bucket_ideas/set_bucket_idea for Mine/group free-text and progress. |
| [Bucket list · switcher · 4171:1955](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4171-1955) | U2 | group_bucket_list or personal saves; proposed list_bucket_ideas/set_bucket_idea for Mine/group free-text and progress. |
| [Settings → add plans to · 4199:4581](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4199-4581) | C1 | Read provider status, local writable calendars and notification prefs; persist selected write destination or None. |
| [Settings → synced · 4199:4687](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4199-4687) | C1 | New sync_calendar/disconnect_calendar; refresh last-success status. Existing device consent off uses set_calendar_share. |
| [Settings → quiet hours · 4199:4775](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4199-4775) | C1 N1 | New quiet_hours preference for recipient’s local zone; native time wheels then save. |
| [Settings → disconnect calendar · 4199:4912](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4199-4912) | C1 | New sync_calendar/disconnect_calendar; refresh last-success status. Existing device consent off uses set_calendar_share. |
| [Confirm · Delete account · 4170:1299](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4170-1299) | U1 | Settings → calendar/notifications/profile prefs; signOut or confirm delete_account. Clear private caches and device bindings. |

### Discover: Premium Features
| Screen and Figma ID | Backlog | Data and action |
|---|---|---|
| [Discover · Events & places · 4174:900](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4174-900) | X1 | Catalog suggestions and Community list/map share the same access for all signed-in users. Render the Premium visual badge. |
| [Discover · Community · 4174:1178](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4174-1178) | X1 | Catalog suggestions and Community list/map share the same access for all signed-in users. Render the Premium visual badge. |
| [Community experience detail · 4174:1390](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4174-1390) | X1 | All signed-in users: Community detail, reviews and group planning; share form → moderated Community submission. |
| [Share an experience · 4174:1585](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4174-1585) | X1 | All signed-in users: Community detail, reviews and group planning; share form → moderated Community submission. |
| [Upgrade to Premium · 4174:1761](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4174-1761) | X1 | Visual reference for an informational Premium sheet only. Dismiss or continue into Community. Never intercept a feature with a paywall. |

### Shared states
| Screen and Figma ID | Backlog | Data and action |
|---|---|---|
| [Loading · Discover · 4175:1254](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4175-1254) | S1 | Loading Discover vs empty successful Activity query; skeleton or meaningful action by state. |
| [Empty · Activity · 4175:1518](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4175-1518) | S1 | Loading Discover vs empty successful Activity query; skeleton or meaningful action by state. |
| [Error · Home (kept content) · 4175:1742](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4175-1742) | S1 | Failed refresh with cached Home → keep content; group hub with no data → full retry state. Refetch same authorized key. |
| [Error · Group hub (nothing loaded) · 4175:2022](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4175-2022) | S1 | Failed refresh with cached Home → keep content; group hub with no data → full retry state. Refetch same authorized key. |

