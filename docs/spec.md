# Sidequest P0–P2 Specification

Nov 8, 2026 · @Noah · updated Dec 2, 2026 for the Figo build

**This is the build specification for P0, P1 and P2: what each feature does, who can use it, its rules and edge cases, the data behind it, and how it is accepted.** It expands phases P0 to P2 of the [Sidequest Product Spec](https://claude.ai/artifact/5zUQic45hFucMoWdYPRZkN); for these phases, this doc is the source of truth. The app ships under the name Figo; package IDs, deep links and storage keys still say Sidequest.

Team decisions are recorded in `docs/spec-decisions.md` and are written into this spec; decision IDs (D19, N3, C6) appear next to the rules they set. If the two ever disagree, `spec-decisions.md` wins and this spec is corrected. Items marked **Pilot** were the Phase 1b part of P0 (D3).

## Scope

**P0 completes one outing, P1 cuts the coordination work around it, and P2 makes the group come back.** Phases are built in order (D3). The spec's original entry gates (pilot results) no longer apply, and no phase waits on a run on real phones (D13); `needs-device` work still needs a person's device evidence before it is closed.

| Phase | Requirements |
| --- | --- |
| P0: complete a first outing | P0-01 Join by code · P0-02 Accounts · P0-03 Groups and join codes · P0-04 Map and list · P0-05 Filters and starter content · P0-06 Experience detail · P0-07 Saves · P0-08 Group pick · P0-09 Closing and tie-breaker · P0-10 Pick to plan · Planning rounds · P0-11 Draft and review · P0-12 Sending · P0-13 RSVP and plan links · P0-14 Material changes · P0-15 Cancellation and booking · P0-16 Plans hub · P0-17 Home, groups and profile · P0-18 Suggest a listing |
| P1: reduce coordination work | P1-01 Availability · P1-02 Calendar free/busy · P1-03 Add to calendar · P1-04 Push notifications · P1-05 Budget-safe filtering · P1-06 Activity quiz · P1-07 Contact invites · P1-08 Google sign-in (moved into P0-02) |
| P2: group memory | P2-01 Did it happen · P2-02 Shared album · P2-03 Feedback and preferences · P2-04 Plan again and repeating plans · P2-05 Bucket list and seasonal picks · P2-11 Niche spots and personal events |
| P2: revenue (on hold, D3) | P2-06 Partner listings · P2-07 Group offers · P2-08 Sponsored placements · P2-09 Booking referrals · P2-10 Partner portal and billing |

**Design.** New screens follow the frames in [Drafts · Claude](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4169-2) (D18); earlier screens cite their section in the Figma copy (D14, D17), indexed in `docs/figma-frames.md`. A screen with no frame is not built, and a control whose screen does not exist is left out rather than shown as "coming soon" (D11). The bottom bar is Home, Discover, + (the Create sheet), Activity and Profile.

**The demo.** The team designs the demo, its script and its date (D7). Nothing in this spec is staged for it.

**Not in P0–P2:** in-app payments or ticket sales, contact upload, live location, group chat, meeting strangers (F3), learned recommendations, organization posting and open event groups (D24), and any Premium purchase (D25). Those stay in P3–P4 of the product spec. Explicitly published experience reviews are in scope (D24).

## Users and permissions

**Everyone signs in before using the app; there are no guests (D1).** Roles come from actions: member, organizer, owner and invitee. The server checks every permission below; the app hides controls only for convenience.

- **Account holder:** anyone signed in with Google (D19). Nothing, Map included, works signed out. A join code or link opened before sign-in is kept and applied right after sign-in.
- **Member:** has joined a group. Joining a group is optional; a person with no group can still browse, save, use Community and plan once they join one (D19, D25).
- **Organizer:** the person who started a group pick, a planning round or a plan. Each has exactly one.
- **Owner:** the person who created a group, or received ownership.
- **Invitee:** a person on a plan's recipient list, or who joined through its plan link. The organizer is an invitee too.

| Action | Signed in, not a member | Member | Organizer | Owner |
| --- | --- | --- | --- | --- |
| Browse Discover (Map, List, Detail) and Community | Yes | Yes | Yes | Yes |
| Save for me | Yes | Yes | Yes | Yes |
| Save to a group | No | Yes | Yes | Yes |
| Create a group | Yes | Yes | Yes | Yes |
| See members, join code, saved ideas | No | Yes | Yes | Yes |
| Revoke or regenerate the join code; remove members; transfer ownership | No | No | No | Yes |
| Start a planning round or group pick | No | Yes | Yes | Yes |
| Answer a round's quiz and availability; vote | No | Yes, if part of the round | Yes | Yes, if part of the round |
| Close a vote early, override a pick's winner, cancel | No | No | Their own | No (unless organizer) |
| Start, send, edit or cancel a plan | No | Yes, own plans only | Their own plan | No (unless organizer) |
| See a plan | Only if invited | Only if invited | Yes | Only if invited |
| RSVP | If invited | If invited | Always Going on send; can't decline own plan | If invited |
| Create or revoke a plan link | No | No | Their own plan | No |
| Suggest a listing, add a local spot, publish an event | Yes | Yes | Yes | Yes |

**Group membership never grants access to a plan.** Joining a group after a plan was sent does not add you to it; the organizer must add you, or share the plan link.

## P0: Accounts and groups

### P0-01 Join by code

- **Who:** any signed-in person holding a valid group code, group link or plan link (D1).
- **Flow:**
  1. Enter the 6-character code on the Join screen ([1.2 Join with Code](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5169)), or open a link (`sidequest://join/SQ7K2M`; universal links in P1).
  2. See a preview: group name and owner for a group code; for a plan link, activity, inviter, group name, time, price and booking need.
  3. Tap Join group (or Join plan). The app opens the group (or the plan).
- **Signed out:** a code or link opened before sign-in is kept, and the join is applied right after sign-in.
- **Rules:** codes are case-insensitive and use the alphabet A–Z and 2–9 without 0, O, 1 or I. The preview never shows the member list, other people's answers or private notes. Opening a link alone never adds anyone. The join screen has no name field: the person already has a name from profile setup (F4).
- **Edge cases:** wrong code shows "That code doesn't match a group" and keeps what was typed; expired or revoked shows "This code has expired. Ask for a new one."; already a member opens the group without a second join.
- **Data:** `preview_group_code(code)`, `join_group(code)`; plan links in P0-13.
- **Done when:** a second phone joins by code and appears in the member list within 5 seconds. Five wrong codes in a minute from one account show "Too many tries, wait a minute."

### P0-02 Accounts

- **Who:** everyone, before anything else works (D1).
- **Method:** Continue with Google is the only sign-in method (D19, which supersedes the email code and Apple in D2 and D10). Cancelling or failing Google sign-in returns to the welcome screen with a way to retry, and a pending invite link survives it.
- **Legacy accounts:** accounts created with the retired email code are inventoried before production auth settings change, then moved to Google in a verified way that keeps their memberships and history. The email-code entry is removed and its old routes are guarded.
- **App Store:** before submission the owner confirms whether Apple guideline 4.8 (an equivalent login option) applies to Figo.
- **Profile:** onboarding follows the Figma frames (F1): full name (stored as `display_name`), username (unique), age and city, then "What are you into?" interests and typical spend (F2, N6), then Calendar & Permissions, where every path works when the person skips or denies (F8). Only the city is shared with groups. Avatar optional, cropped square and re-encoded to JPEG of at most 1024 px before upload to the `avatars` bucket (G14).
- **Optional join:** onboarding ends with an optional Join with code step; skipping it lands on Home.
- **Account deletion:** Settings → Delete account removes the profile, saves, votes and RSVPs, and hands each owned group to its longest-standing member (or archives it if nobody else is in it) (G8). Sent plans they organized are cancelled with the reason "Organizer deleted their account". A local spot they added stays, with its author cleared (N14).
- **Done when:** a new and a returning Google account both reach Home; cancelling sign-in and retrying works; a join link opened while signed out joins the group right after sign-in.

### P0-03 Groups and join codes

- **Who:** any signed-in person creates a group; the creator is the owner.
- **Create:** name 1–50 characters. The group starts with the owner as its only member and one active join code.
- **Join code:** one active code per group, valid 14 days. The owner can Copy, Share (system share sheet with "Join {group} on Sidequest with code {code}"), Revoke or Regenerate. Revoking stops new joins right away and never removes existing members.
- **Members:** listed with avatar, name and Owner badge. Members can leave; the owner must transfer ownership first (or the group is archived if they are the only member). The owner can remove a member; a removed member can't rejoin until the owner taps Allow back.
- **Leaving or removal** ends access to the roster, saved ideas and open picks. Plan invitations already received stay unless the plan's organizer removes the person.
- **Limits:** up to 30 members per group; a person can be in up to 20 active groups (G13).
- **Data:** `groups`, `group_members` (`role`, `joined_at`, `removed_at`, `blocked`), `join_codes`. `create_group(client_key, name)` returns the group and its code; retrying with the same key returns the same group (G13). The owner's Removed list can see people they removed until they are allowed back (G16).
- **Done when:** a revoked code fails on a new phone while existing members keep access; a removed member's phone shows "You're no longer in this group" and can't rejoin with the old or new code until allowed back.

## P0: Discovery

### P0-04 Map and list

- **Who:** every signed-in person. Map and List live under the Discover tab.
- **Behavior:** Map and List show the same result set, search text, filters, area and selected experience; switching keeps all of them and scrolls the list to the selected item. Tapping a pin selects it and shows a preview card (image, name, category and area, price label, timing, Booking required tag); tapping the card opens Detail.
- **Context chips:** Explore Austin (whole catalog), My saves, and one chip per group the person belongs to (that group's saved ideas).
- **Community (D25):** every signed-in user can browse the Community list and map, open details, plan with their group and share experiences. Premium appears only as a visual label; entering Community goes straight to the feature, with no purchase, subscription or restore flow. [Upgrade to Premium](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4174-1761) may appear as dismissible information.
- **Search this area (Pilot):** panning the map shows a "Search this area" button instead of reloading; tapping it limits results to the visible map. A chip "In this area" clears it.
- **Location:** asked for only when the person taps the locate button. If denied, the person picks a city by hand, the map opens centered there (downtown Austin by default) and everything else still works.
- **Search box:** matches experience name, area and category; results update after 300 ms of no typing.
- **Done when:** with location denied, a person can search, filter, switch Map to List and back, and the same experience stays selected.

### P0-05 Filters and starter content

- **Filters:** Activity (one category: Art and walks, Make something, Outdoors, Food and drink, Games and trivia, Music and film, Active), Price (Any, Free, Under $25, Under $50, as chips), Date (Any, This weekend, Next weekend, Pick a date) in Pilot (F6).
- **Price rules:** an experience matches a price cap if its known maximum price is at or under the cap. Unknown prices don't match a cap unless "Include unknown prices" is on (default on). Estimated prices use the top of their range.
- **Date rules:** fixed-session experiences match if a session falls on that date; flexible experiences match if their hours include that day, read from the day names in `hours_text` (G17); unknown timing never matches a date. A weekend is Saturday and Sunday in Austin time.
- **Starter content:** at least 100 team-written Austin experiences, spread across all seven categories. Each has a named source and a "checked on" date.
- **Empty results:** "Nothing matches here" with Clear filters.
- **Done when:** Under $25 with unknown prices off hides every unknown-price experience; turning the toggle on brings them back with a "Price unknown" label.

### P0-06 Experience detail

- **Shows:** image (or a category placeholder), category, name, description (up to 2,000 characters), duration, location and meeting point, price with its label, timing, source with checked-on date, booking notice.
- **Price labels:** Exact ("$38 per person"), Estimated ("About $5 to $9"), Free, Unknown ("Price unknown. Check the source."). Currency is always USD in P0.
- **Timing:** Fixed sessions listed as chips ("Sat 10:00 AM") with "Plans must use one of these sessions"; flexible hours as text with "Pick any time within these hours"; unknown as "Hours unknown".
- **Booking:** if required, "Booking required. Going here does not reserve a spot." plus a link to the provider; otherwise "No booking needed".
- **Actions:** Plan this (primary; sends the experience to one of the person's groups), Save.
- **Removed listing:** "This listing was removed"; existing plans keep their snapshot.
- **Done when:** every catalog row renders all fields without empty labels; a booking-required experience shows the notice and provider link.

### P0-07 Saves (Pilot)

- **Who:** every signed-in person; group saves need membership.
- **Behavior:** the Save sheet offers "Save for me" (private, under My saves) and "Save to {group}" for each group. Each is a toggle; the sheet confirms the destination with a short message.
- **Group library:** holds each experience once and shows who saved it. Removing your save removes only your contribution; the item stays while anyone else's save remains. Leaving a group removes your contributions there.
- **Privacy:** personal saves are never visible to anyone else. "Saved by 2 in Saturday crew" counts only saves the viewer can see.
- **Data:** `saves` (`experience_id`, `user_id`, `group_id` null for personal); unique per (experience, user, group). `set_save(experience_id, group_id, saved)` sets the state, so a retry gives the same result (R1).
- **Done when:** saving to two groups and removing one leaves the other intact; a personal save never appears in any group library.

## P0: Group pick and planning rounds

### P0-08 Group pick

New plans start a planning round (below). The group pick stays for picks that already exist and for callers that still use it; its rules are unchanged.

- **Who:** any member starts a pick and becomes its organizer. Every current member votes, and so does anyone who joins while it is open.
- **Create:**
  1. From Detail tap Add to group pick, or start one from a group.
  2. Choose the group (if the person has more than one).
  3. Add 2–5 options. Each option is an experience with an optional proposed start time; two options may be the same experience at different times.
  4. Optionally star one option (used only to break ties).
  5. Choose a deadline: 6, 12, 24 (default) or 48 hours, or a custom time from 1 hour to 7 days ahead.
  6. Tap Open voting.
- **Limits:** one open pick per group at a time. Starting another shows "Saturday crew already has an open pick" with a link to it.
- **Voting:** each option has Yes, Maybe and No buttons; tapping one sets that vote, tapping it again clears it. Votes can change until the pick closes. Each option shows a bar and counts (Yes, Maybe, No) and its points; the header shows time left and "5 of 6 voted". A member counts as voted once they have voted on every option.
- **Adding an option while open:** the organizer can add options up to 5; members who already voted see "New option" and the pick shows them as not fully voted again.
- **Live updates:** other people's votes appear within 2 seconds without refreshing.
- **Visibility:** members see totals and who has voted, not who voted what (C1). The tie-breaker rule is shown on the pick from the start.
- **Where it appears:** Activity under Open votes (with "Vote needed" until you've voted), and on Group detail.
- **Done when:** a vote on one phone shows on the others within 2 seconds; a seventh member who joins mid-pick can vote; a second pick for the same group is blocked.

### P0-09 Closing and tie-breaker

- **Closes when:** the deadline passes (server job, every minute) or the organizer taps Close now and confirms. Closing happens once, on the server; votes sent after it fail with "Voting closed".
- **Scoring:** Yes = 2, Maybe = 1, No or no vote = 0. Highest total wins.
- **Ties, in order:** fewer No votes; then the starred option; then the option added first.
- **No votes at all:** the pick closes with no winner and the organizer chooses an option.
- **Result screen:** winner highlighted, options in final order with their counts, and one sentence naming the rule that decided it, such as "Tied at 8 points. Sketch and stroll wins with fewer No votes (1 vs 2)."
- **Cancel:** the organizer can cancel an open or closed pick before it becomes a plan; members see "Maya cancelled this pick."
- **Done when:** the worked example closes the same way on every phone: Sketch and stroll (3 Yes, 2 Maybe, 1 No = 8) beats Clay and conversation (4 Yes, 2 No = 8) on fewer No votes, and Barton Springs swim (5) is third.

### P0-10 From pick to plan

- **Plan this:** after closing, the organizer taps Plan this on the result. A plan draft (P0-11) opens with the winner's experience and proposed time, and every current member selected as a recipient.
- **Override (Pilot):** the organizer may pick another option instead. The group sees "Maya chose Clay and conversation instead of the vote winner, Sketch and stroll."
- **States:** Open → Closed → Planned, or Cancelled from Open or Closed. A pick that is Planned links to its plan.
- **Done when:** Plan this opens a draft with the right experience, time and recipients, and the pick then shows "Planned" with a link to the plan.

### Planning rounds

A planning round turns "let's do something" into one confirmed plan: the group answers a quiz for this outing, marks when they're free, picks a time window, shortlists activities that fit it, and votes. Frames: [3.1 to 3.7 in Drafts · Claude](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4169-2), including [Best times](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4228-6695), [3.6 Vote · revised](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4207-4571) and [3.7 Plan Details & RSVP](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-5688).

- **Who:** any member starts a round (New plan on the Create sheet) and becomes its organizer. The organizer selects the window, shortlists and opens the vote. The round's members are the group's members when it starts; people removed or blocked later drop out at once, and people who join later take part from the next round.
- **Start:** title (1–80 characters), optional description (up to 500), a date range of up to 14 days in the outing's time zone, a window length (1 to 12 hours, whole hours; 4 by default), a collection deadline and a separate vote deadline, and the activities to start from. Modes: quiz (1 to 10 activities that members answer Yes, Maybe or No on, then availability), find a time (at most one activity; availability only), and fixed (a known activity and time that skips the quiz and availability; not built yet). A group has at most one active round. Unsent forms stay on the phone; `start_round(client_key, …)` with the same key returns the same round.
- **Quiz (D20):** each outing has its own quiz: Yes, Maybe or No on the round's activities. Answers are private. Changing a round answer never changes the person's general interests (P1-06). The quiz finishes when the person completes it or at the collection deadline.
- **Availability (D20):** each member marks hourly cells from 10 AM to 10 PM across the date range. An unmarked cell is unknown, never free; a submitted all-busy grid still counts as an answer. Answers given by hand win over calendar-derived ones (P1-02).
- **Best times (D20):** for each candidate window the server counts the members who are free for every hour of it; busy and unknown count as not free. Equal counts go to the earliest start. Below the grid, Best stays first and the current selection stays second, even when they are the same window. If nobody has marked time there is no Best; if answers exist but nobody overlaps, the screen says so and offers to change the window. Selecting a window is a separate step from the computed Best, and using it is checked against the latest answers first.
- **Suggestions and shortlist:** suggestions are published activities whose sessions or hours fit the selected window, ranked on the server from the group's shared signals. A budget filter applies only when at least 3 members opted in with a cap (P1-05), and no screen reveals whose cap it was. Changing the selected window changes the suggestions. The organizer shortlists 2 to 5 activities.
- **Vote (D21):** the organizer opens voting, which freezes the shortlist and time candidates. Each member approves any number of activities and chooses one time; a ballot must have at least one of each, and a time must fit at least one approved activity. Submitting again replaces the ballot. While the vote is open, any member can propose another time that fits the round and at least one activity. Everyone sees totals and who has voted; individual ballots stay private.
- **Close (D21, D22):** at the vote deadline or when the organizer closes it, the activity with the most approvals wins, then its most-voted compatible time. Ties go to the earliest compatible start, then to the order the options were added. An activity never wins a time it can't run at (a Friday-only show never wins a Saturday slot). A valid winning pair creates one plan with its revision and RSVPs in the same transaction, even if two closes happen at once; zero ballots create no plan, and the round ends as No votes. The result records the rule and counts that decided it. If anything fails, nothing is confirmed.
- **States:** Collecting → Shortlisting → Voting → Confirmed, or No votes, or Cancelled. A restart is a new round.
- **Data:** `planning_rounds`, `round_members`, `round_activities`, `round_quiz_answers`, `round_slots`, `round_availability`, `round_windows`, `round_shortlist`, `round_time_candidates`, `round_time_pairs`, `round_ballots`, `round_ballot_activities`. Functions under Data model.
- **Done when:** with Ana free only at 2 PM and Ben only at 3 PM, a two-hour window shows 0 free; the vote picks the most-approved activity and its most-voted compatible time; two simultaneous closes make one plan; a round with no ballots makes none.

## P0: Plans

### P0-11 Draft and review

- **Who:** any member. A draft starts from Plan this (P0-10), from Plan this on Detail, or from Plan again (P2-04). A planning round creates its plan directly when it closes.
- **Fields:** group; recipients (members, preselected, each can be unticked; the organizer alone is allowed and shows "No other invitees yet"); date; start and end time; meeting point (1–200 characters, prefilled from the experience); note (up to 500 characters, optional).
- **Time rules:** start must be in the future and end after start. Fixed-session experiences show their listed sessions; any time can be sent (G6). Flexible experiences must fit their known hours; if hours are unknown, show "Hours unverified" and allow it. Times show in the viewer's own time zone, and the time picker names the scheduling city (D23).
- **Unknown facts (Pilot):** if price or booking is unknown, Send requires ticking "I understand the price/booking is unconfirmed" (G15).
- **Review:** one summary card with What, When, Where, Who, Cost and Booking, then Send invitation.
- **Draft saving:** drafts are kept on the phone with their request ID and labeled "Saved on this phone"; they don't sync to other phones, and only the organizer sees them (Plans hub → Drafts). Send needs a connection.
- **Done when:** a past time, an end before start, or a time outside a fixed session can't be sent, each with its own message under the field.

### P0-12 Sending

- **Behavior:** Send (or a round closing) creates exactly one plan in state Sent, revision 1. The organizer is Going; every other recipient is Awaiting reply. The plan appears in each recipient's Plans hub under Needs your response.
- **Reliability:** the app generates a request ID when the draft is created and sends it with Send. A retry with the same ID returns the existing plan. While sending, the button shows a spinner and can't be tapped again. Success ("Invitations sent") shows only after the server confirms; a failure keeps the draft and shows Retry.
- **Meaning of "sent":** the plan is in recipients' Plans hubs. It says nothing about whether anyone read it.
- **Done when:** cutting the network mid-send and retrying creates one plan and one invitation per person (test T04).

### P0-13 RSVP and plan links

- **Answers:** invitees tap Going or Can't go. Plans made by a planning round also offer Maybe, so Yes, Maybe, No and No reply are four distinct answers (D22). Answers can change until the start time; after that, they are locked.
- **Failure:** if saving an answer fails, the previous answer stays and the button offers Retry. A pending answer never shows as saved.
- **Counts:** Going, Maybe (round plans), Awaiting reply, Can't go, Needs reconfirmation, organizer included. They always add up to the number of invitees. People who opened a link but didn't join are never counted.
- **Adding invitees after send (Pilot):** the organizer can add group members; each starts Awaiting reply. Removing an invitee ends their access and drops them from the counts.
- **Plan links (Pilot):** the organizer can create one link per plan. The preview shows activity, inviter, group, time, price and booking need, but no attendee list or notes. Tapping Join plan makes the signed-in person an invitee of this plan only, not a group member; a link opened while signed out is applied after sign-in (D1). Links expire at the plan's end time; the organizer can revoke one, which stops new joins but keeps people who already joined.
- **Data:** `respond(plan_id, revision, status)` for Going and Can't go; `respond_v2(plan_id, revision, status)` also takes Maybe on round plans.
- **Done when:** counts reconcile through the worked example (1/5/0/0 → 3/3/0/0 → 3/2/1/0 → 1/2/1/2 → 2/2/1/1 → 2/2/2/0 for Going/Awaiting/Can't go/Reconfirm), and opening a plan link twice adds the person once.

### P0-14 Material changes

- **Material (new revision):** date, start or end time, meeting point, fixed session, or a newly required booking (including unknown to required). The venue comes from the catalog and can't be edited on a plan: a different place is a different activity, so the organizer cancels and starts a new plan (C7).
- **Minor (same revision):** note text, spelling fixes, any price change (higher, lower, or unknown to known), and a removed booking requirement. Invitees see an "Updated" label and a "was $30, now $38" notice for a price change; nobody's answer changes (C6).
- **Catalog changes** reach plans through a server job (`apply_listing_changes`), by the same rules.
- **Before saving a material edit,** the organizer sees the changed fields and "2 Going invitees will need to reconfirm."
- **After saving:** every Going invitee except the organizer, and every Maybe on a round plan, becomes Needs reconfirmation (D22). Awaiting reply and Can't go stay as they are. Invitees see a banner with old and new values and Still going / Can't go buttons. Several edits in a row only need confirmation of the latest.
- **Stale answers:** each answer carries the revision it was given against. If it isn't the current revision, the server rejects it, and the app reloads the plan and asks again.
- **Done when:** after a time change no one but the organizer shows as Going until they reconfirm; an answer sent from a screen opened before the change is rejected.

### P0-15 Cancellation and booking

- **Cancel (Pilot):** the organizer taps Cancel plan, picks a reason (Weather, Not enough people, Venue closed, Other with text) and confirms. The plan stays visible to invitees with "Maya cancelled this plan: {reason}"; RSVPs and edits are disabled. Start a new plan from it creates a fresh draft with no answers carried over.
- **Cancellation wins:** an RSVP or edit that arrives at the same moment as a cancellation fails, and the plan stays cancelled.
- **Booking notice:** on Detail, Review and Plan whenever booking is required: "Booking required. Going here does not reserve a spot." with the provider link. The app never records or implies a ticket or reservation.
- **Unavailable session:** if the catalog marks the plan's session unavailable, the plan shows a warning to the organizer with Change session (a material edit) or Cancel; the group is never moved silently.

### Plan and RSVP states

| Event | Plan | Organizer | Other invitees |
| --- | --- | --- | --- |
| Send, or a round closes with a winner | Draft → Sent | Going | Awaiting reply |
| Invitee answers | No change | No change | Going or Can't go; Maybe on round plans |
| Joins by plan link or is added | No change | No change | New invitee, Awaiting reply |
| Material edit | New revision | Stays Going | Going and Maybe → Needs reconfirmation; others unchanged |
| Minor edit | Same revision | No change | No change; "Updated" label |
| Reconfirm | No change | No change | Going or Can't go on the latest revision |
| Start time passes | No change | Answers locked | Answers locked |
| Cancel | Sent → Cancelled | Answers locked | Answers locked |

Upcoming, In progress and Past are computed from the clock and not stored. Past means the end time passed, not that anyone attended (that comes in P2-01).

## P0: Plans hub, Home and listings

### P0-16 Plans hub

- **Where:** the Activity tab. Until the activity feed ([6.1 Activity](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-6160)) lands, Activity lists what waits on the person.
- **Sections, in order:** Needs your response (Needs reconfirmation first, then Awaiting reply, each by start time); Open votes ("Vote needed" first); Upcoming (by start time, cancelled ones stay in place with a Cancelled label until their original end time); Drafts (organizer only, saved on this phone, C2); Past (collapsed, newest first, last 90 days).
- **Each row:** date block, activity, time range, group, and the viewer's status tag. A plan appears in exactly one section.
- **Badge:** the Activity tab shows the count of Needs your response plus votes the viewer hasn't cast.
- **Empty:** "No plans yet" with Find something to do (opens Discover).
- **Done when:** after a material edit, the plan moves from Upcoming to Needs your response on every Going invitee's phone without a refresh.

### P0-17 Home, groups and profile

- **Home:** the person's groups, each with name, joined-member count, up to four avatars, and its next item ("Sketch and stroll, Sat Nov 14", "Vote open, closes Mon 9:12 AM" or "No plan yet"), plus Create group and Join with code. A person with no group sees those two actions first.
- **Group lobby and detail:** members (P0-03), join code (owner controls), saved ideas (P0-07), the open round or pick, and only the plans the viewer is invited to ("Plans you weren't invited to stay hidden").
- **Profile (Pilot):** name, avatar, optional usual budget (a per-person dollar amount) and transport preference (Walk, Bike, Transit, Drive, Need a ride). Both are private and shown only on the person's own profile; the price filter does not start from them, and they are never shown to others or copied into a plan (C5).
- **Done when:** a member added after a plan was sent sees the group but not that plan.

### P0-18 Suggest a listing (Pilot)

- **Who:** any signed-in person, from the Create sheet (+).
- **Form:** name (1–100), description (20–2,000), location or meeting point, timing (Fixed sessions with session list, or Flexible hours with hours text), duration, price status (Exact or Estimated with amount, Free, Unknown), source link (must start with http:// or https://), optional image (JPEG, PNG or WebP up to 10 MB). Errors show under each field and nothing typed is lost.
- **States:** Pending review → Approved, Needs changes (with reason) or Rejected (with reason). Needs changes can be edited and resubmitted. Editing an approved listing creates a new pending version while the current one stays live.
- **Review queue:** a restricted view for admins: anyone listed in `private.reviewers`. For now the developers are the reviewers (D12, D15). Checks: in Austin, usable location and timing, honest price label, working source link, not a duplicate, permission to use the image. Duplicates are merged into the existing listing.
- **Report outdated info:** a link on Detail records the issue and the listing version, and replies "Thanks, a reviewer will check it"; no promised response time.
- **Done when:** a submission with three errors keeps all typed text; an approved submission appears on the map; resubmitting the same draft twice creates one submission.

## P1: Availability and calendar

### P1-01 Availability

- **In planning rounds:** members mark hourly cells, and free means free for the whole window (D20). See Planning rounds.
- **On a group pick:** the organizer turns availability on when creating a pick whose options are times (same experience, 2–5 start times); `create_pick` takes `availability` as its last parameter and the pick stores `availability_enabled` (N2). Under each time option, members tap Free or Busy; tapping again clears it. The pick shows "4 free, 1 busy, 1 not answered" per option. Members who share a calendar with the group (P1-02) see their own answer prefilled and can change it.
- **Rules:** availability is separate from votes and RSVPs and never changes either. The pick's tie-breaker ignores it. Members see counts only; no screen names who is busy (N1).
- **Data:** `availability` (`option_id`, `user_id`, `status` free or busy, `source` manual or calendar, `updated_at`), readable only by its owner; `availability_tallies` (`option_id`, `free`, `busy`) is what members read and Realtime publishes (N1). `set_availability(option_id, status, source)` upserts and `null` clears; a calendar write never overwrites an answer given by hand (N13).
- **Done when:** marking Busy on one phone updates the count on others within 2 seconds, and the winner is still decided only by votes.

### P1-02 Calendar free/busy

- **Who:** account holders, opt-in, per group.
- **Device calendar:** Settings → Calendar → Allow calendar access. The app reads the phone's calendars (Apple, plus any Google or Outlook account synced to the phone) on the device. The person picks which calendars count and which groups get their answers. Apple Calendar stays a device integration (D19).
- **Google Calendar sync (D25):** a person can also connect Google Calendar directly. Only free/busy access is asked for at first; permission to write events is asked only when they choose Google as the destination for Add to calendar. A broken connection shows as needing to reconnect.
- **What is read:** only whether an event overlaps a proposed time. Titles, attendees, locations and notes are never read into Sidequest, stored or sent.
- **What others see:** counts only, the same as manual answers (N1). A calendar answer is an ordinary `availability` row with `source = 'calendar'` (N3); people with no answer are "not answered". A partly connected group never shows as "everyone free".
- **Consent:** `calendar_shares (user_id, group_id)` records the per-group opt-in; `set_calendar_share(group_id, enabled)` with `enabled = false` deletes that person's calendar-derived answers in the group (N3). A calendar write without a share is refused with `calendar_share_off` (N13).
- **Revoke:** turning it off stops checks, clears shared answers from every view and leaves plans untouched.
- **Done when:** with calendar access denied, every flow still works with manual Free/Busy; a revoked calendar's answers disappear from other phones within one refresh.

### P1-03 Add to calendar

- **Who:** any invitee of a sent plan.
- **Behavior:** Add to calendar writes an event (title, time, meeting point, a link back to the plan) to a calendar the person picks. It is a one-time copy labeled as such.
- **Changes:** after a material edit or cancellation, the plan shows "Your calendar has the old time. Update it?" and Update replaces that event (the app stores the event ID on the phone only).
- **Rules:** adding to a calendar never sets an RSVP.
- **Done when:** after a time change, Update moves the existing calendar event instead of adding a second one.

## P1: Notifications, budget, interests and invites

### P1-04 Push notifications

- **Who:** anyone who allowed notifications; the app asks after the person's first join or send, never at launch (AGENTS.md rule 6).
- **Sent for:**

| Event | Who gets it | Text example |
| --- | --- | --- |
| Plan sent to you | Invitees except organizer | "Maya invited you: Sketch and stroll, Sat 2:00 PM" |
| Pick opened | Group members except organizer | "Vote: What should we do this weekend? Closes Mon 9:12 AM" |
| Pick closes in 1 hour | Members who haven't fully voted | "1 hour left to vote in Saturday crew" |
| Pick result | Group members | "Sketch and stroll won the vote" |
| Material change | Going invitees | "Time changed to 3:00 PM. Still going?" |
| Cancellation | Invitees | "Maya cancelled Sketch and stroll" |
| Organizer nudge | Chosen invitees still Awaiting reply | "Maya is waiting on your answer" |

- **Rules:** tapping a notification opens that plan or pick. The same event never notifies twice. A reminder is dropped if the person already answered or the plan was cancelled. The organizer can nudge each person at most once per 24 hours. Settings has one switch per type. Everything still appears in the Plans hub if notifications are off.
- **Data (N4):** `register_push_token(token, platform)`, `remove_push_token(token)`, `set_notification_pref(kind, enabled)`, `nudge(plan_id, user_ids)`. Triggers write one `notification_log` row per (event, user), which is unique, so the same event never notifies twice; the `notify` Edge Function only sends rows and marks them sent. Quiet hours and "everyone's free" alerts are not in P1.
- **Done when:** after Jordan answers, his scheduled reminder is not delivered; turning off "Pick results" stops only those.

### P1-05 Budget-safe filtering

- **Who:** account holders may set a private cap per outing (Profile → Budget, a dollar amount per person) and opt in to its use in group filters (`profiles.budget_opt_in`, off by default; N5).
- **Behavior:** when building a group pick, a "Fits everyone's budget" filter hides experiences priced above the lowest cap among members who set one and opted in. Unknown prices stay visible with a "Price unknown" label.
- **Privacy:** nobody sees anyone's cap, the lowest cap, or an average. The filter only appears when at least 3 opted-in members have set a cap. `group_budget_hidden(group_id, experience_ids)` returns the ids to hide, or `null` below that floor, and never an amount. Accepted risk: with exactly 3 opted-in members, someone who knows two caps can work out the third (N5).
- **Done when:** with caps of $20, $40 and $60 set, a $25 experience is hidden and a $15 one shown, and no screen or API response reveals "$20".

### P1-06 Activity quiz

- **Who:** account holders. The first run is onboarding's "What are you into?" (Figma 1.4); the quiz is the same answers, offered again from Profile (N6).
- **Behavior:** one card per activity category; tap Yes, Maybe or No. Answers become the person's interests. The categories are the 17 chips on the onboarding frame.
- **Use:** sorts the person's own Explore list (matching categories first) and labels them "Matches your interests". Nothing is shared with the group: "4 of 6 friends have finished" and group suggestions are not built (N6).
- **Planning rounds:** each outing has its own quiz (D20), stored per round. Answering it never changes the interests here.
- **Data:** `interests (user_id, category, answer)`; `set_interests(answers jsonb)` replaces all of a person's rows (N6). Typical spend from onboarding goes to `profiles.budget_cap` with `budget_opt_in` left off.
- **Done when:** skipping the quiz changes nothing; retaking it replaces the old answers.

### P1-07 Contact invites

- **Behavior:** Invite from contacts opens the phone's contact picker; the person picks individuals, sees a preview of the message (group code or plan link) and sends it through the share sheet or Messages.
- **Rules:** contacts are never uploaded or stored. Denying contact permission leaves Copy and Share fully working. No group is created automatically.
- **Done when:** with contact permission denied, inviting by code still works with no dead end.

### P1-08 Google sign-in

Moved into P0-02 (D2), and Google is now the only sign-in method (D19). Nothing is left to build here.

## P2: Group memory

Built after P1 (D3).

### P2-01 Did it happen?

- **Who:** the organizer reports the outing; each invitee reports themselves.
- **Behavior:** 2 hours after a plan's end time, the organizer sees "Did Sketch and stroll happen?" with Happened, Didn't happen, Not sure. Invitees who were Going see "Did you go?" with Yes, No, Skip. Both can change their answer later from the plan.
- **Rules:** a Going RSVP never counts as attendance. Silence is never counted as Yes or No. Cancelled plans are kept in history but excluded from outing counts. Changing to Didn't happen removes it from the counts.
- **Group history:** Group detail shows Past outings with labels "Planned", "Maya says it happened" and "You went". Members read it through `group_history(group_id)`, which returns activity name, date, whether the organizer says it happened and whether the viewer went, and never invitee names or notes (N7).
- **Data:** `outing_reports` (`plan_id`, `organizer_status`, `reported_at`), `attendance` (`plan_id`, `user_id`, `attended` yes/no, `updated_at`).
- **Done when:** a plan with 4 Going and no reports shows 0 attended; correcting Happened to Didn't happen lowers the group's outing count by one.

### P2-02 Shared album

- **Who:** invitees who said they went.
- **Behavior:** each past plan has Photos and notes. Upload up to 20 photos per person per plan (JPEG, PNG, HEIC, WebP, up to 15 MB each) and a note up to 500 characters. The upload sheet names the audience first: "Visible to the 4 people on this plan". Sharing to the whole group is a separate button with "Current and future group members will see this".
- **Privacy:** location data is stripped from every photo on the phone before upload and again on the server: every photo goes through the `album-photo` Edge Function, which re-encodes it without metadata (N12). Direct uploads are refused. No face tagging. Albums are never public; public experience reviews are a separate feature (D24).
- **Control:** people can delete their own photos and notes at any time, even after leaving the group; deletion removes them from every Sidequest view. Members can report a photo, which hides it for the reporter and queues it for review.
- **Failures:** a failed upload stays as a draft with Retry and never shows as posted.
- **Data:** `album_items` (`plan_id`, `user_id`, `kind` photo or note, `storage_path`, `audience` plan or group, `note`, `reported_count`), `album_reports (item_id, user_id)`; files in the private `album` bucket with access matching `audience`. Functions: `add_album_item(client_key, plan_id, kind, storage_path, note)`, `delete_album_item(id)`, `report_album_item(id)`, `share_album_item(id)` (plan to group, one way) (N8).
- **Done when:** someone who wasn't on the plan can't open a plan-audience photo by URL; a deleted photo disappears from every phone within one refresh.

### P2-03 Feedback and preferences

- **Feedback:** after reporting they went, each person can rate the outing Would do again, Maybe, or Not for me, with optional tags (Too pricey, Too far, Great for groups, Bad timing) and a short reason. It is private unless they tap Share with group.
- **Group summary:** shows only shared feedback ("3 of 4 who shared would do again"), through `feedback_summary(plan_id)`; never an average that includes people who didn't share (N7).
- **Preferences:** Profile lets people set interests (from P1-06), preferred days and times, and accessibility needs. All private, all editable or removable. There is no separate budget comfort range; the one budget is `profiles.budget_cap` (C5).
- **Data:** `feedback` (`plan_id`, `user_id`, `rating`, `tags`, `reason`, `shared`), `preferences` (per user).
- **Done when:** unshared feedback never appears in any group view or API response for other members.

### P2-04 Plan again and repeating plans

- **Plan again:** on a past plan, creates a new draft with the same experience and the same recipients selected for the organizer to review. Price, hours and sessions are re-read from the current catalog and any change is shown. No RSVP, vote, booking or attendance carries over. A removed experience offers three similar ones in its place.
- **Repeating plans:** the organizer can set Repeat: weekly, every 2 weeks or monthly on a plan (`set_repeat(plan_id, rule)`). Seven days before the next date the organizer gets a "time to plan again" notification; tapping it builds the draft on the phone, the same way Plan again does. Nothing is sent automatically (N9).
- **Done when:** Plan again on a plan whose price rose shows "Price changed from $30 to $38" before sending.

### P2-05 Bucket list and seasonal picks

- **Bucket list:** each group gets a Bucket list tab next to Saved ideas: experiences members mark "Want to do someday", ordered by how many members added them. Any item can start a round or plan. Free-text items and progress counts are not built. Data: `bucket_items (group_id, experience_id, user_id)`, `set_bucket_item(experience_id, group_id, wanted)` (N10).
- **Seasonal picks:** a team-curated collection on Discover ("Fall in Austin", "Holiday lights") with a curator name, date range and review date. Experiences out of season or with no upcoming sessions are hidden. Data: `collections (id, name, curator_name, starts_on, ends_on, review_on)` and `collection_items (collection_id, experience_id)`, readable only between `starts_on` and `ends_on`; admins maintain them directly for now, with no curator screen (N10).
- **Done when:** a seasonal collection disappears from Discover after its end date without a code change.

### P2-11 Niche spots

Added Nov 16 (D8, N11, N14); personal events added Dec 2 (D24).

- **Who:** any signed-in person, from the Create sheet (+).
- **Local spot:** a lesser-known local place that a person adds themselves. It uses the P0-18 form, review queue and states, marked as a local spot (`submit_listing(client_key, payload, kind)` with `kind = 'local_spot'`).
- **Personal event (D24):** a person publishes their own event with [4.6 Post an Event](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4223-6111), with a preview and moderation before anything is public, and gets a public [organizer page](https://www.figma.com/design/2kbelG2zUMSgjLrSy0YLUF?node-id=4197-3750). There is no "Posting as" organization selector, no organization verification and no open-event-group switch.
- **After approval:** it appears on Discover like any other experience, with a "Local spot" label and "Added by {name}". A Local spots filter shows only these.
- **Control:** anyone can report it (P0-18 Report outdated info). The author can edit it (a new pending version) or ask for it to be removed (`request_local_spot_removal`); a reviewer removes it (`remove_local_spot`), which keeps the row as removed so plans that point at it keep their history (N14).
- **Rules:** free to add and to view. Never a paid placement. A photo needs the author's confirmation that they may share it (`"photo_confirmed": true` in the payload, N14). When the author deletes their account the spot stays, with its author cleared.
- **Data:** `submissions.kind` (`listing` or `local_spot`); `experiences.origin` (`catalog` or `local_spot`) and `experiences.added_by`; `local_spot_removal_requests`.
- **Done when:** an approved local spot shows on the map with its label and author; a rejected one never appears; the Local spots filter hides every catalog row.

## P2: Revenue

**On hold (D3): nothing in this section is built now.** Figo's Premium is a visual label only, every signed-in user gets Community, and there is no purchase, subscription, entitlement, pricing or restore flow (D25). The rest of this section is kept for when revenue work restarts.

**Sidequest earns from local businesses that want groups to come to them, not from users.** Every group plan is a booking of 3–8 people, which is what venues pay for. The app stays free for users, never sells personal data, and never processes ticket or venue payments. Prices below are proposals to test with venues, not decisions.

| Stream | Who pays | How it earns | Proposed price |
| --- | --- | --- | --- |
| P2-06 Partner listings | Venues and activity hosts | Monthly subscription for a managed listing and group stats | $49/month; first 2 months free for the first 15 Austin partners |
| P2-07 Group offers | Included for partners | Drives partner sign-ups and renewals | Included in the listing |
| P2-08 Sponsored placements | Partners | Flat fee per week for a labeled slot | $25/week per category slot |
| P2-09 Booking referrals | Booking providers with affiliate programs | Commission on bookings that start from Sidequest | Provider's published rate |
| P2-10 Partner portal and billing | (Enables the above) | Self-serve sign-up and payment | Card processing fees only |

**Rules for every revenue feature:**

- Paid items are always labeled ("Partner", "Offer", "Sponsored") in words, on every screen they appear.
- The person's filters (activity, price, date, area) apply before any paid item is shown. A sponsored item that doesn't match the filters isn't shown.
- Paid status never affects group pick scoring, the tie-breaker or a plan's details.
- Targeting uses only the visible context (category, area, date filter). Budgets, calendars, feedback, attendance and private saves are never used to *target* paid items or shared *per person*. Aggregates of at least 10 people are allowed, and so is hiding a sponsored card from someone who already saved that experience (C4).
- Partners see aggregate numbers only, and only when at least 10 people are counted; never names or profiles.
- Booking stays on the provider's site. Sidequest never takes payment from users.

### P2-06 Partner listings

- **Who:** a venue or activity host whose experience is already in the catalog (or passes review via P0-18) and signs up in the partner portal (P2-10).
- **What they get:** a Partner badge on their experiences; up to 10 photos; editable sessions and hours (reviewed changes go live after a team check, within 1 business day); a booking link; group offers (P2-07); and monthly stats: views, saves, picks it appeared in, plans made, and reported outings (P2-01).
- **What doesn't change:** partners can't edit price labels to hide costs, remove the booking notice or delete user-shared photos. Partner experiences appear in normal results by the same rules as everyone else; there's no ranking boost.
- **Ending:** if billing lapses for 14 days, the badge, offers and extra photos turn off; the basic listing stays.
- **Data:** `partners` (`id`, `name`, `contact_email`, `status` trial, active, past\_due, cancelled), `partner_experiences` (`partner_id`, `experience_id`), `partner_stats_monthly`.
- **Done when:** a partner edits a session time in the portal, a reviewer approves it, and the change appears on Detail; a lapsed partner's badge disappears automatically.

### P2-07 Group offers

- **What:** a partner creates an offer for groups, such as "Groups of 4+: 15% off" or "Free appetizer for 5+". Each offer has a title, terms (up to 300 characters), minimum group size, valid days and times, an end date and an optional monthly cap.
- **Where users see it:** an Offer tag on Map, List and Detail; on the plan when the plan's Going count meets the minimum, the plan shows the offer and a 6-character redemption code the organizer shows at the venue.
- **Redemption:** Sidequest doesn't process payment or discounts. The venue marks a code Redeemed in the portal (or the code is shown and that's it, if the partner prefers). Each plan gets one code per offer.
- **Rules:** an offer never changes the experience's listed price label. Expired or capped offers disappear automatically. Offers are never shown on cancelled plans.
- **Data:** `offers` (`partner_id`, `experience_id`, `title`, `terms`, `min_group`, `valid_rules`, `ends_at`, `monthly_cap`), `offer_codes` (`offer_id`, `plan_id`, `code`, `redeemed_at`).
- **Done when:** a plan with 3 Going for a "4+" offer shows "1 more Going unlocks this offer"; at 4 Going the code appears; a second plan gets a different code.

### P2-08 Sponsored placements

- **What:** a partner buys a weekly slot for one category in Austin (for example Make something). Their experience appears as one card labeled "Sponsored" in that category's results.
- **Placement rules:** at most one sponsored card per screen of results, never first on Map, never inside a group pick, a plan, the Plans hub or a seasonal collection. It must match the person's current filters, and it is hidden from someone who has already saved, planned or dismissed it.
- **Controls:** "Why am I seeing this?" explains "Sponsored by Eastside Clay Co-op for Make something this week"; Hide this hides it for 30 days.
- **Inventory:** one slot per category per week, sold first-come in the portal, so there are at most 7 sponsored experiences at once.
- **Data:** `sponsorships` (`partner_id`, `experience_id`, `category`, `week_start`, `status`), `sponsor_impressions` and `sponsor_clicks` (counts per day, no user IDs stored with them).
- **Done when:** with the price filter at Under $25, a $38 sponsored experience doesn't appear; hiding one keeps it hidden for 30 days on that account.

### P2-09 Booking referrals

- **What:** when an experience's booking provider runs an affiliate or referral program, the Book link carries Sidequest's referral ID, and Sidequest earns that provider's commission on completed bookings.
- **Disclosure:** every referral link shows "Sidequest may earn a commission if you book" beside the button, and the same line is in the Terms.
- **Rules:** the referral version of a link must go to the same page and price as the plain link. Referral status never changes which experiences are shown or their order. Clicks are counted per experience per day without user IDs.
- **Data:** `experiences.booking_url_referral`, `referral_programs` (provider, terms link, rate), `referral_clicks_daily`.
- **Done when:** every booking-required experience with a known program shows the disclosure, and the link opens the provider's own page.

### P2-10 Partner portal and billing

- **What:** a small web app for partners, separate from the phone app, using the same Supabase project with its own partner login (email code).
- **Pages:** Sign up (business name, contact, which catalog experiences are theirs, verified by the team before activation); Listing (photos, sessions, booking link; edits go to review); Offers (create, pause, see codes and redemptions); Sponsorship (buy available weeks); Stats (monthly numbers from P2-06); Billing.
- **Billing:** card payments through Stripe Checkout for the monthly subscription and sponsorship weeks; invoices and cancellation through Stripe's customer portal. Partners pay on the web, not in the phone app. A webhook updates `partners.status` when payments succeed or fail.
- **Team admin view:** approve partners, review listing edits and offers, see revenue by stream and refund or pause any paid item.
- **Done when:** a test partner signs up, pays with a Stripe test card, gets the Partner badge on their experience, and loses it when the subscription is cancelled.

### Revenue measures

| Measure | Definition |
| --- | --- |
| Monthly recurring revenue | Sum of active partner subscriptions |
| Paying partners | Partners in status active at month end |
| Partner retention | Partners active this month who were active 3 months ago |
| Plans at partner venues | Sent plans whose experience belongs to an active partner |
| Offer redemptions | Codes marked redeemed per month |
| Sponsored click-through | Clicks divided by impressions, per slot |
| Referral clicks | Book taps on referral links per month |
| Guardrails | Hide-this rate on sponsored cards, reports of misleading offers, any drop in first-plan activation after revenue features launch |

## Rules for every screen

- **States:** every screen that loads data has Loading (skeleton), Empty (what's missing and one action), Error (what failed, Try again keeps what was on screen) and Ready. Expired links, revoked access, closed picks and cancelled plans each have their own message and next step.
- **Forms:** errors appear under the field in words that say how to fix them; typed values are never cleared by an error. A slow action shows progress and can't be tapped twice.
- **Text limits:** display name 1–60; group name 1–50; experience name 1–100; meeting point 1–200; plan note 500; description 2,000; feedback reason 280; offer terms 300. Leading and trailing spaces are trimmed. Prices are zero or more, in USD; a range needs max ≥ min.
- **Time:** store every time as UTC plus the outing's time zone. Show each person the time in their own zone, and name the scheduling city in the time picker (D23): a 6 PM Austin outing in December shows as 7 PM in New York. Reject local times that don't exist on daylight-saving change days instead of shifting them.
- **Retries:** every write that creates something (send, vote, RSVP, submission, offer code, payment webhook) carries a request ID so repeating it never creates a duplicate.
- **Permissions are server-side:** row-level security plus server functions decide every read and write. Hiding a button is never the only protection.
- **Device permissions:** location, notifications, calendar, contacts and photos are each asked for only at the moment they're used, and every flow has a path that works when they're denied.
- **Accessibility:** tap targets at least 44 × 44 pt; works at 200% text size; screen reader labels on every control; status always in words, never color alone; everything on the map is also in the list.
- **Analytics (PostHog from P1; event log table in P0):** experience\_viewed, pick\_created, vote\_cast, pick\_closed, plan\_drafted, plan\_sent, invite\_viewed, rsvp\_saved, plan\_edited (material or minor), plan\_cancelled, outing\_reported, offer\_shown, offer\_redeemed, sponsored\_shown, sponsored\_clicked, referral\_clicked. Never log notes, contacts, calendar contents, budgets, photos or raw invite codes.

## Data model and server functions

**These tables and functions are the contract between the app and the backend; change them only with the whole team.** Stack: Supabase (Postgres, row-level security, Realtime, pg\_cron) and an Expo app; no separate server. Every write goes through a database function so access checks and state rules live in one place.

### Tables

| Table | Key columns | Phase |
| --- | --- | --- |
| `profiles` | `id` (auth user ID), `display_name` (null until first set), `username` (unique), `city`, `age`, `avatar_path`, `budget_cap`, `budget_opt_in` (N5), `transport` | P0 |
| `groups` | `id`, `name`, `owner_id`, `archived_at`, `client_key` (unique) | P0 |
| `group_members` | `group_id`, `user_id`, `role` (owner, member), `joined_at`, `removed_at`, `blocked`; unique (group, user) | P0 |
| `join_codes` | `code` (6 chars, no 0/O/1/I), `group_id`, `expires_at`, `revoked_at` | P0 |
| `experiences` | `id`, `name`, `category`, `description`, `lat`, `lng`, `area`, `image_url`, `address`, `provider_name`, `price_kind`, `price_min`, `price_max`, `timing_kind`, `sessions` (JSON), `hours_text`, `duration_min`, `meeting_point`, `booking_required` (null = unknown, G15), `booking_url`, `booking_url_referral`, `source`, `checked_on`, `status`, `version`, `origin` (catalog, local\_spot), `added_by` | P0 (referral and local spots P2) |
| `saves` | `experience_id`, `user_id`, `group_id` (null = personal); unique (experience, user, group) | P0 |
| `picks` | `id`, `group_id`, `organizer_id`, `client_key` (unique), `title`, `created_at`, `closed_at`, `deadline`, `starred_option_id`, `state` (open, closed, planned, cancelled), `winner_option_id`, `tie_rule`, `override_option_id`, `availability_enabled` (N2) | P0 |
| `pick_options` | `id`, `pick_id`, `experience_id`, `proposed_start`, `position` | P0 |
| `votes` | `option_id`, `user_id`, `value` (yes, maybe, no); unique (option, user) | P0 |
| `option_tallies` | `option_id` (primary key), `yes`, `maybe`, `no`; server-maintained counts | P0 |
| `pick_voter_status` | `pick_id`, `user_id`, `complete`; unique (pick, user), server-maintained | P0 |
| `join_attempts` | `user_id` (primary key), `window_start`, `attempts`, `blocked_until`; server-only counters, no raw codes | P0 |
| `plans` | `id`, `group_id`, `organizer_id`, `experience_id`, `pick_id`, `state` (draft, sent, cancelled), `current_revision`, `client_key` (unique), `cancel_reason`, `experience_name`, `experience_category` (snapshots), `updated_at`, `repeat_rule` | P0 (repeat P2) |
| `plan_revisions` | `plan_id`, `revision`, `start_at`, `end_at` (UTC), `time_zone`, `meeting_point`, `note`, `price_snapshot`, `booking_required` (null = unknown); unique (plan, revision) | P0 |
| `rsvps` | `plan_id`, `user_id`, `status` (going, maybe, cant\_go, awaiting, needs\_reconfirm; maybe only on plans from a planning round, D22), `revision`, `removed_at`; unique (plan, user) | P0 |
| `plan_links` | `token`, `plan_id`, `expires_at`, `revoked_at` | P0 |
| `events` | `id`, `user_id`, `name`, `props` (JSON), `created_at`; insert-only, written through `log_event` | P0 |
| `submissions` | `id`, `author_id`, `experience_id` (for edits), `kind` (listing, local\_spot), `payload` (JSON), `state`, `reason`, `reviewer_id`, `client_key` | P0 (kind P2) |
| `listing_reports` | `experience_id`, `version`, `user_id`, `issue`, `created_at` | P0 |
| `availability` | `option_id`, `user_id`, `status` (free, busy), `source` (manual, calendar), `updated_at`; readable only by its owner | P1 |
| `availability_tallies` | `option_id`, `free`, `busy`; server-maintained counts (N1) | P1 |
| `calendar_shares` | `user_id`, `group_id`; one row per opt-in (N3) | P1 |
| `push_tokens`, `notification_prefs`, `notification_log` | device token per user; on/off per type; one row per sent notification (for de-duplication) | P1 |
| `interests` | `user_id`, `category`, `answer` (yes, maybe, no) | P0 (Phase 1b, N6) |
| `planning_rounds` | `id`, `group_id`, `organizer_id`, `mode` (quiz, find\_time, fixed), `title`, `description`, `start_date`, `end_date`, `time_zone`, `duration_min`, `collect_by`, `vote_by`, `stage` (collecting, shortlisting, voting, confirmed, no\_votes, cancelled), `version`, `selected_start_at`, `selected_end_at`, `plan_id`, `client_key`; at most one active per group | P0 (Figo) |
| `round_members`, `round_activities`, `round_quiz_answers` | who was in the group at start; the round's activities; private per-round Yes/Maybe/No | P0 (Figo) |
| `round_slots`, `round_availability`, `round_windows` | hourly cells; private Free/Busy (no row means unknown); selected windows | P0 (Figo) |
| `round_shortlist`, `round_time_candidates`, `round_time_pairs`, `round_ballots`, `round_ballot_activities` | the frozen shortlist and times; which activity fits which time; one ballot per member with its approved activities and one time | P0 (Figo) |
| `outing_reports`, `attendance` | organizer's Happened / Didn't / Not sure; each person's Yes / No | P2 |
| `album_items`, `album_reports` | `plan_id`, `user_id`, `kind` (photo, note), `storage_path`, `audience` (plan, group), `note`, `reported_count`; one report per (item, user) (N8) | P2 |
| `feedback`, `preferences`, `bucket_items` | rating, tags, shared flag; private preferences; group bucket list (`group_id`, `experience_id`, `user_id`) | P2 |
| `collections`, `collection_items` | seasonal picks with curator, date range and review date; readable between `starts_on` and `ends_on` (N10) | P2 |
| `local_spot_removal_requests` | an author's ask to remove their spot; readable by the author and reviewers (N14) | P2 |
| `partners`, `partner_experiences`, `partner_stats_monthly` | business, contact, Stripe customer ID, `status` (trial, active, past\_due, cancelled); monthly counts for partners | P2 |
| `offers`, `offer_codes` | offer terms and limits; one code per plan per offer, `redeemed_at` | P2 |
| `sponsorships`, `sponsor_impressions`, `sponsor_clicks`, `referral_programs`, `referral_clicks_daily`, `sponsor_hides` | weekly slots; daily counts without user IDs; referral provider, terms link and rate; per-user hides for 30 days | P2 |

### Functions

| Function | Does | Rules it enforces | Phase |
| --- | --- | --- | --- |
| `create_group(client_key, name)`, `preview_group_code(code)`, `join_group(code)`, `regenerate_code(group_id)`, `remove_member(group_id, user_id)`, `transfer_owner(group_id, user_id)` | Group lifecycle | Signed in for create, at most 20 active groups, same key returns the same group (G13); owner for the rest; codes valid, not revoked or expired; blocked users can't join | P0 |
| `revoke_code(group_id)`, `leave_group(group_id)`, `allow_back(group_id, user_id)` | Turns off the active code; leaves a group; lets a removed member rejoin | Owner for revoke and allow back; a member can leave once the owner has transferred ownership, or the group is archived if they are the only member; revoking never removes existing members | P0 |
| `set_save(experience_id, group_id, saved)` | Sets one save on or off | Signed in; member of the group for group saves; repeating it gives the same result (R1) | P0 |
| `create_pick(group_id, options, deadline, starred, client_key, availability)`, `add_option(pick_id, …)` | Opens a pick | Member; `client_key` required and `starred` passed as `null` for no star (R1); 2–5 options; one open pick per group; deadline 1 h to 7 days | P0 |
| `cast_vote(option_id, value)` | Upserts or clears one vote | Member; pick open | P0 |
| `close_pick(pick_id)`, `close_due_picks()` | Scores, stores winner and `tie_rule` | Organizer or cron; runs once. Order: score desc, No asc, starred first, position asc | P0 |
| `send_plan(client_key, …, acknowledged)` | Plan, revision 1, RSVPs | Same key returns the same plan; organizer Going, others Awaiting reply; unknown price or booking needs `acknowledged` (G15) | P0 |
| `respond(plan_id, revision, status)`, `respond_v2(plan_id, revision, status)` | Sets caller's RSVP | Invitee; plan Sent; before start; revision current, else `stale_revision`; `respond_v2` also takes `maybe` on round plans (D22) | P0 |
| `edit_plan(plan_id, changes)` | Minor edit or new revision | Organizer; material fields create a revision and flip Going (and Maybe on round plans) to Needs reconfirmation; returns that count | P0 |
| `apply_listing_changes()` | Carries catalog price and booking changes into plans | Server job; newly required booking is material, every other price or booking change is minor (C6) | P0 |
| `cancel_plan(plan_id, reason)` | Cancels | Organizer; wins over concurrent RSVPs | P0 |
| `add_invitees`, `create_plan_link`, `join_plan(token)` | Invitees after send | Organizer for add and link; token valid; joining twice does nothing | P0 |
| `submit_listing(client_key, payload, kind)`, `review_submission(id, decision, reason)` | Suggestions, local spots and review | Signed in; `kind` defaults to `listing`; reviewers (`private.reviewers`) for decisions | P0 (kind P2) |
| `start_round(client_key, group_id, mode, title, description, experience_ids, start_date, end_date, duration_min, time_zone, collect_by, vote_by, …)` | Starts a planning round | Member; one active round per group; same key returns the same round | P0 (Figo) |
| `put_round_quiz`, `put_round_availability`, `get_round_overlap` | Private round answers; free-for-the-whole-window counts and Best | Round member; answers readable only by their owner | P0 (Figo) |
| `select_round_window`, `list_round_suggestions`, `set_round_shortlist`, `open_round_vote` | Commits the window, suggests activities that fit it, shortlists 2–5 and freezes them for the vote | Organizer for select, shortlist and open; checks the round's version | P0 (Figo) |
| `propose_round_time`, `submit_round_ballot`, `get_round_vote`, `close_round_vote` | Extra times, ballots, tallies and the close | Round member for proposals and ballots; organizer or the deadline for close; close creates one plan or none (D21, D22) | P0 (Figo) |
| `set_availability(option_id, status, source)`, `set_calendar_share(group_id, enabled)` | Free/busy per option; per-group calendar opt-in | Member; `calendar` source needs a share (N3, N13); a calendar answer never overwrites a manual one; only free/busy leaves the phone | P1 |
| `register_push_token`, `remove_push_token`, `set_notification_pref`, `nudge(plan_id, user_ids)` | Push setup and organizer nudges | Self; nudge once per person per 24 hours (N4) | P1 |
| `group_budget_hidden(group_id, experience_ids)`, `set_interests(answers)` | Budget filter; interests | Member; returns ids or `null` below 3 opted-in caps, never an amount (N5); self for interests (N6) | P1 |
| `notify(event)` (Edge Function) | Push via Expo | De-duplicates via `notification_log`; respects prefs | P1 |
| `report_outing`, `report_attendance`, `add_album_item`, `delete_album_item`, `report_album_item`, `share_album_item`, `set_feedback` | Group memory | Organizer for outing; self for the rest; attended = yes for album; photos go through the `album-photo` Edge Function (N8, N12) | P2 |
| `group_history(group_id)`, `feedback_summary(plan_id)` | Group-level history and shared feedback | Member; totals only, never invitee names, notes or unshared feedback (N7) | P2 |
| `set_repeat(plan_id, rule)`, `set_bucket_item(experience_id, group_id, wanted)` | Repeating plans; bucket list | Organizer for repeat (N9); member for bucket list (N10) | P2 |
| `request_local_spot_removal(experience_id)`, `remove_local_spot(experience_id)` | Local spot removal | Author asks; reviewer removes and the row stays as removed (N14) | P2 |
| `issue_offer_code(plan_id, offer_id)`, `redeem_code(code)` | Offers | Going count ≥ minimum; offer active; partner for redeem | P2 |
| `stripe_webhook` (Edge Function) | Updates partner and sponsorship status | Verifies Stripe signature; idempotent on event ID | P2 |

**Realtime subscriptions:** `group_members`, `picks`, `pick_options`, `option_tallies`, `pick_voter_status`, `plans`, `plan_revisions`, `rsvps`, `availability_tallies`. Clients invalidate queries and refetch under RLS. Raw `votes`, `availability` and round answers and ballots are never published; only each person can read their own rows (C1, G9, N1).

**Row-level security in one line each:** members read their group, its picks, aggregate tallies and voter completion; voters read only their own votes; invitees read their plans, revisions and RSVPs; nobody writes tables directly, only through the functions above; `experiences` publishes catalog rows to signed-in accounts only (D1); profile rows are self-only because budget and transport are private. Roster RPCs must return only display name/avatar projections. Plans are visible only to the organizer or active invitees, never through group membership. Partners (P2) read only their own partner, offer and sponsorship rows and aggregated stats; they can never read users, groups, plans or RSVPs.

## Core path acceptance

**The core path is done when the steps below pass in order on three iPhones (iOS only, D9), with no app restart and no manual database edits.** The team designs the demo itself (D7); this is the check the build has to pass, not a script.

| Step | What happens | Passes when | Spec |
| --- | --- | --- | --- |
| 1 | Maya signs in with Google and creates "Saturday crew" | Group exists; a 6-character join code is shown | P0-02, P0-03 |
| 2 | Jordan and Sam sign in with Google on their own phones and join with the code | Both appear in Maya's member list within 5 seconds | P0-01, P0-03 |
| 3 | Maya starts a planning round for next weekend | All three see the round; each answers the quiz | Planning rounds |
| 4 | All three mark their availability | Best times shows the window the most people are free for in full, on every phone | Planning rounds, P1-01 |
| 5 | Maya uses the selected window, shortlists three activities and opens the vote | Suggestions fit the window; the vote shows three activities and the time candidates | Planning rounds |
| 6 | All three vote; Maya closes the vote | Every phone shows the same winning activity and time and the rule that decided it; exactly one plan exists, with Maya Going and two Awaiting reply | Planning rounds, P0-12 |
| 7 | Jordan taps Going, Sam taps Maybe | Counts read 2 Going, 1 Maybe, 0 Awaiting on all phones | P0-13 |
| 8 | Maya moves the start time 1 hour later | Jordan and Sam become Needs reconfirmation and see the old and new time; Jordan taps Going again | P0-14 |

**Two reliability checks run as well:** sending a plan or closing a vote with the network cut and retrying creates exactly one plan (T04), and the whole path works with location and calendar permission denied (T01).

## Open questions

- [ ] **App Store sign-in:** confirm whether Apple guideline 4.8 requires an equivalent login option for Figo before App Store submission (D19).
- [ ] **Legacy email accounts:** inventory accounts created with the retired email code and verify their move to Google before production auth settings change (D19).
- [ ] **Brand:** the app shows Figo while package IDs, deep links and storage keys say Sidequest; changing them needs a separate decision.
- [ ] **Legal before P2-02, P2-11 and personal events ship:** Terms of Service, Privacy Policy and a content policy for photos, published events and reviews.
- [ ] **Revenue (on hold, D3):** partner pricing ($49/month listing, $25/week sponsorship), which booking providers run referral programs, whether partners paying on the web is allowed under App Store rules, FTC disclosures, and who reviews partner edits and how fast. None of this is needed until revenue work restarts.
- [ ] **Product spec update:** the product spec places sponsored placements in P4 and partner content in P3; this spec puts them in P2 (on hold). Update the product spec to match once the team agrees.
