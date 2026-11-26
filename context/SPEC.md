# Social OS — build specification

This is the working specification for the application. The operational source of
truth is the Manual and the other documents mirrored in this folder; **where this
spec and [`the-manual.md`](the-manual.md) disagree, the Manual wins.**

Written 2026-08-23. Amended whenever the spec changes — this file, not a chat
log, is where the specification lives.

---

## 1. What this is

The Social Chair runs roughly six major events a year in the chapter house. The role currently runs on a 50-page Google Doc, four Docs
of tables, a Google Form, a response spreadsheet, and a Messenger group chat. Everything is manual and everything is re-derived from
scratch each event.

This app centralises all of it and automates every task that is not a subjective
judgment call. The Social Chair should be deciding themes, pricing, and who works
which post. The app does everything else.

It must survive handover to future Social Chairs, so it is deployed publicly
rather than run off one person's laptop.

## 2. Scope boundaries

These are hard. The first draft of this spec got all three wrong.

- **Single chapter, permanently.** the chapter. No multi-tenancy, no chapter
  creation, no chapter switching, no `chapterId` column. If another chapter ever
  needs this, that is a future migration, not a present requirement.
- **Brothers do not have accounts and never sign in.** `Brother` is a roster
  record used for assignment and attribution only. No availability, no
  self-service, no per-brother notifications. Information reaches brothers
  through the Messenger export, not the app.
- **One to three user accounts, ever.** Build the auth accordingly. No org
  charts, no permission matrices.

What changes year to year is the academic year and the Social Chair. That is
what `Term` is for.

### Non-goals

- No multi-tenancy, chapter model, or chapter switching
- No brother accounts, availability, or self-service
- No payment processing — e-transfers stay outside the app
- No Messenger, Instagram, or Snapchat API integration
- No public-facing guest signup form — Google Forms stays the intake; the app
  ingests its output
- No walk-in forecasting — walk-ins never appear in form data; projections are
  guest-list only and must be labelled that way
- No native mobile app — a responsive PWA is enough
- **No door QR scanner.** The external ticketing system owns scanning. This app
  exports the approved list to it and ingests check-ins back.
- No editing of the source documents. The Google Doc is the editing medium; the
  app is a read-only mirror of it.

## 3. Stack

- Next.js 16, App Router, TypeScript, React Server Components where sensible
- Tailwind CSS v4 + shadcn/ui idiom (Radix primitives + cva), restyled per the
  design system below, never left at defaults
- Postgres on Neon — project **Social OS**, AWS **us-east-1**, Postgres 18, free
  tier. Colocated with Vercel's default `iad1` function region because the
  function-to-database round trip dominates latency.
- Drizzle ORM, migrations checked into the repo
- Auth.js (NextAuth v5), Google OAuth only
- Vercel for deployment — project **Social OS**, the owning chair's personal team
- Zod for all input validation
- date-fns for date maths
- Framer Motion for transitions
- lucide-react for icons
- `@vercel/analytics` for **page views and web vitals only**

### Analytics privacy constraint

Vercel Web Analytics may only ever track **page views and web vitals**. This app
holds real guest names and email addresses.

**No route may put a guest identifier in a URL.** Guest ids, names, and emails
stay in request bodies and server components, never in a path segment or query
string, because the path is what gets reported. Any future screen that needs to
address a single guest does so through a route that identifies the *event*, with
the guest selected in component state — or, if a per-guest URL becomes genuinely
necessary, the analytics route must be masked before that screen ships. Custom
events and any form of user identification are out of scope.

## 4. Access control

- `Brother` is a roster record. ~30-40 rows, no login, never authenticates.
  Assignments, invite attribution, and checklist attribution all point at
  `Brother` via a dropdown. Brothers are **global**, not term-scoped: `gradClass`
  plus `active` is enough to know who was around when.
- **Never hard-delete a Brother.** `Assignment` and `Guest.invitedBy` reference
  brothers, so deletion would destroy historical rosters and the inviter
  leaderboard. Deactivate instead: `active = false`, hidden from assignment
  pickers and new-event flows, still fully visible in past terms and analytics.
- `User` is an operator account. Google OAuth restricted to an `AllowedEmail`
  list. A `User` may optionally link to a `Brother`.
- Two roles only: `ADMIN` (full read/write, the current Social Chair) and
  `VIEWER` (read-only, past chairs and anyone granted access during handover).
- First allowed user to sign in becomes `ADMIN` and seeds `Settings` and the
  first `Term`. `BOOTSTRAP_ADMIN_EMAIL` admits that first operator before the
  allowlist has rows.
- Everything is scoped to the active `Term`. A term selector in the header allows
  viewing past years read-only.

### Access requests

An unrecognised Google account used to hit a wall, which meant every new operator
had to be added out of band by whoever still had access. **That does not survive a
handover where the outgoing chair has already graduated.**

```
AccessRequest  id, email (unique), name, googleSub, pictureUrl, note,
                 status(PENDING|APPROVED|DENIED), requestedAt,
                 decidedByUserId, decidedAt, decisionNote,
                 tokenHash, tokenExpiresAt
RateLimit      key (pk), windowStart, count
```

- **No `User` row is created for a requester.** One to three operator accounts,
  ever, is a hard rule; admitting strangers into the operators table to hold a
  pending flag would break it. The sign-in still fails — everything Google
  returned lives on the request, and a session exists only after approval.
- **The request screen is reached with a capability token**, hashed and expiring
  in thirty minutes. The requester has no session, so the screen needs some
  handle; a token is one that keeps their name and email out of the URL.
- **Approving writes the `AllowedEmail` row** at the chosen role, and reactivates
  a previously revoked operator. The request row is the audit trail, not the
  permission.
- **A denial is remembered.** Signing in again shows the decision rather than
  filing a fresh request, so "denied" does not mean "denied until they retry".
- **A revoked operator is not a newcomer** and is never offered this path.
- **Rate limited by email and by address**, because this is the first surface in
  the app reachable by anyone with a Google account. Fixed window, one atomic
  statement, and it **fails open**: a limiter that takes sign-in down when the
  database hiccups is worse than one that occasionally admits a retry.
- **A pending or denied requester sees only this screen** — no navigation, no app
  data, and nothing about the chapter. A stranger learns that a door exists.

**Notification is in-app only**, and that is a decision rather than a shortcut.
Email would need a provider, an API key, a seventh external account on the
handover checklist, and — the real blocker — a sender domain the chapter does not
own, so mail would go out from a provider subdomain and land in spam. It also
fixes nothing in the failure case that matters: if the last admin has graduated,
email to that dead address helps nobody. That is what the handover checklist is
for. Revisit only if a request is ever actually missed.

## 5. Data model

Drizzle. `cuid2` ids, `timestamptz` throughout.

```
Settings         id (singleton row), houseName, houseCapacity, updatedAt

Term             id, label ("2026-27"), startsOn, endsOn,
                   socialChairBrotherId, isActive, footprintNotes

Brother          id, name, gradClass, phone, email, active
User             id, email, name, image, brotherId, role(ADMIN|VIEWER)
AllowedEmail     id, email, role, invitedBy, invitedAt

Event            id, termId, name, theme, date, type(PARTY|DARTY),
                   floors(ONE|TWO), status(PLANNED|LIVE|COMPLETE),
                   doorsOpen, doorsClose, expectedGuests
EventMetrics     eventId, totalInvites, approvedGuests, approvedRevenue,
                   walkInRevenue, totalExpenses, girls, guys, notes

-- Templates: global, edited in place, define the current standard
JobPostTemplate      id, area, name, brothersRequired, description,
                       appliesTo(PARTY|DARTY|BOTH), sortOrder
TaskTemplate         id, dayOffset(-14..0), timeOfDay, title, detail,
                       defaultOwnerRole, isHardDeadline
PricingRuleTemplate  id, label, unitPrice, appliesToField
BeverageSpec         id, ethanolPerBatchMl, batchVolumeL,
                       mixerComponents(jsonb), cupVolumeMl, pourFraction
SpiritOption         id, name, source, volumeMl, abv, price, notes
EquipmentItem        id, name, category, source(IN_HOUSE|RENTAL),
                       storageLocation, qtyOneFloor, qtyTwoFloor, theme

-- Snapshots: copied from templates at event creation
EventJobPost     id, eventId, area, name, brothersRequired,
                   description, sortOrder
EventPricingRule id, eventId, label, unitPrice, appliesToField

Task             id, eventId, title, detail, dueAt, ownerBrotherId,
                   done, doneAt, isHardDeadline
Shift            id, eventId, label, startsAt, endsAt
Assignment       id, eventId, eventJobPostId, shiftId, brotherId
Guest            id, eventId, firstName, lastName, email, guys, girls,
                   invitedBy, submittedPrice, expectedPrice,
                   status(PENDING|APPROVED|REJECTED|FLAGGED),
                   flags(jsonb), submittedAt
BannedPerson     id, name, email, reason, incidentOn, eventId, addedBy, addedAt,
                 updatedAt, removedBy, removedAt, removedReason
                 (admins recorded; the reporter never is — see 7b)
PacingCurve      id, dayOffset, meanFraction, minFraction,
                   maxFraction, sampleSize, updatedAt
```

**The snapshot pattern is not optional.** When an event is created, copy the job
post and pricing templates onto that event. A future chair changing the tariff or
restructuring the roster must not retroactively rewrite what past events charged
or how they were staffed. Without this, analytics quietly become fiction two
years from now.

## 6. Design system

The app must feel like a native Apple application that belongs to a
hundred-year-old institution. Not a party app, not a startup dashboard, not
default shadcn.

### Direction

**Institutional Apple, resolved per breakpoint: iOS on phone, macOS and iPadOS on
laptop.** Apple's own platform patterns, carrying the drafting-drawing visual
language already established in the floor plans this app displays. The Manual is
terse, operational, and serious about risk. The app reads the same way.

**Dark mode is the primary theme, not an option.** This is used at 9:45 PM in a
dark house on a phone held in one hand. Dark is built first and light derived
from it.

### Colour

Deep graphite rather than pure black; pure black crushes depth on OLED and looks
cheap.

```
--bg              #16181C   app background
--surface         #1E2126   cards, sheets, elevated
--surface-2       #262A31   raised within a card
--hairline        #2F343C   dividers, borders
--text            #F2F0EA   primary (vellum, from the floor plans)
--text-secondary  #9A9AA3   labels, metadata
--text-tertiary   #6B6B74   disabled, timestamps

--ok              #4A8F6B   complete, filled, on pace
--warn            #C9922E   behind, attention
--danger          #C4553F   overdue, hard deadline missed, over capacity
--info            #4A7290
```

The chapter's colours are dark green, black, and white. Dark green is the accent.
Black and white are already carried by the graphite and vellum neutrals, so green
is the only chromatic identity in the interface and it is used sparingly: primary
actions, active tab, selected state, brand marks. **Never as a large fill.**

```
--accent          #1E5B3E   dark green, primary actions and active states
--accent-pressed  #17482F   pressed
--accent-subtle   #1E5B3E1A green at 10% opacity, selected row backgrounds
--accent-text     #6AA985   on-dark tint for accent-coloured text and icons
```

`--accent-text` exists because `--accent` at 4.6:1 against graphite is not
readable as text. Never render label text in `--accent`.

Do not default to blue or purple anywhere. `--ok` (#4A8F6B) is deliberately a
lighter, distinct green so that "complete" never reads as "selected"; keep the
two separable at a glance. Status colours stay desaturated — this app tells you
when an exit route is blocked; it should not look like a game.

### Typography

Three faces, each with a job:

- **UI text:** the system stack. `-apple-system, BlinkMacSystemFont, "SF Pro
  Text", system-ui, sans-serif`. On Apple hardware this renders as real SF Pro,
  which is why it feels native and why no webfont substitute is as good.
- **Data and metadata:** `"IBM Plex Mono"`. Timestamps, counts, T−offsets,
  prices, IDs, ABV figures. Carries the title-block language from the floor plans
  into the app.
- **Section headers:** `"Barlow Condensed"`, uppercase, tracked out. Matches the
  labels on the floor plans, reads institutional.

iOS large titles 34px bold, collapsing to 17px in the nav bar on scroll. Section
headers 13px uppercase tracked. Body 17px on mobile, which is iOS standard and
larger than most web apps — keep it. Desktop may tighten to 15px body in dense
table contexts, where macOS convention is denser than iOS.

Fixed rem scale, not fluid clamps. Product UI is read at a constant viewing
distance.

**Font variables must be declared on `<html>`, not `<body>`.** Tailwind v4's
`@theme inline` does not emit token custom properties, so hand-written CSS must
reference the real font variable (`var(--font-barlow-condensed)`), never the
theme alias. Getting this wrong silently falls back to the system stack.

### Layout: two genuinely designed layouts, neither a fallback

The original spec said mobile-first with desktop inheriting. **That was wrong.**

The real usage split: mobile matters intensely but narrowly, for about three
hours on event night — the roster export at 9:45 PM, the pre-doors checklist
walking the house, the egress check, a glance at the dashboard. Everything else,
fourteen of the fifteen days in every cycle, happens on a laptop. Guest triage of
hundreds of rows, building a roster across 17 posts and 2 shifts, timeline
planning, analytics, forecasting, equipment inventory, beverage maths. Social
Chairs spend the overwhelming majority of their time in this app on a desktop.

A sidebar on desktop and a tab bar on mobile are both correct, rather than a
compromise. That is what Apple itself does.

#### Mobile (<1024px)

- Bottom tab bar. Five tabs: Dashboard, Timeline, Roster, Guests, More.
- Grouped inset lists for detail and settings screens: rounded 12px cards
  containing rows separated by inset hairlines. The iOS Settings pattern, and the
  right shape for most of this app's content.
- Bottom sheets for pickers. Tap a job post, a sheet slides up with the brother
  list. Never a centred desktop modal on mobile.
- Swipe actions on list rows: right to approve, left to reject.
- Segmented controls for binary switches like Party / Darty and Shift 1 / Shift 2.
- Switches, not checkboxes, for settings.

#### Desktop (≥1024px)

- **Persistent left sidebar** replaces the bottom tab bar: Dashboard, Timeline,
  Roster, Guests, Beverage, Equipment, Analytics, Settings. Collapsible to icons.
  Term selector at the top.
- **Master-detail two-column layouts** wherever a list has a detail view. No
  full-page navigation for what fits side by side.
- **Real data tables**, not stacked cards. Sortable, resizable, sticky headers,
  density that uses the screen. Mobile shows one guest, desktop shows forty.
- **Inspector panel** on the right where an object has metadata worth keeping
  visible while working.
- **Hover states** everywhere. Row hover, button hover, tooltips on truncated text.
- **Max content width ~1400px**, centred, so it does not sprawl on a large monitor.

#### Interactions that differ by breakpoint

Do not force one interaction to serve both.

| Surface | Mobile | Desktop |
| :-- | :-- | :-- |
| Navigation | Bottom tab bar | Persistent sidebar |
| Roster assignment | Tap post, bottom sheet, tap brother | Drag and drop onto posts, full 17 × 2 grid visible at once |
| Guest triage | Full-screen card, swipe to approve/reject | Dense table, keyboard-driven, bulk actions |
| Pickers | Bottom sheet | Popover or inline dropdown |
| Timeline | Vertical scrolling list | Two-column, or Gantt-style T−14 to T−0 |
| Detail views | Full-screen push | Side panel or master-detail |
| Analytics | Single-column stacked | Multi-chart grid at real size |

The roster grid deserves particular attention. On desktop the whole event roster
should be visible at once: posts down, shifts across, brothers as draggable
chips, unfilled cells and double-bookings flagged in place. That is genuinely
better than the mobile flow, not a port of it.

### Keyboard is a first-class input on desktop

The biggest desktop win, and the original spec omitted it entirely.

- **Command palette** on `Ctrl/⌘K`: jump to any event, screen, brother, or guest;
  run actions.
- **Global:** `/` focuses search, `Esc` closes panels, `Ctrl/⌘Enter` submits.
- **List navigation:** `j`/`k` or arrows move selection, `Enter` opens.
- **Guest triage:** `a` approve, `r` reject, `e` edit, `u` undo, `j`/`k` to move.
  A chair should clear a queue of two hundred rows without touching the mouse.
  This is the highest-throughput surface in the app and the one that most
  directly addresses why rows went unprocessed historically.
- **Multi-select:** shift-click ranges, `Ctrl/⌘`-click individual, `Ctrl/⌘A`
  selects all in the current filter, then bulk-apply.
- **Shortcut sheet** on `?`.

### Motion

Spring physics, 200–300ms. Sheets slide from the bottom with a slight overshoot.
Rows settle rather than snap. Haptic feedback via `navigator.vibrate(10)` on
assignment, approval, and checklist completion. Respect `prefers-reduced-motion`
everywhere.

### Copy tone

Match the Manual. Terse, imperative, operational. No exclamation marks, no
encouragement, no personality.

- Yes: "Doors in 4h 12m." "3 posts unfilled." "Egress check not complete."
- No: "You're almost ready!" "Great work!" "Oops, something went wrong."

Use the Manual's own vocabulary throughout: Phase 0 through 3, T−14, Br. Risk,
the post names, the risk calls' names, AP.
Someone who knows the document should recognise every word in the interface.
This is the single strongest thing that makes the app feel like it belongs to
this house rather than to a template.

### The empty state rule

**An empty state always names the reason and offers the action. Never a bare
statement of absence.** A screen that says only "No event selected." is a dead
end: it tells the chair what is missing and gives them no way to fix it from
where they are standing.

Every empty state has two parts — why it is empty, and the control that resolves
it, placed in the empty state itself.

| Situation | Says | Offers |
| :-- | :-- | :-- |
| No event selected | "No event selected" | event picker + **Create event** |
| No events in this term | "No events in 2026-27 yet" | **Create event** |
| No brothers on roster | "No brothers on roster." | link to More → Brothers |
| Past term, no events | "No events recorded for 2024-25" | nothing — read-only, and correctly a dead end |

The last row is the only exception: a read-only past term genuinely has no
action, and offering one would be a lie.

### Explicitly avoid

Neon or gradient party aesthetics. Glassmorphism beyond a single translucent nav
bar. Purple-to-blue SaaS gradients. Default shadcn appearance. Stock photography.
Rounded-everything. Emoji as interface icons. Anything that would look at home in
a generic AI-generated dashboard.

---

## 7. Modules

### 0. Event context: the selector and the events list

Everything below the Dashboard is scoped to **one event**, the way everything is
scoped to one term. Without a way to choose that event, every screen dead-ends.

**Event selector.** Sits in the header next to the term selector — top of the
sidebar on desktop, nav bar on mobile. Lists the viewed term's events with the
selected one checked. **The selection persists across navigation and reloads**,
the same cookie-backed way the term lens does. Selecting an event is a lens, not
a permission.

**Events list.** A plain list, available from the first day rather than waiting
for the phase 6 analytics module: name, date, floors, invites, approved guests,
revenue, girl-to-guy ratio. Read-only for past terms. The four seeded 2025-26
events are already in the database and currently invisible; this is what makes
the seeded history earn its place immediately.

### 1. Event Dashboard

Home screen. For the active event: countdown to doors, task completion %, roster
fill %, guest list totals with projection, next hard deadline, pre-doors
readiness state. One card per open item. Nothing decorative.

**Built 2026-09-24 as one question: what do I need to know about the next party
right now?** Always the active term, whatever the sidebar is viewing. A card
appears only when the runway makes it matter (`lib/dashboard-phase.ts`, tested
under four zones by `check:time`):

- **Always:** Alerts (only when there are any), Next party, the calendar,
  Today.
- **From T−14:** Stock and gear — shortfalls only: spirit against the Beverage
  page's own guest default, mixers, supplies at zero, and rentals on the pull
  list while no equipment-linked task is done. Otherwise "Everything covered."
- **From T−7:** Guest list — submitted, approved, unpaid (count and $), the
  pacing forecast with its range or "too little history", the girl-to-guy ratio
  of submissions, the top three inviters and, among active brothers only, either
  "N brothers with no invites yet" (more than three) or the bottom three.
- **From T−2:** Roster — fill % and unfilled posts, grouped by post.
- **T−0:** pre-doors readiness and the next run-sheet item.
- **After the event:** the leftover count and the results import, until both
  are done.

Alerts: a missed hard deadline (one alert per event once more than two are
missed), not ready for doors on the night, roster below 100% from T−2, rows
waiting for triage, access requests and an overdue backup (ADMIN), a started
but unfinished handover, and every past event of the term with no guest rows and
no recorded figures. Every figure comes from its page's own loader, and each
card streams in its own Suspense boundary.

**The calendar (2026-09-24)** is the centrepiece, because every other card is
gated by phase and the page was empty between runways. It looks and behaves like
Google Calendar: Month by default, Schedule (an agenda) by default on a phone,
previous, next and Today. It fetches only the visible month (`?month=`).

One resolver (`lib/calendar.ts`, `npm run check:calendar`) gives the calendar,
Next party and the alerts the same expected events, so they cannot disagree:
- **Past**, any term, muted, with its runway and each day's task state; imported
  history has no tasks, so it shows the template's runway, labelled as such.
- **Scheduled**, from today on, in the accent colour — the only use of it.
- **Planned**: this term's plan slots with no event, dashed and neutral.
- **Needs scheduling**: last term's events moved forward 364 days (same
  weekday), dashed in the warning colour, future dates only.
An event of the same type within 14 days covers a slot or a ghost; a darty never
covers a party; a plan slot suppresses the ghost it replaces; the Annual Party
Calendar is the last resort, undated, for a term with neither.

Runways are multi-day bands, T−14 (T−7 for a darty) to T+1, stacking when they
overlap. Tasks are never chips: the event day is a chip, a day's hard deadlines
are one chip, and each runway day carries a done/open/overdue dot and a count.
Tapping an event opens its details (past events with headline figures and their
flags, and links to its pages); a runway day opens its tasks, which an ADMIN can
tick in the current term; a ghost or slot opens last year's figures, when
planning should start, whether the bulk spirit order is still possible, and Create
event, pre-filled. Dialogs on a laptop, bottom sheets on a phone.

A ghost alerts from four weeks before its date and escalates inside its T−14,
never the whole year at once. Any party whose T−14 falls between 20 December
and 2 January is told to order the bulk spirit before the break.

Phone: Next party, the calendar, then the cards in order. Laptop: alerts, the
calendar full width, then two columns.

### 1a. Create Event wizard

Creating an event is a short guided flow, not a form. The point is to **put the
historical data in front of the decision** — that is the whole reason the past
events are in the database.

**Step 1 — Basics.** Name, date, PARTY or DARTY, one or two floors.

**Step 2 — Theme.** Show the Annual Party Calendar from the Manual: the themes
the house runs and their usual slots. Pick a returning theme or create a new one.
**Flag when the chosen date falls in a slot that historically carries a specific
theme**: late October is Halloween Night in the example calendar.

**Step 3 — Historical context.** Before confirming, show what happened at events
near this date in past terms: invites, approved guests, revenue, ratio, floors.
A date in the October slot shows October.

**Step 4 — Confirm.** Generate the timeline from the `TaskTemplate` set,
**snapshot job posts and pricing rules onto the event**, and land on the event
dashboard.

### 2. Timeline Engine

*Problem it solves: the Social Chair currently re-derives a fifteen-day schedule
by hand for every single event.*

- Create an event, pick a date, choose PARTY or DARTY.
- App generates every task from `TaskTemplate`, resolving `dayOffset` against the
  event date into real calendar dates.
- The template lives in the Manual under "Planned Event Timeline," T−14 through
  T−0. Seed it exactly, including the T−0 hour-by-hour run sheet.
- Two tasks are `isHardDeadline`: the **5:00 PM T−2 Wednesday block** and the
  **6:00 PM T−0 guest list lock**. Render them differently. Never let them be
  silently missed.
- Tasks are assignable to a Brother, checkable, with overdue state.
- **The darty runway is no longer provisional.** It was originally derived from
  the party timeline because the Manual documents no darty schedule, and the app
  said so on every darty T-date. The Social Chair has since walked it against a
  real darty and confirmed it correct, so the warning is gone and
  `isProvisional` is false everywhere. The column survives for the next time
  something genuinely is a guess.
- **Lead-time warning:** the bulk spirit order takes ~2 weeks. If an event is
  created with under 14 days' notice, warn at creation that the bulk window has
  closed and the in-store fallback applies.

**One page per T-date.** Not a single scrolling list. T−14, T−11, T−9, T−8, T−7,
T−6, T−5, T−4, T−3, T−2, T−1, T−0 each get their own page carrying that date's
checklist, its owner assignments, and links to the reference material that date
needs:

- **T−14** links to the beverage spec — it is the spirit order deadline
- **T−2** links to the equipment pull list
- **T−0** shows the hour-by-hour run sheet and the pre-doors checklist

The timeline overview stays as a progress view across all dates, and is the way
in; the per-date pages are where work happens.

### 3. Job Roster Builder + Messenger Export

**Post structure is Manual-only. The app never edits it.**

The job roster table, with its descriptions, lives in the Manual and nowhere
else. Adding, removing, or rewriting a post is a Drive edit. The roster builder
does exactly one thing: assign brothers to posts and shifts. **No add-post, no
edit-post, no delete-post, no editing descriptions** — the same rule as every
other source document, and it resolves the divergence risk rather than
annotating around it.

*Consequence, recorded deliberately:* with the Manual canonical,
`jobPostTemplates` is **derived from it**, so the roster depends on the Drive
sync whose job-list parser is deferred until the equipment docs carry real
content. **That gap has a manual bridge, and it must stay documented**: editing
the Manual does not reach the app on its own, and the command that closes it is
`npm run db:reseed-job-posts` (see the README). Without that written down, the
Manual and the roster diverge and nobody knows why. That gap is accepted — posts
change roughly never and re-mirroring is one command — but when sync lands, the
job list joins the synced documents alongside equipment: parsed the same way,
header-text matching, validated every sync, **last good structure kept on
failure**. Never let a failed parse empty the roster; an event with no posts two
days out is the failure to design against.

- Seed `JobPostTemplate` from the Manual. The example has 14 party posts across
  Door, Inside, Bar, Security, Facilities and Utility, and 3 darty posts.
- Two shifts per event, seeded by type: **parties 10:00–11:30 and 11:30–1:00;
  darties 3:00–4:30 and 4:30–6:00.**
- Assign brothers to post × shift.
- Live validation: unfilled posts, brothers double-booked in a shift, posts below
  `brothersRequired`, brothers with no assignment at all. Show a fill percentage.
- Coat check needs 2 normally and 4 at close. Model as a **note on the post**,
  not a third shift. The darty hallway guard's 30-minute rotation is likewise a
  note, not schema.

#### Brother ordering

The brother list is **grouped by pledge class**, and within each class sorted by a
weighted performance score. A toggle flattens the grouping and sorts purely by
score across everyone.

This is the hierarchy from the Manual. Weights are **editable in Settings**:

| Component | Default | Source |
| :-- | --: | :-- |
| Number of invites | 50% | computed from `Guest.invitedBy` |
| Expected competency at job | 30% | **manually set per brother** |
| Voluntary optional help | 10% | **manually tracked** |
| Revenue from invitations | 5% | computed |
| Invites' girl-to-guy ratio | 5% | computed |

**Normalise before weighting.** Invites run 0 to ~240, ratio roughly 0 to 3,
competency 0-100. Weighting raw values would let invites swamp everything.
Normalise each component to 0-1 across the current cohort, then apply weights.

**Sixty percent is computed; forty is not.**

```
Brother  + competency    int 0-100 nullable, manually set
         + voluntaryHelp int, count of logged contributions
```

Both editable from the Brothers screen. **If competency is unset, drop that
component and renormalise the remaining weights** rather than scoring zero — a
new pledge with no rating must not sink to the bottom on missing data.

**Scope the computed components to the current term by default**, with a selector
for last-N-events or all-time. A brother's invite count from two years ago should
not drive who works the door tonight.

#### What the build settled

Six things the spec above left open, decided in `lib/brother-score.ts`:

**Normalise against the cohort's best, not its range.** Min-max — `(v − min) /
(max − min)` — is the obvious reading of "normalise to 0-1 across the cohort"
and the wrong one. It scores the bottom brother zero on *every* component by
construction, which is a statement about the cohort rather than about him, and
it divides by zero the moment the cohort is flat — the first week of term, when
every brother has zero invites. Dividing by the maximum keeps zero meaning zero.

**A component with nothing in it is dropped, not scored zero** — the same rule
as an unrated competency, applied cohort-wide. If nobody has logged voluntary
help, that 10% is redistributed rather than scoring all thirty brothers nil on
it. *Consequence, accepted:* the first brother to log any help activates the
component for everyone, and thirty scores move at once. That is correct — once
anyone volunteers, not volunteering becomes informative — but it surprises, so
it is written down.

**The girl-to-guy ratio is scored as the proportion of girls in his headcount**,
not girls ÷ guys. The literal ratio is unbounded — one girl and no guys is
infinite — and a single outlier would flatten the component for everyone else
under normalisation. The breakdown displays the fraction actually scored
(`164 girls of 223`) so the points on screen can be checked against it.

**Below five guests the ratio is unknown**, not extreme. One girl and no guys is
not a perfect record; it is no evidence. The weight is redistributed.

**Invites count headcount on every submission except rejections; revenue counts
confirmed payments only.** Pending rows count as invites because a submission
awaiting a decision is still someone he brought, and excluding them would move a
brother's rank every time the chair worked the triage queue. Revenue is money
that arrived — the unpaid list already exists to chase the rest.

**The roster picker ranks against the term the viewed event belongs to**, not
the active one. Building a roster for a past event should order brothers by what
they were doing then; the alternative reorders history from today's standings.
The picker has no scope selector — one more control inside an assignment sheet
at 9:45 PM is clutter — so the selector lives on the Brothers screen, in the URL
rather than in state.

Weights are edited from Brothers, which is under Settings, and where competency
is set. They must add to 100 — the score renormalises regardless, but
percentages that do not add up quietly stop meaning anything.

The arithmetic has a runnable check: `npm run check:score`, in `verify`.

**The score is advisory.** It sorts the list and never auto-assigns. The Social
Chair decides who works which post and can assign anyone regardless of rank. Show
the score with its breakdown on hover or tap: a brother asking why he is ranked
where he is deserves an answer.

#### Descriptions are hidden by default

Seventeen posts each carrying a paragraph is unreadable at 9:45 PM. The default
view is compact: area, post, assigned brothers, shift. A toggle reveals the
descriptions. The preference persists.

**The same toggle governs the export.** Compact is the default and is a few
hundred characters; with descriptions on, each post carries its description
underneath and the export runs to several thousand. Messenger will take it, but
a wall of text in a group chat is worse than useless, so compact is the obvious
default and full is a deliberate choice — mainly useful once a term, when
brothers are learning the posts.

**Export.** A prominent Export button producing plain text formatted for a
Messenger group chat. Messenger strips markdown and renders tables as garbage, so:

```
HALLOWEEN NIGHT — Fri 24 Oct
Shift 1: 10:00–11:30 | Shift 2: 11:30–1:00

— DOOR —
Front door: Alex | Sam
Ticket check (2): Jordan, Casey | Reese, Morgan

— INSIDE —
Coat check (4 at close): Taylor, Riley | Drew, Avery
Hallway guard: Quinn | Blake
...

Pre-party meeting 9:00 PM. Br. Risk speaks first.
```

Three export paths, in priority order:

1. `navigator.share({ text })` where available. On iOS and Android this opens the
   native share sheet with Messenger as a target: two taps from app to group
   chat. Primary path.
2. Clipboard via `navigator.clipboard.writeText()` on desktop, with a confirming
   toast.
3. Modal with selectable text as final fallback.

**Do not attempt a Messenger API integration.** Meta's Messenger Platform only
permits a Facebook Page to reply to users who messaged it first. There is no API
for posting into a personal group chat, and browser automation gets accounts
flagged. Web Share is the correct and only sane approach.

#### PDF export, alongside the text one

The roster is read in two places and they want different shapes. The group chat
wants spaced text: read on a phone, forty minutes before doors, in an app that
strips every kind of formatting. The door and the pre-party meeting want a
**table** — printed and taped up, or open on a laptop.

So the export sheet offers both, and neither replaces the other. Sending a PDF to
the group chat would make the roster something brothers have to open an
attachment to read; printing spaced text wastes half a page.

- **Laptop:** downloads the file.
- **Phone:** the same native share sheet, carrying the PDF as a real file
  (`navigator.canShare({ files })`), so it can go to anyone or into Files.
  Sharing a file is a separate capability from sharing text — desktop Chrome
  has `share` and refuses files — so it is feature-detected separately.
- Letter, portrait. Posts down the page, shifts across, areas as banded section
  rows, unfilled cells as a dash. The descriptions toggle governs this too.
- Paper, not screen: the app is dark-first, a printout is not. Graphite on white,
  the green as a hairline rule and never a fill.
- Built with jsPDF, **dynamically imported**, so none of it is in the roster
  page's bundle until someone asks for a PDF.
- Set in Helvetica, and the masthead spells out "the chapter" rather than
  the chapter: jsPDF's built-in fonts are WinAnsi-only and render Greek capitals as
  mojibake. Embedding a Greek-capable face costs more than three letters are
  worth on a printout.

**An event with no job posts prints a sentence saying so, not an empty table.**
Events brought forward from earlier terms were recorded without a post snapshot,
so this is a real state, not a hypothetical one.

#### A post's brothers are a range

The Manual gives some counts as ranges or conditions: "1-2", "1-3", "2 (4 at
close)", "1, if needed", "1, can be incorporated into the relief runner if
there are not enough brothers". Each is read as a minimum, a maximum and a note
(`lib/headcount.ts`): a condition that lets the post go unfilled makes its
minimum 0, and the Manual's own wording is kept as the note. Every count is
written back in the Manual's words, so a sync reads it the same. The roster
accepts any count within the range and warns, never blocks, below the minimum
or above the maximum; "Roster 100% filled" means every post has at least its
minimum in every shift. Events keep the range they were created with; upcoming
ones change only through *Apply to upcoming events*. `check:roster` covers
every form.

### 3a. The AP password

The Manual draws the after-party password from The Greens at the 6:00 PM T−0
guest list lock, and changes it every event. By hand that means opening a doc,
picking a name, and remembering which ones have already gone out this year — the
last part being the one nobody actually does.

- **A button on T−0, sitting under the 6:00 PM task itself**, because that is
  when it is drawn. The anchor is found by matching the task's title, so a
  reworded Manual moves the card to the foot of the checklist rather than losing
  it. Also on Event Detail: in practice it gets set when the guest list goes out.
- **Uniform random draw**, excluding every password used by another event in the
  **current `Term`** — the academic year is the reuse window. A name from two
  years ago is fine; one from October is not.
- **Show the arithmetic**: "Picked from 76 available. 3 used this term."
- **Re-rolling consumes nothing.** Only a password stored on a *prior* event
  counts as used, so the value being replaced never enters the exclusion list.
- **Never silently repeat.** If every name has gone out, say so and offer the two
  honest options: forget this term's history, or knowingly reuse one.
- Matching is case- and whitespace-insensitive, because the mirror is
  hand-maintained.

```
Event + apPassword       text nullable
      + apPasswordSetAt  timestamptz nullable
      + apPasswordSetBy  → User
```

Uniqueness is a query over prior events in the term rather than a table of its
own. One field answers "what was it", and the history is visible on the events
list without a join.

**Setting it is ADMIN only; reading it is not.** It admits people to an
after-party, not to anything outside the door, and past chairs and exec have a
legitimate reason to look one up.

`Math.random` is correct here and a cryptographic source would be theatre: this
is a password read aloud at a door, and the property that matters is that it
changes every event, not that it is unguessable.

#### Why the Greens mirror is filtered

`context/the-greens.md` carries **79 usable entries**, and that is fewer than the
source document holds. The source mixes usable nicknames with entries that are
not appropriate to reproduce in a repository, and the document's own framing says
only the appropriate ones are to be used as passwords. The mirror carries the
usable ones; Drive keeps the full record.

**This filter is deliberate and must survive a re-mirror.** A future chair
refreshing `context/` from Drive who restores the raw list would put those
entries into a picker that prints one on a screen. The filtering rule is recorded
here, in `context/README.md`, and in the mirror's own header.

At six events a year against 79 names — with the exclusion list resetting every
term — the pool does not run out. The exhausted path exists anyway, because a
branch that never fires is the one that breaks unnoticed.

### 4. Guest List Triage

*Problem it solves: throughput, not judgment. Historically most unprocessed rows
were never processed rather than deliberately rejected.*

- **Import:** paste a Google Sheets URL or upload CSV. Map columns to `Guest`
  fields with a preview before committing. Handle the real headers from the
  guestlist sheet.
- **Mechanical flags, computed on import:**
  - `DUPLICATE` — same email, or same first+last name, already present for this event
  - `INVALID_EMAIL` — fails format validation or is obvious junk (the real data
    contains entries that are literally `.`, `!`, and a single emoji)
  - `PRICE_MISMATCH` — `submittedPrice` differs from `expectedPrice` computed
    from that event's `EventPricingRule` set
  - `BANNED` — matches `BannedPerson` on name or email
  - `LARGE_GROUP` — group size above a configurable threshold
- **Auto-approve rows with zero flags.** Route flagged rows to a review queue.
- **Review queue:** mobile is a full-screen card, one row at a time, swipe right
  to approve and left to reject. Desktop is a dense keyboard-driven table. This
  is where the Social Chair's judgment goes, and it should be the only place
  judgment is required.
- Bulk actions on filtered subsets.

**Pricing is configurable, never hardcoded.** `PricingRuleTemplate` is a table
the Social Chair edits: label, unit price, which submission field it multiplies.
`expectedPrice` is the sum of the rules snapshotted onto the event. The tariff
will change, tiering is planned, and hardcoding today's numbers makes the app
wrong by next term.

**Scope boundary:** guest composition (the girl-to-guy mix) appears in analytics
and is **never** an automatic approval criterion. Auto-approval runs on the
mechanical flags above only. No composition-based scoring, ranking, or
auto-decisioning anywhere in the triage pipeline.

#### How the queue is built (phase 4)

**The thing being designed against:** a large party's form collects far more
submissions than anyone decides, and most of the remainder are never decided
rather than deliberately rejected. Someone opens a spreadsheet, works through
some of it, and stops.

**Most pending rows need money, not judgement.** In the historical data most of
the pending rows were clean submissions that had simply never sent money. The
queue is unfinishable not because there are too many decisions but because it
is mostly full of rows waiting on payment.

That is why unpaid rows never enter the queue, and why the unpaid list is a
first-class screen rather than a counter: the gap between submitted and confirmed
revenue is the largest recoverable number in the system, and it was previously
invisible until it was too late to act on. The list groups by inviter because
that is the action it supports: at the Tuesday checkpoint the chair hands each
brother their own people to chase. **Nothing is sent from here**; reminders
belong to the ticketing system, which owns the payment relationship.

**The principle: optimise for a chair who has twenty minutes and will not
finish.** Not for one who sits down to clear the whole queue, because that person
does not exist. A design that only works when someone commits an hour fails the
way the spreadsheet did.

- **Batched by flag, worked one type at a time.** The single biggest throughput
  lever: deciding thirty price mismatches in a row is far faster than alternating
  between price, duplicate and banned, because the decision rule stays loaded.
  Entry is a set of stacks with counts; the chair picks one and works it down.
- **Bulk inside a batch, never across the queue.** Twenty rows that are all
  "paid $40, expected $45, group of six" are one decision. A blanket
  approve-everything is how a banned guest gets in at 1 AM.
- **The group discount is pre-classified.** Nearly every historical manual
  approval was a negotiated group rate, so it is recognised rather than
  rediscovered thirty times an event: under the tariff, plausible for the group
  size, one key to approve with `manualReason = "group discount"` — which then
  feeds the automation backlog.
- **Only what the decision needs is shown.** Price needs three numbers and a
  headcount; a duplicate needs the other row beside it with the *differing*
  fields marked; a ban needs its reason. The full row is noise.
- **Skipping is free.** Forcing a call on an ambiguous row is where people stall,
  and stalling ends the session. A skip defers: back of its own batch, still
  pending, and it survives a reload because triage happens across a week.
- **Undo is generous.** A session-level stack, not one step. Knowing a mistake is
  permanent makes people slow down, which defeats the point.
- **Counts what is left, never what exists**, and remembers the batch across
  sittings.
- **One click from the dashboard.** Three clicks deep and it does not get opened.
- **Auto-approved rows get a spot-check view** — a count and a sample, never a
  queue. Trust in automation is earned by being inspectable.

**Two things never built.** No auto-reject, ever: a wrongly rejected guest turns
up at the door having paid, which is worse than a row sitting in a queue. And no
scoring or ranking of guests — mechanical flags only, nothing that infers who
deserves to come.

**Standing constraint: the only automatic decision in the system is an
approval,** and it requires two conditions together — payment confirmed *and* no
flag at all. The payment half is not incidental. It is what stops a rule written
in 2026 from retroactively approving rows the old system never processed, and it
is why importing four years of history did not silently rewrite four years of
approval figures.

**Untested in the wild:** the group-discount pre-classification has never fired
on a real row. The old Google Form computed the ticket price itself, so submitted
always equalled expected and no price mismatch exists in any historical export;
the discounted rows were decided by hand before the data ever reached this app.
**Its first real exercise will be when the ticketing system starts reporting
`amountPaid`.** Whoever sees it fire the first time should treat it as new code.
Direct tests of the flag logic stand in until then.

**Instrumented, because it exists to fix a number.** Median seconds per decision,
rows cleared per sitting, and the share of the queue cleared before doors. That
last one is the success metric; if it is still under half after a term, the
design did not work and that should be visible rather than assumed.

### 4a. Guest data ingestion

*A brother is building a separate ticketing system that will likely replace the
Google Form. It pools invites through its own site, reconciles e-transfers from
the chapter email, and **owns the QR scanner at the door.** This changes the
ingestion architecture, and it changes it before the phase 3 results parser is
written — so the parser is built against the abstraction rather than having one
retrofitted around it.*

#### The rule

**Guest data arrives from multiple sources and the app never assumes which one.**

| Source | Status |
| :-- | :-- |
| `TICKETING_API` | the new system, once it exists |
| `SHEETS` | Google Sheets URL |
| `CSV` | file upload |
| `MANUAL` | typed in directly |

**CSV and Sheets are never removed.** The ticketing system is one brother's
project and its lifespan is tied to his. This app was built to survive handover,
so it has to degrade cleanly to file import and keep working the year he
graduates. That is the reason, not just the requirement.

Implementation: a **source adapter interface** with a CSV implementation first —
not a CSV parser with a source concept bolted on afterwards.

#### Ownership: payment is a fact, approval is a decision

The ticketing system reports whether an e-transfer matched. It does **not** set
`Guest.status`. This app computes status from its own rules, with payment as one
input:

- `paymentConfirmed` and zero flags → auto-approve
- any mechanical flag → review queue, regardless of payment
- `paymentConfirmed` false → **awaiting payment**, and auto-approves when payment
  lands if it has no other flags

Unpaid rows do not join the review queue. The queue is for judgement, and the
historical failure was throughput: a queue holding hundreds of rows that are
merely waiting on money is the same queue that went unprocessed in October 2025.

**The awaiting-payment bucket is visible, not a holding pen.** A count on the
event dashboard beside approved, and its own filtered view. The gap between
submitted and paid is the conversion problem, and a chair should watch it through
the week rather than discover it at T−1.

**At T−0 that bucket becomes the walk-in prospect list.** People who submitted and
never paid are exactly who turns up expecting to pay cash. On event day it is
surfaced as expected walk-ins with a headcount, so the door knows what is coming
and the float can be sized for it.

#### Prior art: the A/M column

The previous system already did e-transfer scraping. The response sheet carries an
`A`/`M` column: `A` matched automatically, `M` meant the money arrived but the
amount did not match the tariff and a human approved it. **Nearly every `M` was a
group discount** negotiated in DMs or at the door. That is the single largest
known source of manual work and should be designed for rather than rediscovered.

```
Guest  + approvalMethod enum(AUTO|MANUAL) nullable
       + manualReason   text nullable
```

Surface **automation rate** (AUTO ÷ AUTO+MANUAL) in analytics beside approval
rate. Every `MANUAL` row is a case the matcher should eventually handle, so
`manualReason` is the backlog for improving it. The historical sheets carry this
column, so phase 3 can backfill it and make automation rate measurable for past
events immediately.

#### What a backfill can find

Parsing historical exports and checking them against a chapter's own summary
figures (`guestlists/event-summary.csv` in the example) can turn up three kinds
of problem, and the example data carries one of each:

1. **A copied approval column.** In the example, Masquerade's tab was made by
   duplicating Halloween Night's, so its approval column holds Halloween
   Night's decisions: genuine for Halloween Night, meaningless for Masquerade.
   Masquerade's approval-derived figures are flagged and kept out of totals.
2. **A code nobody recorded.** Halloween Night has rows marked `R`. The
   summary sheet counted `R` as approved; the app counts `A` and `M` only, for
   consistency across every import. The event carries a permanent note saying
   so, which names no affected figures, so nothing is left out of a total.
3. **A ratio on a different basis.** A summary sheet may compute girl-to-guy
   over all submissions while its approved count is over approved rows. The app
   computes both and labels them, rather than picking one and quietly
   disagreeing with the chapter's own figures.

`approvalMethod` must not be treated as fact where the column is copied, so the
app reports **decision coverage** (the share of submissions carrying any
decision at all) beside every automation rate: show the sample size next to the
number. A rate over a sheet that was only half processed is a statistic about
the half that was.

#### Flagging beats excluding

Dropping a flawed event would erase part of a short history, which is a worse
distortion than showing it with a warning. So every event imports, and a flawed
one carries a flag.

```
EventMetrics + dataQualityNote    text nullable
             + dataQualityAffects jsonb, MetricKey[]
```

**The scope is the load-bearing half.** A note says why; the scope says where. A
duplicated approval column ruins everything derived from an approval decision —
approved guests, approved revenue, approved-basis ratio, approval rate,
automation rate — while leaving invites, summed from the headcount columns,
perfectly sound. Flagging the whole event would be as misleading as flagging none
of it.

The reason appears once above the figures, and each affected figure carries an
inline marker. Never a tooltip: a warning nobody hovers is a warning nobody sees.
**The marker also rides the events table**, because that table is where figures
get compared, and a flag confined to the detail page is one most readers never
reach.

This generalises deliberately. Source data will be wrong in a new way every year,
and the alternative to recording it is the next chair rediscovering it — or, more
likely, not.

**The Manual's historical table may cite figures from the same flawed data.**
That table is outside the app and cannot be fixed from inside it: **the mirror
is read-only by design**, and documents flow Drive → app, never back. Revisit
those rows **in Drive**, by hand.

#### Correcting a figure

`EventMetrics` holds what the data said. A chair can assert what was actually
true, per field.

```
EventMetricOverride  id, eventId, metric, value, reason,
                       setByUserId, setAt
                     unique (eventId, metric)
```

- **Per field, not per record.** Approved revenue is often known from the bank
  while the approval count is not, and making a chair retype six figures to
  correct one is how a correction becomes six new errors.
- **A separate table, not columns.** Both claims must survive: an import rewrites
  the computed record beneath the overrides and never touches them. The two can
  then disagree *visibly* instead of one silently winning.
- **Re-importing never clobbers.** Where the new computation disagrees with an
  assertion, the page shows both and leaves the choice to a person. The import
  might be the correction; it might be the same bad export a second time.
- **Provenance shows.** "Approved revenue $2,370, entered by Alex, 4 Sep" is a
  different claim from a computed figure and must not render identically.
- **A correction clears the unreliable marker on that figure**, and on any ratio
  built from corrected operands. Showing "Unreliable" beside "entered by Alex"
  asserts two contradictory things about one number, and the correction is
  precisely the remedy the note was asking for.
- **Derived figures can be flagged but not set.** `ratio`, `approvalRate` and
  `automationRate` follow their operands; overriding a quotient while leaving its
  operands alone produces a page that contradicts itself.
- Manual entry works for an event with **no guest data at all**, so a chair can
  record results without importing anything.

#### The privacy boundary is enforced at parse time

Two of the four exports carry a `Reference Number of your E-Transfer` column. The
boundary that says this app never stores payment references cannot be a rule
people remember; the CSV adapter screens every column against a forbidden list
and drops matches **before** anything reaches `rawPayload`, which is otherwise
the exact place a column like that survives for a decade. Dropped columns are
named in the import preview with the reason, so the removal is visible rather
than silent.

#### The scanner belongs to the other system

This app never builds a door scanner. Three consequences:

- **Outbound export, required rather than optional.**
  `GET /api/export/approved-guests?eventId=…`, same API key auth, so the scanner
  can sync and cache **before** doors. It must work offline: house wifi has taken
  down the music mid-party before.
- **Check-in ingestion.** `Guest.checkedInAt`, accepted on the same ingest
  endpoint keyed by `sourceId`.
- **Attendance becomes a real metric.** `EventMetrics.attendedCount`, and **show
  rate** (attended ÷ approved) in analytics.

Show rate has never been measured. Every capacity and beverage figure in the
Manual uses approval count as a proxy for attendance, so if the real rate is
materially under 100% those figures are wrong in the same direction. It cannot be
backfilled — there is no historical scan data — so it starts empty, and it must
not feed the beverage calculator's guest count until two or three events carry
scan data. Same honesty rule as the pacing curve: show the sample size.

#### Schema

```
Guest  + source             enum(TICKETING_API|SHEETS|CSV|MANUAL)
       + sourceId           text nullable
       + amountPaid         numeric nullable
       + paymentConfirmed   boolean default false
       + paymentConfirmedAt timestamptz nullable
       + checkedInAt        timestamptz nullable
       + approvalMethod     enum(AUTO|MANUAL) nullable
       + manualReason       text nullable
       + rawPayload         jsonb nullable
       unique (eventId, source, sourceId) where sourceId is not null

IntegrationKey  id, label, hashedKey, scopes, createdBy, createdAt,
                  lastUsedAt, revokedAt
```

That partial unique constraint is what makes repeated pushes idempotent. The
ticketing system will resend — retries, backfills, bugs — and duplicate guests on
a door list is a real operational problem.

#### Inbound API

`POST /api/ingest/guests`. API key in an `Authorization` header, **stored hashed,
never plaintext, revocable from Settings → Integrations** — not a shared secret
in an env var. Keys are high-entropy random strings rather than passwords, so
SHA-256 is the right hash; a password KDF would only slow every request down. A
short non-secret prefix is stored alongside so a key can be identified in a list.

Accepts a batch, Zod-validated, **partial success with per-row results** so one
bad row does not reject the batch. Idempotent upsert on
`(eventId, source, sourceId)`. Rate limited. Every call logged: key, event, row
count, outcome.

#### Privacy boundary

**This app never ingests bank details, e-transfer references, or raw email
content.** It receives `paymentConfirmed`, `amountPaid`, and a timestamp.
Reconciliation happens entirely in the other system; only the conclusion crosses
the boundary. This is a hard constraint — it will be tempting to pass more
through for debugging, and that temptation is the reason it is written down.

#### Revenue model

| Field | Meaning |
| :-- | :-- |
| `submittedRevenue` | total value of all submissions, paid or not |
| `confirmedRevenue` | payment reconciled |
| `walkInRevenue` | taken at the door |

The gap between submitted and confirmed **is the conversion problem this app
exists to attack.** At the October 2025 event over half of submissions never
converted. Payment reconciliation makes that gap measurable rather than inferred,
so it is surfaced on the event dashboard as an explicit figure.

#### Settings → Integrations

ADMIN only. Generate a key with a label, **shown in plaintext once** and only by
prefix thereafter. List keys with created, last used, and revoke. Recent
ingestion activity: source, event, rows, timestamp, outcome. The endpoint URL and
a copyable example payload, so the other brother can self-serve.

What the door reports back — partial group check-ins, everyone let in who is
not a guest-list submission by kind with times and amounts, and the
end-of-night counts — and how each maps onto the door figures and the tactics
is specified in [`ticketing-integration.md`](ticketing-integration.md) under
*Door data*; the Integrations page carries it into the prompt.

#### What lands when

1. This spec, now.
2. Phase 3: the source adapter interface with the CSV implementation, and the
   schema fields alongside it.
3. Phase 4: inbound API, outbound export, and Settings → Integrations, with triage.

### 5. Beverage Calculator

All maths is verified in [`beverage-management.md`](beverage-management.md).
Implement it; do not re-derive it.

- Input: expected guests, walk-ins and a servings-per-guest target; batches are
  derived, never typed.
- Output: spirit shopping list per `SpiritOption` with per-batch volume and cost;
  the substitution table holding batch volume at 10 L and adjusting water;
  mixer quantities; servings, standard drinks per half-filled cup, and total
  standard drinks on site including kegs.
- Show the bulk-case versus in-store comparison with the figures the Beverage
  doc prints, and the minimum order computed from the break-even formula.
  **Shipping protection is accepted by default**, untaxed; any order size the
  doc does not quote is estimated at the 12-bottle per-bottle rate and says so.
  A switch in the calculator shows the figures without it.
- **Always display finished ABV prominently.** Never let a configuration produce
  a batch without showing its ABV.

**Built, with one deliberate deviation from the data model in section 5.**
There is no `BeverageSpec` or `SpiritOption` table, and no migration. Those
were specced as templates "edited in place", but nothing in the app edits them:
the Drive beverage document is canonical, the app is a read-only mirror of it,
and an editable table would be a third copy to keep in step. The figures live in
`lib/beverage.ts` as constants, which is the same shape as
`lib/seed-data/job-posts.ts` and the same answer the equipment decision
reached for the same reason.

The module is pure and carries no `server-only`, because the calculator is an
interactive screen and the arithmetic has to run in the browser. That is what
makes `npm run check:beverage` possible, run as part of `verify`. It reads
`beverage-management.md` itself and asserts each figure twice: that the module
computes it, and that the document still prints it. Change a constant and the
first half fails; re-sync a document whose numbers moved and the second half
fails. Either way the drift is loud, and the fix is to bring the other side into
line, not to loosen the check.

**The page.** Five blocks: what to buy (plain text, no charts), a strip of the
fixed numbers, the calculator, the recipe card, and a forward-and-reverse ABV
check against the house strength.

- **Guests are never empty and always sourced.** The default is the viewed
  event's forecast (projected invites × the pooled approval rate, only once
  invites exist), else the median approved guests of clean past events on the
  same floors, else the Manual's batch count worked backwards. The source is
  printed under the field; an edit shows "Edited · Reset".
- **Walk-ins default to 0** and are added on top of approved guests.
  `walkInDefault()` in `lib/beverage-defaults.ts` is the seam for scanner data.
- **Sizing divides by servings per batch** (batch volume ÷ 236.5 mL), as the
  document does.
- **Plans are searched, not listed:** the cheapest combination at or above 100%
  coverage.
- **Recommended means one ordinary store.** The recommendation is the cheapest
  plan a single ordinary store can fill. **Spirits may mix** (ethanol is
  ethanol), so a cheaper plan that needs a product stocked only at flagship
  stores is searched too, and offered *beneath* the recommendation with its
  saving and the store it needs. The chair can still choose it. The same rule
  governs the T−2 shortfall plan and the T−14 in-store baseline.
- **Batches are allocated single-spirit first.** Each spirit makes as many whole
  batches as its ethanol allows; the remainders blend into the batches left, and
  the water moves so every batch still holds the same ethanol in the same volume.
- **Coverage rounds to one decimal, except below 100%.** A plan short of 100%
  never reads as 100.0%: 99.96% shows as 99.9%. Above 100% rounding cannot
  mislead.
- **Sale prices are a session override.** Labelled on every plan they touch,
  cleared by "Back to regular prices", never persisted.

**The planning workflow, tied to the timeline (2026-09-22).** Three tasks carry
a `link`, snapshotted like every other task field, and render as a button to
the screen where the work happens, pre-scoped to that event with `?event=`:

- **T−14 · Check spirit stock for the next two events; order the bulk case
  if short** → `/beverage#bulk`. Stock against the next two upcoming events'
  batch counts. The case is recommended when the shortfall needs at least the
  minimum order — 9 bottles, computed from the break-even formula rather than
  typed, and the saving is stated against the same shortfall in store.
- **T−2 · Plan beverages in the calculator**, in the 5:00 PM hard deadline →
  `/beverage#plan`. In stock, needed, **to buy — the shortfall only**, and how
  each batch is mixed. Stock is drawn first; the shortfall is bought as the
  cheapest in-store combination, never the bulk case (two days is too late). Mixers
  count sealed bottles only. The weekday comes from the event's date: a
  Saturday event's T−2 is Thursday.
- **The URL's event wins.** A page opened with `?event=` shows that event, and
  sets the selector to it before rendering (`proxy.ts`): a page showing one event under a
  selector naming another is how the wrong numbers get trusted.
- **T+1 · Record leftover stock** → `/stock/count?event=`. The first task after
  an event; T-dates after the event read "T+1" and route as `/timeline/p1`.

Templates reach the database through `npm run db:reseed-tasks`, which merges
into upcoming events instead of rebuilding them: tasks are added, renamed
(`RENAMED_TASKS`) or linked, never deleted, so done states and owners survive.

If a chair ever needs to change a price without a deploy, that is one migration
and a form — added when someone asks, not before.

### 5c. Stock tracker

Everything the chapter **consumes** per event: spirits, mixers, cups, water,
ice, wristbands, green tape, markers. Durable equipment is not here; it is the
equipment inventory of section 6, app-owned like this since 2026-09-27. Built
2026-09-22.

- **`StockItem`** — name, category (`SPIRIT` | `MIXER` | `SUPPLY`), base unit
  (`ML` | `COUNT`), purchase unit and its size. A spirit also carries
  `product`, its key in `lib/beverage.ts` `PRODUCTS`, so ABV and bottle size
  have one home and planning can draw on stock. App-owned and editable; **never
  hard-deleted** — deactivate. The base unit cannot change once a ledger exists.
- **`StockMovement`** — the ledger: `PURCHASE`, `USED`, `COUNT`, `CORRECTION`,
  optionally tied to an event. **On hand is derived**: the latest `COUNT` plus
  every movement after it. A `COUNT` stores `expected` — what the ledger said at
  that moment — so the variance is a record of what was found, not a
  recomputation a later edit can move. A correction requires a reason.
- **Quantities are stored in base units and shown in purchase units**: "3
  bottles + 400 mL", "12 bottles" of 2 L mixer, "240 cups". A variance reads "917
  mL short" or "4 bottles over", never a signed compound.
- **Counting** (`/stock/count`, `?event=` pre-scopes it): a spirit as sealed
  bottles plus mL left in opened ones; a mixer as sealed bottles only; supplies
  as a count. A blank item is not counted, never counted as zero. Leftover
  punch is poured out and never counted.
- ADMIN writes. A movement tied to a past-term event is refused. Stock itself is
  chapter-wide, not term-scoped. Both tables are in the backup.
- `npm run check:stock` covers the ledger arithmetic and the display.

### 6. Equipment & Setup

- Inventory from the two equipment docs. **Both are deliberately empty
  scaffolds** — the previous chair could not complete them before handover.
  Build the UI to work with an empty inventory.

  **"Fillable in-app" is superseded — settled 2026-09-21.** This bullet used to
  say the incoming chair should populate the inventory in the app rather than in
  a Doc, which contradicts section 9a-i: *"`EquipmentItem` becomes a derived
  cache, not an editable table — the app offers no equipment editing."* 9a-i
  governs. Drive is the editing medium for every source document, and the chair
  filling the scaffolds is the person who knows what is in the storage locker.
  Equipment is parsed from Drive and rendered read-only; the sparse live
  documents get fixed in Drive, not reconciled in code.
- Generate a pull list per event, filtered by `floors` and theme.
- Setup checklist with named brother assignments, ordered by the Manual's
  priority: tables and music equipment first, then lighting, then decorations.
- Floor plans from `public/floorplans/` displayed inline, tappable to full screen
  with pinch zoom.

**Built 2026-09-22: the pull list, parsed from Drive.** `lib/equipment.ts`
parses both documents with the three guards of 9a-i — header-text synonyms, a
caption row skipped by matching text, placeholders to null, a placeholder name
skipping the row. **No `EquipmentItem` table:** the sync validates each
equipment document before it may replace the stored copy, so the stored copy is
always the last good structure, and parsing it on read is the cache. A parse
failure, or fewer rows without the document shrinking, keeps the last good copy
and reports why on the page and in Reference.

- **The in-house document has a Quantity column** (added by the chair
  2026-09-22). Blank reads as **unknown, never zero**; the page counts unknowns
  so the gap is visible.
- **`/equipment?event=`** mirrors Beverage: from the house (General plus the
  event's theme, with where each thing lives), to rent at the event's scale
  (only what the house does not own), and the two source documents.
- **Timeline:** T−9 *Check equipment against the pull list; reserve any rentals
  at the rental shop* (renamed from "Equipment listed and reserved…"; darties at
  T−7) and the T−2 reservation confirmation link to the pull list. T+1 *Update
  the equipment doc: anything broken, lost, or used up* links to the Drive doc,
  because the doc is the editing medium.
- `npm run check:equipment` covers the parser against the documents as synced.

**Superseded 2026-09-27: equipment is app-owned, like stock.** The two Drive
equipment docs are retired: their readers, their Sync review datasets and their
Settings → Documents entries are gone, and migration 0036 carried the rows the
app held into its own tables. The chair asked for it; 9a-i's "no equipment
editing" no longer holds.

- **`equipment_item`**: name, party theme (`General` or the theme it was bought
  for), quantity (usable now; null is unknown, never zero), location in the
  house, condition (`GOOD` | `WORN` | `BROKEN` | `LOST`). Unique on theme and
  name. **Retired, never deleted.**
- **`equipment_change`**: every change, with who and when, and optionally the
  event: added, used up, broken, lost, recounted, edited, retired, restored.
  The quantity moves only through a change, and `applyChange` in
  `lib/equipment.ts` is the one rule: broken and lost leave the usable count;
  when none are left, or the count was never known, the item is broken or
  lost; adding or recounting some back makes it good again. The history row is
  written first and the count moves only if nobody moved it since it was read.
- **`rental_requirement`**: the rental shop quantities for a one- and a
  two-floor party, edited in the app. Retired, never deleted. The pull list
  works from both tables exactly as before.
- **The equipment and stock report** (`lib/equipment-report.ts`, laid out by
  `lib/equipment-report-pdf.ts`): exported from Equipment or Stock by any
  operator, viewers included. Stamped with the house's date and time and who
  made it; named `YYYY-MM-DD Equipment & Stock Report.pdf`, date first, so the
  reports folder sorts by it. Flags first: anything
  broken or lost, an item the house keeps below a two-floor party's rental
  need, and stock short of a two-floor party (six batches: the alcohol, the
  mixers, a supply at none, a ledger below zero). Then stock in natural units
  with each item's last count, equipment with quantity, location and
  condition, and the rental list by scale. Text goes through `pdfSafe`, as on
  the plan PDF.
- **The offline copy.** The Manual must work without the app, so after every
  party the chair uploads the report to the **Equipment & Stock Reports**
  folder inside the Social Chair folder. The app cannot write to Drive, so the
  download confirmation says so and links the folder; the T+1 task, a handover
  step, the guide and the Manual name it. The folder's id is data, not code: a
  row in `document_setting` (seeded by migration 0036), shown under *Linked
  folders* in Settings → Documents, never synced, and changed there if a chair
  moves it (`DRIVE_FOLDERS` in `lib/reference/documents.ts`). The T−14
  decoration check and the T+1 update point at the Equipment page.
- **The Manual's own sections** (the SOCIAL OS model paragraph, and Setup &
  Production's equipment bullets and preview tables) owe edits that are not
  app-owned, so they owe no Change Log line: they are `MANUAL_EDITS` in
  `lib/sync-notes.ts`, shown in Sync review until a sync finds the new wording:
  the old wording gone and every new line there, compared as the section
  fingerprints compare, with a link read as its words (`owedEdits`). A line
  close to the expected one owes only the words that differ (`wordChanges`).
  The runway's lines after the party are recorded under Teardown.
- **When the two docs are safe to delete:** once this is live and migrated, the
  app never reads them. Delete them when Sync review shows no edits for the
  Manual (nothing in the Manual links to them any more) and the next sync
  raises no alert: the sync no longer looks at either file, and a replacement
  warning is only raised for a document the app still reads.
- `npm run check:equipment` covers the change rules, the pull list, the
  report's contents, and the docs gone without an alert.

**Photos (2026-09-28).** Every equipment, decoration and stock item can have up
to three photos, one the main, so a new chair can see what the house owns.

- **In the database** (`item_photo`, bytea), not Vercel Blob: Blob storage
  belongs to the Vercel account, and the outgoing chair's project is deleted at
  every handover. Each row belongs to one equipment or one stock item (a check
  constraint), and a partial unique index allows one main per item. Photos stay
  when an item is retired.
- **Redrawn in the browser before upload** (`lib/photo-redraw.ts`): about
  1,280 px on the long side, WebP where the browser can encode it and JPEG
  otherwise (Safari), stepped down to about 200 KB, plus a 240 px JPEG
  thumbnail. `createImageBitmap` applies the EXIF orientation. Redrawing keeps
  only the pixels, so the location data a phone embeds (the house's address)
  never leaves it. The server does not trust that: it checks format, size and
  dimensions, strips any EXIF, XMP or IPTC block left, and enforces three per
  item (`lib/photo-bytes.ts`).
- **Served by `/api/photos/[id]`** to any signed-in operator (`?size=thumb` for
  the small one), cached as immutable. ADMIN adds, removes and picks the main
  one; viewers see them.
- **Where they show:** a thumbnail in the Equipment and Stock lists, full size
  on the item's sheet, on each event's pull list (what to fetch from the attic
  on build day), and a thumbnail column in the report's equipment table.
- **Space:** Settings shows the photos' size and the database's against the
  free plan's 0.5 GB (`lib/storage.ts`); the dashboard warns at 60%, plainly at
  85%.
- `npm run check:photos` covers the size rules, reading headers, finding and
  stripping metadata, what the server refuses, the three-photo limit and the
  storage warning; smoke uploads a phone photo (orientation 6, GPS) in a real
  browser and checks what was stored.
- **Backed up in a file of their own** (`<name>.photos.json`, bytes as base64):
  `PHOTO_TABLES` in `lib/backup-tables.ts`, which `check:backup` counts as
  covered and holds to reference only tables the main file restores first.
  The documents' history (`synced_document_version`) is the other unbounded
  table and has the same treatment (`VERSION_TABLES`, `<name>.versions.json`,
  `/api/backup/versions`, `db:restore --versions=`): a Manual version is the
  whole Manual and every pasted Change Log line makes one, so inside the main
  file they took it past Vercel's 4.5 MB response within a few years. The main
  file is compact JSON and refuses plainly past `BACKUP_RESPONSE_CAP_BYTES`;
  `check:backup` models a decade to hold the split.
  `db:export` writes it beside the main file; Settings → Backup fetches it a
  page at a time (`/api/backup/photos`, ten a page: one Vercel response is
  capped at 4.5 MB) and joins the pages in the browser. `db:restore --photos=`
  puts them back after the main file, skipping any photo whose item is not
  there, and points the uploader at the same operator as the main file does.
  Rehearsed 2026-09-28 on an empty scratch branch: every photo came back byte
  for byte, and a roster with its posts, shifts and brothers intact.

### 7. Pre-Doors Checklist

Mobile checklist completed before doors. Each item is ticked by the logged-in
user and attributed to a Brother via dropdown, with a timestamp. No brother login
required.

- Egress check: every floor walked, all exit routes clear, all exit-route locks
  openable from inside without a key
- Drills run: police at the door, evacuation, physical altercation
- Bar briefed on spiking and the half-pour rule
- Water stocked at both bars and the porch
- Coat check supplies confirmed
- Cash float counted
- Roster 100% filled

Single red-to-green readiness state on the dashboard.

**Built 2026-09-21, at `/doors`.** Decisions the build settled:

- **The six physical checks are ticked; the roster is derived.** "Roster 100%
  filled" is read from the roster builder, never ticked. The app already knows
  it, and a tick would go stale the moment someone drops a post at 9:45.
- **Attribution is required.** Each tick names the brother who did it, from the
  roster, with tonight's assigned brothers listed first; the operator and the
  time are recorded alongside. Clearing a check deletes its row, because a
  stale attribution on an undone item reads as a claim nobody made.
- **Order, times and owners follow the Manual's T−0 run sheet** — float 7:30 PM
  (SC + Br. Treasurer), coat check 8:00, egress 8:30 (SC + Br. Risk), bar
  briefing and drills 9:00 and 9:30 (Br. Risk). Water has no run-sheet time.
- **The dashboard shows it on the night only**: the event's own house day, a
  LIVE event, or once any check is ticked. Red for the whole two-week runway
  would train the chair to ignore red — the always-red `verify` again.
- **Times are house time everywhere** (`houseTime` in `lib/timeline.ts`). A
  timestamp rendered in the viewer's zone told a chair abroad that an 8:30 PM
  egress check happened at 3:30 AM. The handover screen had the same defect and
  now uses the same helper.
- **Guarded on the event's own term**, not the one being viewed, so an id from a
  past term cannot rewrite what was done that night.
- **Accessibility, measured:** every target at least 44 by 44, every control
  named, state never colour alone. Three contrast failures found and fixed —
  run-sheet times and owners in the tertiary token (3.06:1 at 13px), the
  banner's count line in the status hue on its tint (3.45:1), and the done-row
  attribution in the ok green (4.18:1). Status colour now sits on the glyph and
  the large title only.
- **Reachable on a phone.** Linked from the T−0 page and the dashboard, and More
  gained an Event section — without it Beverage, Analytics, Reference and Guests
  were unreachable on a phone except by typing the URL.

### 7a. Risk calls

Three calls, from the Manual's Risk Management & Safety section. The example
uses plain names; a chapter may give its calls codewords.

| Call | Meaning | Action |
| :-- | :-- | :-- |
| **Police** | Police at the door | The bars cover the alcohol, music down, security keeps the room calm. **Anyone who wants to leave may leave at any time, through the back door.** Br. Risk speaks to the police. |
| **Evacuate** | Evacuation | Any brother may call it. Music off, lights on, every door open; everyone out and across the street, Br. Risk calls 911. |
| **Fight** | Fight or physical altercation | Security takes everyone involved outside and calms it down there. Nobody involved comes back in. |

- **Modelled like job posts:** Manual-canonical, copied into
  `lib/seed-data/risk-calls.ts`, seeded into `risk_call`, rebuilt with
  `npm run db:reseed-risk-calls`. Never edited in the app.
- **The police call always carries "may leave at any time."** The line is
  attached by key wherever the call is shown or exported, not stored with it, so
  no rewording can drop it. `npm run check:risk` fails if the app's text or
  either Messenger export ever lacks it, and **if the Manual's police procedure
  says guests are contained without saying they may leave**: that is a
  discrepancy to report, never to mirror.
- **Where they appear:** under the T−0 pre-party meeting task, as Br. Risk's
  briefing; in pre-doors as "Br. Risk briefed all three calls", attributed to a
  brother, beside the drills; at the foot of the roster export, one line each,
  in the compact and full text and the PDF.
- **After a fight call** the T−0 briefing offers to add the people removed to
  the banned list with the reason, so "nobody involved comes back in" outlives
  the night: triage flags them at the next event.

### 7b. Banned list

**Built from empty in the app, and canonical** (2026-09-22). There was no list
before this one to import.

- **Settings → Banned list** (`/more/banned`): a table on laptop, a list on
  phone. Name, email, reason, date of the incident, and the event it happened
  at. ADMIN adds, edits and lifts; VIEWER reads.
- **Who reported a ban is never recorded.** A report has to be safe to make,
  and it protects the brother who saw it, so the table has no reporter column.
- **Which admin entered it, and which admin lifted it, are recorded**
  (`addedByUserId`, `removedByUserId`). A ban shuts someone out of every future
  party, so the decision is auditable, like `invitedBy` on access. Migration 0018
  dropped `addedByUserId` in error, taking the admin for the reporter; 0019
  restores it. The table was empty on every environment, so nothing was lost.
- **`SCANNER_TOKEN` is interim.** When Settings → Integrations is built, the
  scanner moves onto the same hashed, revocable keys as every integration, so
  there is one way to authenticate them.
- **Never hard-deleted.** Lifting a ban needs a reason; the row moves to
  "Lifted" and stays as the record. Lifted bans flag no one.
- **One matching rule, two callers.** `findBan` in `lib/triage/flags.ts`
  matches on email or full name, both normalised. Triage flags matches at every
  event; the ticketing system's door scanner asks `POST /api/banned/check`.
  That route answers `{ banned: true | false }` and nothing else — never the
  list, never the reason. It needs `Authorization: Bearer $SCANNER_TOKEN`,
  fails closed when the token is unset, and is rate limited.
- **The fight-call shortcut** on the T−0 briefing writes into the same list,
  with the event and its date. It is a shortcut, not the only way in.
- `npm run check:banned` covers the matching rule.

### 8. Analytics

- Per event: invites, approved guests, approval rate, revenue, guest composition
- Inviter leaderboard: invites and revenue per brother, with the
  @yourchapterevents channel as its own row (it is not a brother)
- Trend across events, grouped by `Term`
- **Approval rate is the headline metric.** It's the largest known inefficiency
  in the role and the number most likely to improve if someone looks at it weekly.
- Seed from the historical guestlist tabs so charts are populated on first run.

**Built 2026-09-21.** Every figure goes through the event page's own path —
`loadGuests`, `computeMetrics`, `resolveMetrics` — so the two never disagree,
and a manual correction reaches analytics without a second implementation.

**Flagged figures are never summed, and each aggregate states its basis.** The
term approval rate is pooled (approved over invited, not a mean of rates) across
the events whose approval figures are clean, and reads "across 2 of 4 events"
beside the number, naming the events left out. Blending in an event whose
approval column was copied would manufacture a rate from duplicated decisions.
Invites are unaffected and count every event. Leaderboard revenue, summed from
the same column, counts only clean events, and the footer says so. A correction
on the event page brings an event back in automatically.

**The flag now reaches the operands.** `resolveMetrics` flagged a figure only if
the note named it, and a note could name `ratio` but not girls and guys —
the approved headcounts it is computed from. So headcounts read clean while
their quotient read unreliable, and analytics' composition summed them. The
resolver now flags girls and guys wherever `approvedGuests` is flagged: fixed
once, where every reader comes through, rather than worked around in analytics.

The chapter account is identified with the same merge key each event's inviter
table uses (`inviterKey`, now exported) and labelled as its own row. Trend
bars leave flagged events off rather than drawing them as real, and say which.
An empty term names the events past their date and still open, since closing
and importing those is what fills it.

**Reconciled against the five panels, 2026-09-22.** Scope toggle, This term or
All time, in the URL; every panel follows it.

1. **The funnel is the hero**, not approval rate: submitted, approved, paid,
   attended. Approval rate describes a decision; the funnel shows where the
   invites and the money went. Taken over one set of events at every stage —
   those with clean approval figures — because mixing bases draws a drop that
   is really just fewer events. **Before this app, approved and paid cannot be
   told apart:** the exports carried one code for both (A and M meant approved
   and paid, blank meant pending and unpaid), and the page says so. Attended is
   reserved with "awaiting scanner data" until check-ins arrive. Approval rate
   stays, beneath it.
2. **Event comparison** — invited, approved, paid, revenue, owed, approval rate,
   girl to guy — as a table on desktop and one small section per event on a
   phone. The flag sits *in the cell* with the value: comparison is where a
   reader trusts a flagged event's figures without noticing a chip two columns
   away. Owed comes from the Unpaid page's own calculation (flagged where the
   approval column is, since "pending" is an approval-column value too).
3. **Inviter leaderboard**, following the cohort rule: This term leaves
   inactive brothers out; All time includes them, marked.
4. **Composition over time uses the submitted ratio**, which is over every
   submission, not a decision, so it holds for every event. The approved ratio stays on the event page, flagged where it is.
5. **Operational**: automation rate with decision coverage beside it, and the
   triage throughput. Both read — until work happens in this app.

**Tables and bars, no lines.** A line through four points implies a trend they
cannot carry, least of all with two unreliable. Once a second term has events,
term-over-term becomes the headline and lines earn their place.

### 9. Invite Forecasting

*Problem it solves: the T−2 Wednesday 5:00 PM hard deadline commits kegs, spirit,
and mixers, but typically well under half of the final guest list has submitted
by then. The Social Chair is buying on partial information with no way to project
the rest.*

**Do not use linear extrapolation.** Submissions accelerate sharply toward the
event, and most of a list arrives in the last two or three days. Straight-line
projection from T−2 undershoots badly. Use a pacing curve.

**Building the curve.** From the seeded historical guestlists, compute for each
past event the cumulative fraction of final invites received at each day offset,
T−7 through T−0. Store in `PacingCurve`. Recompute automatically whenever an
event is marked COMPLETE, so the model improves every cycle.

**Projecting.**

```
projected_final = current_invites / meanFraction(currentOffset)
band            = [current / maxFraction, current / minFraction]
```

Track **invites (headcount, guys + girls)** rather than submission rows, since
one submission can bring twelve people and headcount is what drives capacity and
batch count.

Project approved guests separately as `projected_final × current_approval_rate`,
labelled clearly as dependent on triage keeping pace.

**Display**

- Cumulative invite curve: actual to date plotted against the historical mean band
- Large figure: projected final invites with its confidence range
- Days remaining and current pacing multiplier
- Projected batches, kegs, and mixer quantities at the projected headcount,
  feeding the Beverage Calculator

**Two alerts, both tied to existing timeline dates**

- **T−3 Tuesday (Sales Checkpoint):** if pacing is below the historical minimum,
  flag it. This is the last day the Manual identifies as actionable through
  pricing or promotion.
- **Capacity:** if projected invites exceed `Settings.houseCapacity`, warn on the
  dashboard.

**Honesty requirements.** Show `sampleSize` beside every projection. With four
historical events the band is wide and must be presented as such. Never render a
point estimate without its range. If the current event's curve diverges sharply
from the historical band, say so rather than projecting confidently through it,
since a change in promotion timing shifts the whole curve.

---

### 9a. Reference

Its own sidebar section, not Settings. Floor plans under Settings was wrong:
these are not configuration, they are **operational reference used during
setup**, at the moment someone is standing in the house with a phone.

Holds the institutional knowledge:

- **The Manual** — the full Social Chair manual as a readable in-app page
- **Floor plans** — ground, basement, darty (moved out of Settings)
- **Beverage spec** — the batch spec, substitution table, and cost logic
  presented visually, not only as a calculator
- **Equipment** — the in-house inventory and the rental list *(retired from
  Reference 2026-09-27: the Equipment page holds both)*

**Render these from the markdown already mirrored in `context/`, not by
embedding Google Docs.** The Drive documents are private, so iframes will not
work; links out defeat the point of centralising. In-repo markdown renders
consistently, works offline on a phone in a basement, and needs no sharing
permissions.

These are **snapshots**. The README documents how to re-mirror from Drive when
the Manual changes; once a year is the realistic cadence, matching the Manual's
own "must be updated yearly by every successive social chair."

### 9a-i. Drive document sync

**The Google Doc is the editing medium. The app is a read-only mirror.** The
Manual is edited in Drive, as it always has been. The app never offers editing,
never diverges, and syncs on its own. A chair who edits the Manual sees it in the
app without doing anything else.

#### How the app reads Drive

The OAuth client requests `email`, `profile`, and `openid` only, so the app has
no Drive access through the signed-in user — and it should not get any. Adding
Drive scope to user consent would only work while someone is signed in, would
require re-consent, and would widen what the app can reach on a person's account.

**A service account instead.** Server-to-server, no user present, works on a
schedule. Set up in the existing `Social OS` Google Cloud project:

1. Drive API and Sheets API enabled
2. Service account `social-os-drive-sync`, with **no project IAM role** — access
   comes from folder sharing, not project permissions
3. The Social Chair folder shared with the service account as **Viewer**, so
   the app can read but never write
4. The JSON key in Vercel as `GOOGLE_SERVICE_ACCOUNT_KEY`, marked Sensitive

Two implementation notes: `private_key` contains escaped `
`, so `JSON.parse`
the whole env var rather than reading fields separately; and the scope is
`https://www.googleapis.com/auth/drive.readonly`, which covers `files.get` for
metadata and `files.export` for pulling a Doc as markdown.

Use `google-auth-library` plus `fetch`, not the full `googleapis` package, which
is tens of megabytes and would dominate the function bundle.

**`files.export` returns only the first tab of a Sheet.** Docs export cleanly to
`text/markdown`; a spreadsheet needs the Sheets API per tab. No synced document
is a Sheet today, and none should become one without accounting for this.

The service account is a **sixth external account** on the Handover Checklist. If
its key is deleted or folder sharing is removed, sync fails and the app serves a
stale Manual — which is why failure has to be visible rather than silent.

#### Which documents sync

Three documents sync from Drive as read-only mirrors, each with an **Edit in
Drive** link at the top:

1. **Social Chair: The Manual**
2. **Beverage Management & Analysis**
3. **Both equipment docs** — in-house inventory and the rental shop rental list
   *(retired 2026-09-27: the app holds both; see section 6)*

Google Docs is where each chair will actually edit these. Tables are easy to
maintain there, and nobody will learn a bespoke inventory UI to add a decoration.

**The job roster table in the Manual is canonical for post structure**, so when
sync lands `jobPostTemplates` is parsed from it exactly as the equipment tables
are: header-text matching, validated every sync, and the **last good structure
kept on a failed parse**. An event with no posts two days out is the failure to
design against.

The two standalone job list Docs remain disconnected — they are blank per-event
templates with nothing to mirror.

**The Drive beverage doc is canonical.** `context/beverage-management.md` survives
only as the fallback floor, never as a third copy to keep in step.

#### Equipment tables are parsed into structured rows

*Superseded 2026-09-27: the equipment docs are retired and the app holds the
inventory (section 6). Kept as the record of how they were read.*

The equipment docs are genuinely tabular, unlike the Manual's job-description
cells, so the sync parses them into `EquipmentItem` rows and the filtered pull
list stays in the spec.

| Doc | Columns | Maps to |
| :-- | :-- | :-- |
| In-house | Party Theme · Equipment & Decoration · Location in House | `theme`, `name`, `storageLocation`, `source=IN_HOUSE` |
| the rental shop | Item · Quantity for a 1-Floor Party · Quantity for a 2-Floor Party | `name`, `qtyOneFloor`, `qtyTwoFloor`, `source=RENTAL` |

Three guards, all required:

- **Match columns by header text, not position**, through a small synonym map, so
  reordering or renaming a column does not silently shift data into the wrong
  field.
- **Bracketed placeholders are null, not text.** The docs are scaffolds and
  contain `[Add Location]` and `[Add Decoration Name]`. A placeholder in a value
  column becomes `null`; a placeholder in the *name* column skips the row.
- **Validate every sync and fail loudly.** If the expected headers are absent, or
  the parse yields fewer rows than the last good run without the document
  shrinking, keep the last good structured data, set `lastSyncStatus = FAILED`
  with the specific reason, and surface it in Settings → Reference. Silently
  emptying the pull list two days before an event is the failure mode to design
  against.

Two consequences worth stating. **`EquipmentItem` becomes a derived cache, not an
editable table** — the app offers no equipment editing, consistent with Drive
being the editing medium. And the docs today hold **seven real rows between
them**, most with placeholder cells, so the pull list is nearly empty until the
tables are filled in Drive. That is expected, and it is the reason the editing
medium matters.

The Manual also carries preview copies of both equipment tables. Only the two
equipment docs are ever parsed; the Manual's copies are display-only, and get the
in-app annotation beneath them like every other duplicated table.

#### Change detection

Trigger on Drive's `modifiedTime`, not by parsing the "Last Updated:" line the
Apps Script writes. `files.get` returns `modifiedTime` in one cheap metadata
call, so nothing is exported unless something changed. Still show the Apps Script
date in the app as human-readable provenance.

`modifiedTime` also changes on opens, comments, and typo fixes, so hash the
cleaned content before writing a version:

```
if (driveModifiedTime > lastSyncedModifiedTime) {
  export -> clean -> hash
  if (hash !== lastSyncedHash) write a new version
  else update lastSyncedModifiedTime only
}
```

#### Where the content lives

**In Postgres, not the repo.** Committing synced markdown would rebuild the whole
site on every typo fix and couple content to code deploys.

```
SyncedDocument         id, driveFileId, title, slug, content, contentHash,
                         driveModifiedTime, lastSyncedAt,
                         lastSyncStatus(OK|FAILED|SKIPPED), lastSyncError
SyncedDocumentVersion  id, documentId, content, contentHash,
                         driveModifiedTime, syncedAt
```

Version history is kept. The documents are small, and seeing what the Manual said
last term is worth having at handover.

**`context/` remains the build-time seed and the floor.** A Reference page reads
the synced row if one exists and falls back to the repo copy otherwise — which is
what makes a fresh deploy, or a sync that has never run, render real content
rather than nothing.

#### The cleaning step

`clean-drive-export.ts` is part of the pipeline, not a one-off: export, clean,
hash, store. The same function runs on the repo mirror and on every sync, so its
idempotency and `--check` mode are load-bearing rather than conveniences.

#### Schedule and manual trigger

One sync function, two entry points. **Vercel Cron, daily** — a document edited a
few times a term does not need faster, and daily is within the Hobby limit. The
cron route must check the `Authorization: Bearer $CRON_SECRET` header Vercel
sends, or anyone can trigger it. And **Settings → Reference → Sync now**, ADMIN
only, for the moment a chair has just edited the Manual and will not want to wait
until tomorrow.

#### Failure handling

**Never serve blank.** On failure keep the last good version and show a staleness
banner: "Last synced 3 days ago. Sync failed: [reason]." A chair reading a
slightly old Manual is fine; a chair opening an empty page during setup is not.
`lastSyncStatus` and `lastSyncError` are surfaced in Settings → Reference so a
failure is visible rather than silent.

#### In the app

Read-only, with no editing affordance anywhere. An **Edit in Drive** link at the
top. A provenance line: "Last updated [Apps Script date] · Synced [time]". A table
of contents from the headings, because the Manual is long. Search within the
document.

#### Divergence risk, recorded deliberately

The Manual's job-post and annual-calendar tables are **a second copy of data the
app also holds structurally** — `jobPostTemplates` and `annual-calendar.ts`. If
someone fills in or edits those tables in the Doc, the app will not change, and
the Reference page will show something different from what the rest of the app
does.

The agreed resolution is that **the Doc stays narrative and policy**: its tables
are left exactly as they are and are not filled in or edited there. The app
mirrors the Doc faithfully and **adds an in-app reference beneath each such
table** pointing at the live version — rendered as an annotation at display time,
never by editing the synced content.

This is recorded so a future chair understands why the two could disagree, and
which one to trust: **for anything structural, the app; for narrative and policy,
the Manual.**

#### What was built, and where it differs from the plan above

Built 2026-09-11. The plan above is the design; this is what shipped, including
where it deliberately did not follow it.

**Auth needs no library.** The plan said `google-auth-library` plus `fetch`.
`node:crypto` signs the JWT and `fetch` exchanges it — about eighty lines in
`lib/google-auth.ts`, and **zero new dependencies** for the credential path.

**Four documents sync, not five. The Greens is excluded, permanently.** This is
the most important thing on this page. Sync is an automated re-mirror, and the
rule above — *"this filter is deliberate and must survive a re-mirror"* — is
exactly what a sync breaks. The live export is the **unfiltered** list, so a
first sync put entries that are not appropriate to reproduce onto the Reference
page for every operator. `syncFromDrive: false` in `lib/reference/documents.ts`
now excludes it, the sync skips it, and the page refuses a synced copy for it
even if a row exists — two locks, because one was demonstrably not enough.
`lib/ap-password.ts` carried a comment saying the pool would become a synced
document once sync landed; that comment was wrong and is now a warning, because
a synced pool could print an excluded entry as the night's AP password.

**The job-list parser is still deferred.** The plan describes sync as the moment
`jobPostTemplates` and `EquipmentItem` start being parsed out of the documents.
The equipment parser was built (2026-09-22: `lib/equipment.ts`, validated before
a sync replaces a copy). The job-list parser was not: job posts still come from
the seed, and the manual bridge is still `npm run db:reseed-job-posts`.

**Built 2026-09-25: content hashes and version history.** Each synced document
carries a SHA-256 of its text, so a touched-but-unchanged file no longer reads
as an edit, and every real change is kept in `synced_document_version`,
readable from the document's Reference page and included in the backup. The
record below is what it replaced.

**(Superseded) No content hash and no version history — required before the role transfers.**
The plan specified `contentHash` and a `SyncedDocumentVersion` table. What
shipped is one row per slug: skip the export when Drive's `modifiedTime`
matches the stored one, otherwise replace.

This was first recorded here as a nice-to-have. **That was wrong, and this entry
is the correction.** Version history was specced for the handover case
specifically, and its value only appears once someone other than its author is
running this: a chair needs to see what the Manual said last term, and without
the history that is unrecoverable rather than merely inconvenient.

**The hash is load-bearing on its own**, separately from the history.
`modifiedTime` changes on an open, a comment, and a typo fix. Without a content
hash there is no way to distinguish *the Manual changed* from *the file was
touched* — each of those triggers a full re-export and then reads in the app
exactly like a real edit. The staleness banner and the "last synced" line are
both saying something weaker than they appear to.

**Not urgent, and not before phase 5.** Required before handover, and recorded
as a requirement rather than a preference so that the next session does not
re-weigh it as optional.

**Embedded images are dropped at sync.** Google inlines every image as base64:
the Manual is 905 KB, of which 844 KB is seven PNGs, against a repository mirror
of 64 KB that never had them. Kept, every open of the Manual on a phone would
pull most of a megabyte of inline data that cannot be cached apart from the page.
A weight decision rather than a security one — raster data URIs pass the render
allowlist — and reversing it is deleting one call in `lib/drive-sync.ts`.

##### The security boundary is the rendering, not the fetching

Rendered document HTML goes into `dangerouslySetInnerHTML`. **Who may edit those
documents is a Drive sharing setting, not a property of this code**, and it can
widen without anyone touching this repository. Two layers, in `lib/reference/`:

1. **Per emission path, in the renderer.** Raw HTML tokens are escaped except a
   bare `<br>` — which the cleaner emits on purpose, so "strip all HTML" was
   never available. Link and image URLs must match an allowlist of *prefixes*
   (`https://`, `mailto:`, `#`, `/`; images https or a raster data URI), never a
   blocklist of schemes. Text tokens are always escaped.
2. **`sanitize-html` over the finished page.** The one new dependency, and the
   one place a dependency is clearly right: hand-writing an HTML parser is the
   thing never to do on a security boundary.

**Why two.** Layer 1 was written first and found open twice in a day. A markdown
link produced a live `javascript:` href, because a link is not an HTML token. A
literal `<code>` anywhere put `marked` into a raw-block state that emitted later
text unescaped — across paragraphs, so one `<code>` early in the Manual disarmed
escaping for the rest of it, and Google's `\<` escaping did not help because the
cleaner unescapes it. Each fix closed one path; `marked` has more paths than
anyone has enumerated. **That is the class of bug, and layer 2 fixes the class:**
whatever route the renderer takes, the output is parsed as a browser parses it
and only the allowlisted vocabulary survives. Both layers were verified
independently sufficient by disabling each in turn — see `npm run check:sanitize`,
which is in `verify`.

The allowlist was derived from what the real documents emit, not guessed.

##### A security-boundary file has to stay diffable

`check-sanitize.ts` came within one commit of landing with **literal control
bytes** in its attack payloads — real C0 characters sitting in the source rather
than `\x00`-style escapes.

Write them as escapes. The payload is identical either way: `"\u0000"` and a
raw NUL reach the sanitizer as the same string, so the escaped spelling costs
nothing. What it buys back is reviewability. A file carrying raw control bytes
does not diff legibly, does not survive a copy-paste intact, and renders in a
review tool as something other than what it is — and this is the one file in the
repository whose entire job is to be read and checked by a person. **An
undiffable security-boundary file is the worst file here to lose reviewability
on.**

The rule generalises past control bytes: **anything in a security-boundary file
that renders differently in a diff than it does in an editor is a defect.** That
includes zero-width characters, bidirectional overrides, and homoglyphs — all of
which are also how a malicious payload hides in a file nobody can read properly.

**Why a single NUL is worse than it looks.** Git decides whether a file is text
by looking for NUL bytes, and one anywhere in the file makes it *binary* — which
silently switches off `text=auto` for that file. No line-ending normalisation
happens: the working copy's CRLF goes into the index verbatim against an LF
blob, and every line reads as changed. That is how writing this very section
produced a 2,181-line diff for a 57-line change: the prose meant to spell out
`\x00` was interpreted, put two literal NULs into SPEC.md, and git stopped
treating the whole specification as text. **One mechanism, two symptoms** — an
unreviewable file, and a diff that hides the real change inside a false one. If
a text file suddenly diffs as entirely changed, look for a NUL before looking at
line endings.

**Where the bytes came from, for any session that writes files through a tool.**
Tool input is JSON and is decoded before it reaches a shell, an editor, or a
script: a backslash-u sequence becomes the character itself and a doubled
backslash becomes one. A quoted heredoc protects against the shell, not against
the layer in front of it — which is why this recurred three times on
2026-09-21, and why `beverage-calculator.tsx` briefly held raw no-break spaces
where escapes were written. **Generate escape text by character code, never by
typing it.** `npm run check:text`, the first step of `verify`, now fails on any
control, zero-width, or bidirectional-override character in tracked or new text,
so the next occurrence stops the build instead of reaching a commit. Its first
run found an older one: `lib/ingest/csv.ts` stripped the byte-order mark with a
regex holding the literal character, which reads as a no-op `/^/`.

##### The cron endpoint

`CRON_SECRET` is compared with `timingSafeEqual` over SHA-256 digests of both
sides, so the comparison is constant-time *and* length-blind. **It fails closed:
with no secret configured the route refuses everything.** That check is not
belt-and-braces — with the secret set to an empty string, an empty bearer token
hashes to the same digest and would authorise; only the explicit "not configured"
branch stops it.

Concurrency is handled by a lock on the settings row, taken with one atomic
conditional update and abandoned after five minutes so a crashed run cannot hold
it forever. The cron and "Sync now" share it, so they can never write the same
documents at once.

##### Failures are sentences, never exceptions

`lastError` is written for the chair and shown in the staleness banner. Nothing
else reaches it: a malformed key is described, never quoted — `JSON.parse` puts a
snippet of its input in the error message, which for a private key would be a
leak into a log or a banner. Google's error bodies are reduced to a status code,
and an unexpected exception becomes a generic sentence with only its name
logged. Verified by planting a canary string in a malformed key and confirming it
appeared in neither the banner nor the log.

A failed document keeps its last good copy. The repository mirror stays the floor
beneath that, for a document that has never synced.

### 9b. Onboarding tour

When a `User` signs in for the first time and no prior session exists, run a
short guided tour: what each section does, where the Manual lives, how the
timeline generates, where the roster export is, and where the handover checklist
lives.

This connects to Handover. When an outgoing chair adds their successor under
Settings → Access, that person's first sign-in **is** the tour. Skippable, and
repeatable from Settings.

### 10. Access Management

Settings → Access. The Social Chair manages who can sign in, without a database
console. Real cases: handing the app to next year's chair, giving Br. Treasurer
read access to revenue figures, giving Br. President a look at analytics,
revoking a past chair after handover.

`AllowedEmail` already exists. This is the UI for it.

**Behaviour**

- List every allowed email with role, invited-by, invited-at, and status:
  **Active** (has signed in at least once) or **Pending** (invited, never signed
  in).
- Add an email with role `ADMIN` or `VIEWER`. No email is sent; the chair tells
  the person directly. Adding to the list is the invitation.
- Change a role in place.
- Revoke access: remove the `AllowedEmail` row. If a linked `User` exists,
  **deactivate rather than delete** it — same reasoning as Brothers.
  `AllowedEmail.invitedBy` references users, and deleting orphans the audit
  trail.

**Guardrails, all enforced server-side**

1. **Never allow zero active ADMINs.** Block the last ADMIN from demoting
   themselves, removing themselves, or being removed by anyone. Explain why;
   don't just fail.
2. **VIEWER cannot reach this screen at all.** Not read-only, not visible.
3. **Self-revocation requires explicit confirmation** naming who retains admin
   access afterwards.
4. Record `invitedBy` and `invitedAt` on every addition.

**UI**: desktop sortable table with inline role editing and hover row actions;
mobile grouped inset list with a detail sheet. Use the shared components from the
desktop rework.

### 11. Handover Checklist

Settings → Handover. A guided, tracked checklist for transferring the app to the
next Social Chair.

> **Superseded in part by §13.** A handover is now a record per change of chair,
> created from the terms, with its account steps built from Settings → Accounts
> and editable by the outgoing chair. What follows is the original design.

This exists because the app depends on external accounts that outlive nobody
automatically. The Google Cloud OAuth client, Neon, Vercel, GitHub, and the Drive
source folder all live under one person's login. If that person graduates without
transferring them, the app runs until the day it doesn't and the next chair has
no way in.

Each item has a title, a short why, a direct link where one exists, and a
completion checkbox with timestamp and the user who ticked it. **Persist state**;
a handover may span several sessions.

**In-app items**

1. Add the incoming Social Chair's email as `ADMIN` under Settings → Access.
2. Confirm they have signed in successfully — status shows Active.
3. Create the new `Term`, set the incoming chair, mark it active.
4. Write your row in the Manual's Footprints table — drafted from the ideas
   board; `footprintNotes` is retired (see 9c).
5. Demote yourself to `VIEWER`, or remove your access. **Last**, and only after
   step 2.

**External account items** (each with a link and a one-line explanation)

6. **Google Cloud OAuth client**: add the incoming chair as project Owner at
   `console.cloud.google.com/iam-admin/iam`. Without this, sign-in breaks the day
   your account lapses and nobody can repair it from inside the app.
7. **Neon**: transfer or share the Social OS project.
8. **GitHub and Vercel**: a redeploy, not a transfer (settled 2026-09-24). The
   app stays on Vercel's free Hobby plan, where a project cannot move between
   people. Sub-steps: transfer the repository to the incoming chair's GitHub;
   he imports it into his own Vercel account and sets every variable in
   `.env.example`, each made by him (`docs/vercel-handover.md`; see 9d); add his origin and callback URL to the OAuth client and set
   `NEXTAUTH_URL`; confirm the crons; check `/api/health` and sign in; delete
   the old project and try to reclaim `your-app.vercel.app` — if it is taken,
   every device reinstalls the web app and re-enables notifications. **Before
   he commits anything**: a Hobby project deploys only its owner's commits, so
   his first commit to a project still on the outgoing account blocks his
   deploys.
10. **Google Drive**: transfer ownership of the Social Chair folder,
    including the Manual and the guestlist sheet.
11. **Drive sync service account**: confirm `social-os-drive-sync` still has
    Viewer on the folder and that `GOOGLE_SERVICE_ACCOUNT_KEY` is valid. If the
    key is deleted or sharing is removed, the Reference section quietly serves a
    stale Manual — the staleness banner is the only signal.
*(Item 12, the Social OS Backups folder, is removed: the folder was deleted on
2026-09-24. The in-app download replaced it and nothing wrote there. Its
deletion also removed the service account's Editor grant, so the account is
Viewer on the source folder and nothing else.)*

**Incoming chair items**

13. **Record the house's equipment in the app**: walk the storage locations and
    record each item on the Equipment page, with its theme, quantity, location
    and condition, and the one- and two-floor the rental shop quantities. Added
    2026-09-21 as "Populate both equipment docs in Drive"; reworded 2026-09-27
    when the docs were retired (its key is still `equipment-docs`, which
    progress is stored against). It is the incoming chair's rather than the
    outgoing one's because it needs someone in the house, and the chair handing
    over may not be in the house's city. Beside it, in the app group, the outgoing chair
    uploads the equipment and stock report to the Equipment & Stock Reports
    folder.
14. **Enable notifications on your devices**: Settings → Notifications, per
    device; on an iPhone, from the Home Screen app on iOS 16.4 or later. Added
    2026-09-24 with the morning digest (9d).

**Do not automate items 6 through 10.** Doing so would require storing
credentials with permission to modify IAM, billing, and repository ownership — a
far more dangerous secret than anything else this app holds, with a blast radius
covering the whole Google Cloud and Vercel account rather than this project.
These are two-minute manual tasks done once a year. The app's job is to ensure
they aren't forgotten, not to perform them.

**Display**: show overall completion prominently. If any item is incomplete while
a `Term` transition has occurred, surface a **persistent Dashboard warning**. A
half-finished handover is worse than an unstarted one because it looks done.

---

## 8. Build order

Ship each phase to Vercel before starting the next.

1. **Done.** Scaffold, design system, auth, `Settings`, first `Term`, Brother
   roster.
1a. **Done.** Next 16 upgrade, then the desktop rework: app shell with
   sidebar/tab-bar by breakpoint, desktop table variant of grouped lists,
   side-panel variant of the bottom sheet, Brothers as a sortable table with
   multi-select and bulk actions, command palette, shared keyboard-shortcut
   infrastructure.
2. **Done.** Deployed to Vercel, verified on laptop and phone.

**Phase 2 — event context and the timeline engine**

3. Migrations moved out of the build. **First**, before any new table.
4. The empty state rule applied everywhere (module 7, design system).
5. Event selector in the header, persisted across navigation and reloads.
6. Events list, with the seeded 2025-26 events visible.
7. Create Event wizard, all four steps.
8. Timeline Engine, one page per T-date, seeded exactly from the Manual —
   the full T−0 run sheet from the 10:30 AM batch count through 1:30 AM, both
   hard deadlines rendered distinctly, and the under-14-days bulk-spirit warning.

**Phase 2.5 — after the chair has used phase 2**

9. Reference section: the Manual, floor plans moved out of Settings, beverage
   spec, equipment.
10. Access Management + Handover Checklist (modules 10 and 11).
11. Onboarding tour.

**Phase 3 onward — unchanged**

12. Job Roster Builder + Messenger export, drag-and-drop on desktop.
13. Guest List Triage + Invite Forecasting. Both depend on the same import pipeline.
14. Beverage Calculator + Equipment. **Done**: the pull list 2026-09-22, and
    equipment held in the app, with its history and report, 2026-09-27.
15. **Done.** Pre-Doors Checklist + Analytics.

Establish the design system as real tokens and shared components. Do not defer
styling to a later pass; retrofitting a visual identity onto finished screens
takes longer and produces a worse result.

## 9. Deployment

- `.env.example` listing every variable
- `DATABASE_URL` (Neon, pooled), `AUTH_SECRET`, `AUTH_GOOGLE_ID`,
  `AUTH_GOOGLE_SECRET`, `NEXTAUTH_URL`, `BOOTSTRAP_ADMIN_EMAIL`
- **Migrations do not run in the build.** See below.
- PWA manifest and icons so it installs to the home screen and opens without
  browser chrome
- `README.md` covering: creating the Neon database, creating the Google OAuth
  client with correct redirect URIs, importing to Vercel, setting env vars,
  first-run setup, and how to hand the app over to the next Social Chair
- Seed script for templates, brothers, and historical events, runnable against a
  fresh database

**Google OAuth credentials are held by the Social Chair**, not automated. The
deployment reports its redirect URIs and the chair registers them.

### Migrations must not run in the build

The original build command was `drizzle-kit migrate && next build`. That is
wrong, and it was caught in practice: a **preview** deployment from a branch ran
`drizzle-kit migrate` against the **production** database. Nothing was applied
because that branch carried no schema change, but the next branch that does would
have migrated production from an unreviewed branch.

Scoping `DATABASE_URL` to Production only is a stopgap that disables preview
builds, not a fix. The fix, and the first task of phase 2, before any new table
is added:

- Build command becomes `next build`. No database access during build.
- Migrations run as a **deliberate, separate step** against a named environment —
  `npm run db:migrate` from a machine or a release step that is explicitly
  pointed at production, never as a side effect of a branch build.
- The README documents running it as part of deploying a schema change.
- Once migrations are out of the build, `DATABASE_URL` can be restored to Preview
  so branch deploys work again.

The general rule: **a preview build must never be able to write to production.**

### The six external accounts

The app depends on six accounts, all owned by an individual rather than by the
chapter: the **Google Cloud OAuth client**, the **Neon database**, the **Vercel
project**, the **GitHub repo**, the **Google Drive source folder**, and the
**`social-os-drive-sync` service account** whose key reads that folder.
Transferring them is part of handover, and Settings → Handover tracks it. If the
OAuth client's owner loses access to their Google account, sign-in breaks for
everyone and cannot be repaired without it.

## 10. Verification

**Server HTML rendering correctly is no evidence that a page loads.** A client
component that throws at module scope server-renders fine and dies on
hydration: status 200, correct markup, blank screen. That shipped twice — first
`PageBody` in a module that reached the database, then the Create Event wizard
importing `lib/events`.

Two defences, both automatic:

1. **`import "server-only"`** at the top of every module that touches the
   database or the session: `lib/db`, `lib/events`, `lib/terms`,
   `lib/event-context`, `lib/session`, `lib/auth`. A client component importing
   any of them now **fails the build**. Verified by deliberately reintroducing
   the bug. CLI scripts that import these run with
   `tsx --conditions=react-server`, because `server-only` throws in plain Node
   the same way it does in a browser bundle.
2. **`npm run smoke`** loads every route in headless Chromium at 375px and
   1440px and fails on any page error, console error, failed request, rendered
   error boundary, or horizontal overflow. It also walks all four wizard steps
   and every generated T-date page, which a plain page load never reaches.
   `npm run verify` runs every check, a build, and the smoke suite in one
   command — see below.

The smoke test was itself verified by injecting a module-scope throw into a
client component and confirming it reported FAIL at both breakpoints while the
route still returned 200.

**A check's exit status is its verdict, and nothing may launder it.** A
pipeline's status is its *last* command's, so `npm run lint | tail` reports
success while lint fails — and inside an `&&` chain, the chain carries on past
the failure believing it passed. That happened on 2026-09-21: a hand-run verify
printed "all static checks passed" over a failed lint. It is the tooling form of
the eleven discarded `{ ok: false }` results in section 10b — a failure that was
produced, and then dropped on the way to the reader.

The repository never piped a check; people did, because the output is long and
because `verify` could not run as one command. So the fix removes the reason:

- **`npm run verify` is `scripts/verify.ts`**: one line per step, the failing
  step's own output when one fails, one exit code. There is nothing to trim.
- **It starts its own smoke server** from the build it just made, and **refuses
  to run if anything is already serving the smoke port.** The old chain needed a
  server it never started: red without one, `EPERM` on Windows with one — and
  on macOS, which does not lock `.next`, a green smoke run against the
  *previous* build still being served. A server the runner did not start is one
  whose build it cannot vouch for.
- **A failed fixture drop fails the run**, because a fixture left behind is a
  fake event in the database.

Verified the way the smoke test was: a planted type error stops the run at
typecheck with exit 1 and nothing after it runs; a stray listener on the smoke
port is refused in seconds with exit 1.

If a check must be piped anyway, `set -o pipefail` first. Any new script that
shells out reads the child's status, never its output.

**Nothing ships without `npm run smoke` passing against a build.** Reading
server HTML or querying the database is evidence about logic, never about
whether a page loads.

The error boundary at `app/(app)/error.tsx` shows the message and the digest
rather than friendly text, because the digest is the only handle on the matching
server log.

## 11. Working style

- Small commits, clear messages.
- Explain each architectural decision briefly before implementing it.
- Ask when the Manual is ambiguous rather than guessing. It is long and there are
  places where two sections disagree.
- Write code that reads like a person wrote it: clear names, obvious control
  flow, comments only where the reason isn't visible from the code.
- No dead code, no leftover scaffolding, no abstractions for requirements that
  don't exist yet.
- **A module must do nothing when imported.** Three bugs have now had this exact
  shape: `PageBody` living beside a database import and being pulled into a
  client bundle; the create-event wizard importing `lib/events`, which reaches
  the database; and `clean-drive-export.ts` calling `main()` at module scope, so
  importing the repair would have run the CLI.

  The rules that follow from it:

  - **Scripts expose a pure function and invoke it only under an explicit
    entry-point check**, never at module scope. Anything another module might
    want to reuse belongs in `lib/`, with the script as a thin wrapper.
  - **Anything reaching the database imports `server-only`**, so a client
    component that touches it fails the build rather than the page. `lib/db`,
    `lib/auth`, `lib/session`, `lib/terms`, `lib/event-context`, and `lib/events`
    all carry it.
  - **Client-safe helpers live in their own module.** `lib/event-planning.ts`
    exists precisely so the wizard can use the planning maths without dragging
    the database into the browser.
  - The smoke test is the backstop: it loads every route in a real browser, and
    a module-scope throw is invisible to a server-rendered HTML check.
- Verify package removals with `npm ci`, not `npm install` — an optional peer can
  stay resolved in the lockfile and install only under `ci`.
- **House time everywhere — one helper, no exceptions.** Every instant is read,
  formatted and counted in the house time zone (`NEXT_PUBLIC_HOUSE_TIME_ZONE`) through `lib/timeline.ts`:
  `houseTime` to display, `houseDay` and `houseDaysUntil` for "today" (the
  working night runs to 06:00), `houseDaysBefore` for curves, and
  `fromHouseWallClock` for zone-less stamps. Never `format(instant)`,
  `new Date(y, m, d)` or `toISOString().slice(0, 10)` on anything with a time.

  The audit of 2026-09-21 found the rule broken on both halves of the app:
  client timestamps in the viewer's zone (a chair abroad saw 6:15 PM for an
  11:15 AM check); server timestamps in UTC on Vercel (AP password times four
  hours off, evening dates a day late); and — the serious one — the default
  event chosen by the UTC date, so **from 8:00 PM on event night it flipped
  away from tonight's event**, as the pre-doors checks began. Deeper still, the
  CSV adapter read form stamps in the importing machine's zone: all 795
  historical submissions were stored seven hours early, having been imported
  from abroad. A one-off repair re-derived each from the stamp its source id
  preserved, exact per row, and was removed once it had run.

  `npm run check:time` asserts every helper under UTC, Athens, New York and Los
  Angeles and requires identical answers; the same loop shows the old parse
  producing four different instants for one stamp.
- **A new mechanism must be re-checked against every rule written for the old
  one.** SPEC already said the filtered Greens mirror must survive a re-mirror.
  A sync *is* an automated re-mirror, so the rule applied — but it was phrased
  in terms of the manual export step, and nothing connected it to the new
  mechanism. The first sync put excluded entries onto the Reference page for
  every operator.

  The instance matters less than the shape. **When something changes *how* a
  thing happens, re-read every rule phrased in terms of the old how.** The rule
  does not announce that it now has a second trigger; it goes on reading as a
  rule about the thing it was written for.

  `dataviz` and `ListPlugins` were the same shape from the other direction —
  the answer was available and nobody asked the question. The check costs one
  pass over the rules that touch the area. The failure is silent, ships, and is
  found by a person reading a page they should not be able to see.
- **Any browser API that can be permission-denied needs a fallback to what is
  already on screen.** Three unguarded `navigator.clipboard.writeText` calls —
  the roster export, the AP password, and the unpaid chase list — threw
  unhandled rejections when a browser refused the clipboard. Each now falls back
  to the selectable text that was rendered anyway. The same applies to
  `navigator.share`, notifications, and geolocation: assume refusal, and make the
  refusal path the thing the feature was built on rather than an error state
  bolted beside it. This is the same class as the module-scope rule above — it
  survives code review and dies on contact with a real browser.

## 9c. Summertime Planning

Built 2026-09-22 to 24. A sidebar tab for the months between the last party of
one year and the first of the next, ending in one editable plan for the year.
Sources in the Manual: Phase 0, the Annual Party Calendar, Historical
Performance, Phase 3's Reflection, and the Footprints of Past Social Chairs.

**Landing.** Between the previous term's last event and the active term's first,
`/` sends an ADMIN to `/summer`. The Dashboard's links carry `?dashboard=1`, so
it stays one tap away.

**The checklist** (`/summer`, items in `lib/seed-data/summer-items.ts`). New or
returning is derived: the active term's Social Chair is the previous term's. A
new chair starts with the Manual and the handover; a returning chair starts by
setting last summer's plan beside what happened, and the Manual's changes.
Meetings capture notes — attributed to the brother met, dated, several per
meeting — and each attaches to the plan section it concerns: Br. Risk's under
Risk. Owner, done state, attribution; past terms read-only.

**The ideas board** (`/summer/ideas`). The Manual's Footprints table is
canonical: each bolded title in a chair's Unfinished Projects cell is one idea,
parsed by header text (`lib/footprints.ts`) and reconciled on every sync of the
Manual, or by `npm run db:reseed-ideas`. The app owns status, tags and the
terms that planned and finished each idea.

- **One `idea` table, not a status-only one.** A finished idea moves in the
  Manual from Unfinished Projects to Your Unique Footprint, out of the column
  the parser reads, so the app keeps its text. That departure is the intended
  flow: a DONE idea that leaves stays on the board as done, credited to its
  term, neither orphaned nor flagged. Any other idea that leaves waits on the
  board, marked "no longer in the Manual", until a person settles it
  (`settleIdea`): **done**, credited to the chair's last term
  (`creditedTermLabel`), pre-selected when it now sits in his Footprint cell
  (`suggestSettlement`); **renamed** to a new entry, carrying status, tags,
  plan and history across; or **dropped**, with a one-line reason. Who chose
  and when is kept on the idea (`settled_as`, `settled_by_user_id`,
  `settled_at`, migration 0038) and shown on its card.
- **It follows the Manual without a command.** Opening the ideas board, Sync
  review or the handover asks Drive in the background whether the Manual
  changed (`checkManual` in `lib/drive-sync.ts`): at most once every five
  minutes for everyone (`settings.manual_checked_at`, taken in one conditional
  update), and it exports, stores and reconciles only when Drive's modified
  time moved (`driveChanged` in `lib/manual-check.ts`, the same rule the daily
  sync uses). The page renders first and never waits on Drive; a small line
  says "Checking the Manual…", and *Sync now* stays on the board.
- **Nothing the reader cannot read is skipped.** Text in an Unfinished cell no
  bold title claims (`unreadableInCell`) is shown on the board as "couldn't
  read this entry", with its text.
- `key` is a slug of the title, so a resync never orphans a status.
- **Statuses were proposed, then confirmed** by Br. Alex Example on 22
  September 2026 (`lib/seed-data/idea-seed.ts`), applied once when an idea is
  first seen. Setup Photos Repository is DONE, his, in 2025-26.
- Tags: areas, and spectacle or system, from the Footprints advice — "for every
  creative innovation that makes a party look better, build a smart automation
  that makes it run better." **Tags are the chair's, kept in the app, never in
  the Manual:** chairs write their Footprints as prose. A new idea arrives with
  the rules' suggestion (`suggestTags` in `lib/idea-tags.ts`: spectacle by the
  words it uses, areas by each area's name and keywords), marked *Suggested*
  until an ADMIN confirms it in one click or edits it, recorded with who and
  when (`tags_confirmed_at`, `tags_confirmed_by_user_id`, migration 0039).
  *Confirm all* confirms one chair's suggested tags together, each recorded as a
  single confirmation (`confirmAllTags`, `suggestedFrom`). A seeded idea keeps
  its status, which the chair reviewed, but its tags were only proposed, so
  they arrive suggested too. (Migration 0039 marked every tagged idea
  confirmed; no person had edited any, so production's were set back to
  suggested on 29 September 2026.) A sync writes
  only an idea's text (`refreshValues`), never its status or tags. The areas are
  data a chair extends (`idea_area`, seeded with the eleven the app started
  with), backed up with the ideas; restore brings confirmed tags back, as a
  person's decision, like status (`planIdeaRestore`).
- **Nothing is inherited.** A new entry, even one split from an idea in
  progress, arrives OPEN with suggested tags (`newIdeaValues`). Only a rename a
  person chooses carries status, tags and plan across; the settle sheet
  pre-selects nothing but Done for an idea found in its chair's Footprint. The
  Decorations Simulator took the Tracker's status and tags on 28 September 2026
  through the old "Carry it across", the only way the board then had to settle
  a departed idea.
- The lineage strip lists every chair row in order, even one still unwritten,
  with his ideas and how many were later done.
- Adopt moves an idea into the plan's Innovations and sets it PLANNED for the
  active term. Innovations are not stored in the plan: they are the ideas
  planned for its term.

**The generator.** One spectacle and one system from the OPEN ideas, weighted
toward the areas the chosen event stresses (`stressFor` in
`lib/generator.ts`: a big night the door and safety, winter nights coat check,
darties the yard). Seeded, so shuffle is the next seed and "keep" rerolls only
the other side. A chair can write his own idea into either side; adopting adds
it to the board. No AI, no credentials, no running cost.

**No in-app AI yet** (decided 2026-09-22). An API key is a billing account and
another external account on the Handover checklist, so none is built in. A
future chair may add one (the Footprints ask for a poster generator and an AI
decoration simulator; SPEC §13 records it). Instead, "Brainstorm with
an AI assistant" assembles a self-contained prompt the chair pastes into
whichever assistant he uses: the house, the calendar, last term's figures and
the conversion finding, the open ideas, the plan so far, the meeting notes,
the selected event. **Never guest data; never brother names** — notes are
stripped of every brother's name and attributed by role. When the board leans
one way, the prompt says so and asks mostly for the missing kind. The answer
pastes back as drafts in `Title | description | spectacle or system | area`;
nothing reaches the board unreviewed, and lines not in the format are shown for
manual entry.

**The plan** (`/summer/plan`, `term_plan`). One per term, app-owned like the
roster. Ten sections in order: Vision, Calendar, Rush, Innovations, Marketing,
Risk, Pricing and ticketing, Targets, Manual changes, Open questions. Light
markdown per section, autosaved, last editor shown. The calendar starts from
the Annual Party Calendar with two Summer Darties (a third is one tap),
two floors by default; each slot links to the event created for it, by date or
name. Targets default to approved revenue per party and conversion, with last
term's figures from Analytics beside each; a past term's plan shows its result
too. ADMIN edits; past terms read-only. Exports as Messenger text and PDF.

**Handover closes the loop.** `Term.footprintNotes` is retired (migration
0022): the Manual's table is canonical. The handover item "Write your row in
the Manual's Footprints table" drafts the row from the board — ideas DONE this
term for Your Unique Footprint, PLANNED or IN_PROGRESS for Unfinished Projects
— with copy buttons, pasted into the Doc by hand. Next summer those unfinished
projects sync back onto the board. `npm run check:ideas` covers the parser, the
reconcile, the generator, the export and the draft.

## 9d. Notifications

**Built 2026-09-24.** Web Push, opt-in per device, ADMIN only: brothers never
sign in, and a VIEWER has nothing to act on. Settings → Notifications turns it on
(permission asked from the tap, as iOS requires), sends a test, turns it off,
and lists the operator's other devices to remove. One `push_subscription` row
per browser endpoint; a 404 or 410 from the push service deletes the row.
`public/sw.js` does push and notification clicks and nothing else — no cache,
no offline mode — and a click only ever opens a path on this origin.

**The daily digest** (`/api/cron/digest`, 12:00 UTC, `lib/digest.ts`) goes only
when there is content: overdue tasks, today's tasks with times ("5:00 PM, hard
deadline"), the next hard deadline (on its own only inside 48 hours), the run
sheet on event day, and past events whose results were never imported. The tap
opens T−0 on the night, else the oldest overdue T-date, else today's, else the
event page. Lock-screen text is titles and counts only — never a guest's name,
number or payment. `check:time` runs the builder across phases under four
zones. The cron shares `CRON_SECRET` with the Drive sync (`lib/cron-auth.ts`)
and is limited to one run per 20 hours, so a cron delivered twice notifies once.

**No intraday reminders, and why.** The app stays on Vercel's free Hobby plan,
where a cron runs at most once a day and anywhere within its scheduled hour.
A reminder an hour before a 5:00 PM deadline needs a scheduler that fires on
time, several times a day; there is none on this plan, and paying for one to
send a notification the morning digest already covers is not worth it. The
digest names each time instead.

**Handover.** The incoming chair's deployment makes its own `VAPID_PUBLIC_KEY`,
`VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`: no secret passes between chairs. A
subscription is bound to the public key it was made with, so each device turns
notifications on again once; the old registrations are refused by their push
services (401 or 403) and removed at the next send. The incoming chair's checklist gains
"Enable notifications on your devices". If `your-app.vercel.app` cannot be
reclaimed, the new address means every device reinstalls and re-enables.

## 10a. Backups

Neon's free tier gives a **0.3-day restore window** — roughly seven hours of
point-in-time recovery. A bad migration or a mistaken bulk delete noticed the
next morning is already outside it, and seven days is a paid plan.

**Rejected: paying for a rolling window.** For an app used six times a year a
permanent export is both cheaper and better suited — a file that never expires
beats a window that does. Three other items on Neon's production checklist are
also deliberately ignored: a minimum compute unit and disabling scale-to-zero
(cold starts are already handled by the driver retry and the streamed shell), a
read replica (three users, no read traffic to offload), and an IP allow list
(Vercel's egress addresses are dynamic, so it would break the app outright).

**What is exported** is only what cannot be rebuilt from this repository:
brothers, terms, the allowlist, access decisions, events (for AP password
history and status) with their own posts, pricing rules and shifts, assignments,
tasks, metric overrides, handover progress, pre-doors checks, chase ownership,
the banned list, the stock ledger, the standards edited in Settings → Standards
(the runway, the posts, the risk calls, the tariff: the seed writes the Manual's
version, not the edits the Change Log records), the sync engine's state, and
Summertime Planning: ideas (`db:reseed-ideas` rebuilds the board from the
Manual, but not a status, tag, owner or credited term set since), summer
progress, meeting notes and term plans. Push subscriptions are not:
device-bound, re-created by opting in again, and they hold push keys. Guests
rebuild from `context/guestlists` and metrics on import — including them would
make the file large, slow, and full of guest emails for no gain.
`lib/backup-tables.ts` is the one list the export and the restore share, in
restore order, with every table left out and why; `check:backup` fails on a
table in neither list, or out of order. On an empty database, restore before
`db:seed`: a standard the seed already wrote under new ids is left alone rather
than doubled.

**Operators are not backed up; who did what is.** A `user` row restored without
its Auth.js `account` would refuse that operator's Google sign-in
(`OAuthAccountNotLinked`), and sign-in re-creates operators anyway, under new
ids. So the file carries each operator's id and email, and restore points every
column that references `user` at the operator with the same email here, or
clears it; every such column is nullable, and `check:backup` holds it so. The
rule is pure, `planOperatorIds` in `lib/backup-tables.ts`, and the dry run
counts each moved and cleared reference and names who was cleared. The settings
singleton is not restored as a row either: its chair's decision, the roster
weights, fills a row that has none. **Where a migration seeds a default, the
backup's value wins** (`BACKUP_WINS`, `planReplacements`): `document_setting`,
whose reports-folder row 0036 seeds, gets the backup's link and Drive ids back
over the defaults, and the dry run lists every value it replaces. Rehearsing a
restore into an empty database had skipped that row silently; `check:backup`
now holds the case.

**The habit is two moments:** before any migration, and after each event once the
roster and metrics are final. Written in the README rather than only here,
because that is where someone looks when they are already in trouble.

`db:restore` reports before it writes and refuses without `--yes`. It **inserts
missing rows and never deletes**: a restore should put back what was lost, not
make the database identical to a file, because a row created since the backup is
far more likely to be wanted than not.

Adding a table to the export does not bump `BACKUP_FORMAT`: restore reads a
missing key as no rows, so a file from before the summer tables still restores.
**Ideas are the one exception to never overwriting.** A Manual sync or
`db:reseed-ideas` rebuilds the board under new ids with the same keys, so a plain
insert would skip every idea on its key and keep the seed's statuses. Restore
matches ideas on key and writes back only the app-owned fields — status,
planned and done term, note, updated by and at; never the title or description,
which the Manual owns. `doneTermId` travels with `status` because `updateIdea`
writes them together, and a DONE without it would come back uncredited. It
writes only when the backup's copy is newer than the board's, or the board's has
never been changed by a person (`updatedByUserId` null — a sync bumps
`updatedAt` but never sets it), so a decision made after the backup survives.
Every overwrite is listed in the dry run and in the report. The rule is pure,
`planIdeaRestore` in `lib/ideas-reconcile.ts`, and `check:ideas` walks it.

### Automating it to Drive: blocked, and why

*History: the folder described here was deleted on 2026-09-24.*

The plan was sound and the setup is correct. `Social OS Backups` exists as a
sibling of the Manual's folder — not inside it, so the document sync never has
to filter it out — shared with `social-os-drive-sync` as **Editor** while the
Social Chair folder stays **Viewer**. That asymmetry is deliberate: a leaked
key that can only read the Manual is a nuisance; one that can delete it is an
incident.

**The permissions are right and the write still fails.** Verified against the
live folder with the real credential, which reports exactly what was intended:

```
Social OS Backups     canAddChildren: true
Social Chair     canAddChildren: false
(every event folder) canAddChildren: false
```

and then, on `files.create` into the folder it is allowed to add children to:

```
403 storageQuotaExceeded
"Service Accounts do not have storage quota."
```

**A service account has no Drive storage of its own.** Every file needs an owner
with quota, and a service account cannot own files in a personal My Drive. This
is not a misconfiguration — no amount of re-sharing fixes it. Google's own error
names the two escapes and **both require Google Workspace**: a shared drive, or
domain-wide delegation. The chapter is on a consumer `gmail.com` account.

So the choice is between:

1. **Keep the two-command habit.** No new credential. The known weakness is the
   one that motivated automating it: it works while the current chair is running
   things and decays the moment they are not.
2. **A user OAuth refresh token**, authorised once by the chair, with the cron
   writing to Drive *as that person*. It works on a consumer account and needs
   no new dependency or external account — Auth.js already does Google OAuth in
   this project. Scoped to `drive.file`, it can only touch files it created,
   which is a **narrower** blast radius than the service account's read of the
   whole Manual folder. The cost is a second credential class with a different
   failure mode: a refresh token can be revoked from the Google account screen
   without anyone touching this app, and the cron would then fail quietly —
   which is the same decay, relocated. Any build of this needs the failure to be
   loud: surfaced on `/api/health` and on the dashboard, not only in a log.

**Both rejected.** Option 1 keeps the decay the automation was for. Option 2 is
worse than it looks: a refresh token on the chair's personal Google account is
the same failure class as the OAuth client ownership problem this app already
warns about — it dies the year that person stops using the account, it fails
quietly, and the next chair has no way to know it existed.

### The resolution: put the backup in the app

**Settings → Backup, ADMIN only, one button.** It downloads the identical JSON
`db:export` produces, to whoever clicked, and records `lastBackupAt` and
`lastBackupBy` on the chapter settings row.

Three things make this better than either rejected option:

- **No new credential and no new external account.** Nothing to leak, nothing to
  revoke, nothing to inherit, nothing that outlives its owner's attention.
- **It works for someone with no terminal.** The next chair will not run
  `npm run db:export`. He will click a button, and only if something tells him
  to.
- **The dashboard nudge does the work the cron would have done.** Backing up was
  never the hard part; remembering was. A warning when the last backup is over
  30 days old, or when the schema has moved since — no write access to anything
  required.

The cost is that a human still clicks. That is the right trade against a
credential nobody is maintaining.

**`db:restore` stays a terminal operation.** Taking a backup should be one
click; overwriting the database should not be, and the asymmetry is the point.

Both paths build the payload from `lib/backup.ts` so they cannot diverge into
two formats, and both record `lastBackupAt` so a terminal export still clears
the nudge.

### `db:migrate` enforces it

The README asked a person to decide "have I backed up?" every time, which meant
it would eventually be decided wrong — and was, on `0010`, by the person who
wrote the rule down. So the tool decides instead: **`db:migrate` refuses when the
last backup predates the newest applied migration**, printing both timestamps,
and `--skip-backup` is the explicit override. Same reasoning as the mandatory
`--env`: an implicit default was the root cause, so it is closed in the tool
rather than in the documentation.

The check asks directly whether the migrations table and the `last_backup_at`
column exist, rather than inferring it from a caught error — a blanket
`try/catch` there would let a connection failure print "fresh database" and wave
the migration through. **A check that cannot fail is not a check.**

**Superseded 2026-09-24:** the backups folder is deleted, and with it the
service account's Editor grant. The in-app download is the backup. Nothing
should add a cron that writes to Drive — the quota error above still applies.

### The backup has to run against the schema before the migration

The procedure is export *then* migrate — so the export runs against the old
schema. When `0013` added `pre_doors_check` and the backup was taught to
include it (as it must: who walked the egress route is irreplaceable), the
export began failing on every database not yet migrated, with "relation does
not exist". The backup broke at exactly the moment it is required.

**`buildBackup` now checks which tables exist and exports a missing one as
empty** — a table the migration has not created holds nothing to lose. Every
table goes through the check, not just the new one, because the next migration
to add a table would hit the same trap. Verified read-only against production
before its migration: every table exported, `preDoorsChecks 0`.

This is the section 11 rule in action on the day it was written: the backup was
a new consumer of the schema, checked against "everything irreplaceable is
exported" but not against "the backup runs first".

## 10b. Server actions: read the result, or do not call it

**Every client call site goes through `useAction` (`lib/use-action.ts`).** It
reads `ok`, catches a rejection, and fires the success gesture — buzz, close,
refresh — only when the write actually happened.

This is a rule because it was already broken eleven times. A repo-wide audit
found the same defect written six ways: an action returns `{ ok: false, error }`,
the caller awaits it, discards it, and shows a full success. **In four of those
six the sibling call in the same file read the result correctly**, so it is
drift rather than ignorance — and the un-applied half was consistently the
destructive or recovery path. The worst was `undoDecisions`, which toasted
"Undid: Approved 20", popped the undo stack anyway, left twenty guests approved,
and destroyed the only record of what to retry.

Two further rules follow from it:

- **A failure result carries a reason.** `{ ok: boolean; error?: string }` is
  banned: it permits a failure with nothing to display, which is how a caller
  ends up displaying nothing. Use `{ ok: true } | { ok: false; error: string }`
  and let the compiler ask the question.
- **A `try { … } finally { … }` around an action is not error handling.** React
  error boundaries do not catch rejected promises from event handlers, so those
  fail with no boundary, no console entry, and no change on screen — the spinner
  simply stops. Fourteen of them existed.

### Errors go where the action's scope is, not where the click was

This is the rule for placing the next one, and it is more useful than the eleven
decisions it produced.

Most refusals in this app are about the *surface*, not the row — a term that
turned read-only, an event that no longer exists. Putting that message beside
the control that was clicked is two signals for one event, and by the time it
appears the row has already snapped back to where it was. So:

- **Board-wide or page-wide cause → one line at the top of the surface.** The
  roster's three actions, the handover checklist, the timeline checklist.
- **The failure genuinely belongs to one row → put it on that row.** The unpaid
  list's chase owner belongs to one inviter, and that is the row being looked
  at. It reuses the failure line the clipboard copy already renders rather than
  inventing a second vocabulary for failure on the same row.
- **A dialog or sheet that closes on success stays open on failure.** Closing
  *is* the success gesture, and a message that has to survive a close is a
  message nobody reads. The discard confirm and the import sheet both do this.

**Prevent the predictable failure rather than reporting it, where the surface
can cheaply know.** Every affordance guarded by the read-only term already does:
`canEdit`/`canAssign` is `ADMIN && !readOnly`, and the event's import controls
do not render at all in a past term. The messages above are therefore for the
residual cases — a term switched in another tab, a deleted event, an expired
token — not for the ordinary one. Where a surface cannot cheaply know before the
action fires, the message is the right answer and no affordance gymnastics are
warranted. **The guard stays the boundary regardless; an affordance is only an
affordance.**

`components/app/access-screen.tsx` had written this by hand, correctly, before
the helper existed. It is the precedent and is deliberately left alone.

**No lint rule enforces it.** ESLint cannot see that an awaited value is a
result object that should have been branched on, and writing a custom rule for
one repository with three users is not worth the maintenance. The convention
lives here instead, next to the module-scope rule, and the review question is:
*does every call site render the error somewhere?* A site with nowhere to put it
was never going to tell anyone.

## 11a. Skills and plugins: what to load, and when

**Standing rule: check the available skills *and plugins* at the start of every
phase, not once at project start.** The set changes between sessions, and the
cost of missing one is invisible until something ships worse than it needed to.

**Say which findings you verified and which you are relaying.** The audit that
produced §10b returned seventeen findings; three were fixed after reading the
code, two more were confirmed by opening the file, and twelve were passed on
unchecked. That distinction is worth more than the count, and one finding did
turn out to be stale — the smoke test's missing `else` branch had already been
written. An agent's report is evidence, not a verdict.

**They are two registries, and the obvious tool answers the wrong one.** The
`ListPlugins` tool queries the claude.ai organisation catalogue and returns
empty here, which reads as "no plugins" and is wrong: 29 plugins are installed
locally, under `~/.claude/plugins/installed_plugins.json`, from five
marketplaces. That file is the authoritative answer for this machine. The rule
already written down — *the authoritative answer is what you can actually
invoke, not what you remember or what a search returns* — extends to trusting a
listing tool that is answering a different question.

This has already cost something. `dataviz` was reported unavailable when it was
in fact present; loading it changed the work materially — it caught a dual-axis
chart (the single worst charting mistake) and a contrast defect that would have
made the daily-arrivals columns nearly invisible against this app's own surface,
because `--hairline` measures 1.29:1 there. Both were real. Neither was visible
without the skill.

### Load these, before this work

| Before | Load | Why |
| :-- | :-- | :-- |
| Drive document sync | `security-review` | A service-account credential, a cron endpoint reachable from the internet, and document content fetched from an external service and then rendered as HTML. Secret handling, SSRF, and injection all live here. |
| Drive sync status panel | `impeccable` | UI. |
| Beverage calculator, Equipment | `impeccable` | The calculator is the most input-heavy screen in the app. |
| Beverage calculator | `dataviz` | Bulk-vs-store comparison, cost per serving, standard drinks. Charts, and the ABV figure is a hero number. |
| Pre-doors checklist, Analytics | `dataviz` | The chart-heavy phase. Non-negotiable. |
| Pre-doors checklist | `design:accessibility-review` | Used one-handed, in a dark house, at 9:45 PM. The one screen where an a11y pass earns its keep. |
| Ticketing: ingest API, key storage | `security-review` | The highest-risk surface in the app: a public endpoint, hashed API keys, rate limiting, and a privacy boundary that must not leak. |
| Brother ordering in the roster | `impeccable` | UI; the weighted score itself is arithmetic already specced. |
| Any phase touching UI | `impeccable` | Standing practice since phase 1. |
| Any chart, anywhere | `dataviz` | Standing practice since phase 3. |
| Before merging a large phase | `code-review` | Catches what a self-review will not. |

### Plugins, audited separately

Twenty-nine are installed. Most are skill bundles already covered by the table
above (`impeccable`, `dataviz` via the bundled skills, `code-review`,
`security-review`). The ones that are genuinely additional:

| Plugin | Use it for | Why |
| :-- | :-- | :-- |
| `claude-security` | Before the ticketing ingest endpoint ships | Its scan orchestrator runs a multi-agent pass and produces patch files rather than a list of concerns. Worth the tokens **once**, on the one public unauthenticated surface — not on the rest of the app. |
| `pr-review-toolkit` | Any phase with error handling or fallbacks | `silent-failure-hunter` specifically. Three unguarded clipboard writes shipped in this app before anyone noticed; that is exactly its target. |
| `commit-commands` | Never | Commit messages here carry the reasoning, and this project's are written by hand for that reason. |
| `feature-dev`, `code-modernization` | Never | Greenfield app, six months old, one spec. Nothing to modernise, and `feature-dev`'s explore-plan-build loop duplicates what SPEC.md already fixes in advance. |
| `plugin-dev`, `agent-sdk-dev`, `skill-creator`, `hookify` | Never | Tooling for building tooling. This is a Next.js app. |
| `ponytail` | Standing, already active | Its ladder is why the weights editor reused the Brothers sheet instead of taking a new route, and why `browser-store` got one shared fix rather than a workaround at the call site. |
| `claude-mem`, `gsd:*` | Never — see below | Already rejected as source-of-truth fragmentation. Re-confirmed: both are installed and both would compete with SPEC.md. |
| `ralph-loop`, `playground`, `project-artifact` | Never | Autonomous looping, sandboxes, and artifact publishing. This app deploys to Vercel from a branch. |
| `humanizer` | Never | Added 2026-09-06. It rewrites text to read as less machine-written. The copy here is governed by the Manual's vocabulary and PRODUCT.md's voice — terse, imperative, no apologies — which is a stricter and more specific constraint than "sounds human". A second rewriting pass would fight it. |

Connector-backed plugins (Airtable, Slack, Twilio, Stripe-adjacent
finance, legal, sales, marketing, bio-research, market data, LSEG, Carta) are
listed in the session but **their MCP servers are unauthenticated here**, so
they are not merely wrong-domain, they are not callable. Two more —
`desktop-commander` and `pdf-viewer` — are configured and currently fail to
connect. None of that changes any decision; recorded so an empty tool call is
not mistaken for a missing capability.

### In the repository, for whoever maintains it next

The skills and plugins above were installed on one machine. What travels with
the repository instead:

- **`AGENTS.md`** is the one instructions file every coding assistant reads:
  the hard rules, working safely, the known pitfalls, what each review checks
  (the substance of `impeccable`, `dataviz`, `accessibility-review`,
  `code-review`, `security-review` and `silent-failure-hunter`, for tools
  without them), and why the key decisions are what they are. `CLAUDE.md`
  imports it; Codex, Cursor, GitHub Copilot and Windsurf read it directly; Gemini
  CLI reads it through `.gemini/settings.json`.
- **`.claude/skills/`** holds this project's procedures as Claude Code skills:
  `production-change`, `change-a-standard` and `ui-review`. None of the
  installed skills above was project-specific, so these were written from the
  rules this build followed. They are plain markdown, readable by any tool.
- **`.claude/settings.json`** asks before production migrations, restores,
  reseeds, `sync:change-log` against production, and `git push`; it keeps
  `.env.local` and `backups/` unread. A committed `ask` rule applies without
  the folder-trust step, and a personal "don't ask again" cannot outrank it. It
  also offers the `impeccable` and `pr-review-toolkit` plugins; each person
  accepts the install once. **`impeccable` is pinned** to the commit this build
  used (3.9.1, `44c27a7`), through a marketplace declared in the file itself, so
  nothing pushed to its repository later can ride in on this recommendation;
  moving to a newer version is a deliberate edit to that `sha`. Its source is
  the full HTTPS address: the `owner/repo` shorthand clones over SSH, which
  fails for anyone without a GitHub SSH key. Proven by a real install into a
  scratch configuration: 3.9.1, at that commit.
  `pr-review-toolkit` is Anthropic's own, from the official marketplace, and
  stays on the latest.
- **`npm run db:where`** prints the host and branch of each database variable,
  never the credentials: the safe answer to "preview or production?" while
  `.env.local` stays unread.
- **Installed by hand, when needed:** `claude-security`, before the ticketing
  endpoint ships: `/plugin install claude-security@claude-plugins-official`.
  `code-review`, `security-review` and `dataviz` are built into Claude
  Code. `design:accessibility-review` came from the desktop app's Design
  plugin; its substance is in the `ui-review` skill and `AGENTS.md`.
- **`docs/ai-assistants.md`**, shown in the app under Settings → Working on
  the code, sets up an assistant for a chair who is not a developer, with the
  first message to paste in every session.
- **The tour and the guide.** A first sign-in gets a seven-screen tour of the
  model (a viewer gets the read-only version); a returning operator gets what
  changed since his last visit, from `docs/CHANGELOG.md` and the Manual's
  Change Log. `docs/guide.md` covers every page, opened by the ? beside each
  page's title; `check:guide` fails when a page has no section or no ?. The
  tour is versioned (`lib/tour.ts`): anyone who took an older version gets the
  current tour once, instead of the list of changes. The changes a returning
  operator sees start on the day of his last visit, inclusive: a line seen twice
  is harmless, a line missed is not.

### Considered and rejected, with reasons

Recorded so a future session does not relitigate them.

- **`gsd:*`** — a complete planning system. This project's plan is this document
  and a phase rhythm that works. A second planning system would fragment the
  source of truth, which is the one thing the precedence rule exists to prevent.
- **`claude-mem:*`** — session and memory tooling. Project memory already lives
  here and in the operator's memory directory.
- **`superpowers:brainstorming`, `writing-plans`** — the spec exists and design
  decisions are made by the Social Chair in conversation, not derived.
- **`superpowers:using-git-worktrees`, `subagent-driven-development`,
  `dispatching-parallel-agents`** — one developer, one branch, sequential
  phases. Coordination cost with no parallelism to buy.
- **`superpowers:test-driven-development`** — the repository has no test runner.
  Introducing one is the Social Chair's decision, not a side effect of a phase.
  Current practice is the real-browser smoke test plus direct tests of pure
  logic where real data cannot exercise it, which is what caught the flag-logic
  gaps.
- **`data:*` (`build-dashboard`, `create-viz`, `sql-queries`, …)** — aimed at
  ad-hoc analysis and BI tooling. Analytics here are hand-built React over
  Drizzle, and `dataviz` already governs chart design. Two chart methodologies
  would disagree.
- **`engineering:*`** — generic guidance that this document and `CLAUDE.md`
  already cover more specifically. `deploy-checklist` in particular is weaker
  than what exists: explicit-target migrations, `/api/health`, and the smoke run.
- **Strix pentesting (`api-security-testing`, `owasp-top-10-testing`, …)** —
  disproportionate for one key-gated endpoint on a three-user app, and they need
  a running target. Revisit **only if** the ingest endpoint is ever opened to
  unauthenticated traffic.
- **`artifact-*`, `web-artifacts-builder`, `canvas-design`, `algorithmic-art`,
  `theme-factory`, `design`** — for claude.ai artifacts and static design
  pieces. This is a deployed Next.js application.
- **`docx`, `pptx`, `xlsx`, `pdf`** — for authoring documents in a session. The
  app generates its own PDF in the browser with jsPDF. `xlsx` becomes relevant
  only if the equipment pull list is ever wanted as a spreadsheet; `pdf` only if
  something needs to *read* one.
- **`mcp-builder`** — not building an MCP server.
- **Domain plugins** (Twilio, Airtable, Slack, Stripe-adjacent finance,
  legal, sales, marketing, bio-research, market data) — wrong domain entirely.

### Work still outstanding, for the mapping to stay honest

- **Brother ordering in the roster builder** — **built.** `Brother.competency`
  and `Brother.voluntaryHelp` now exist (migration `0010_brother_scoring`), so
  the backup export carries them; it selects whole rows and picked them up with
  no change. See *Brother ordering* in §3 for the decisions the build settled.
- **`PacingCurve`** as a stored table. The forecast computes from guest rows on
  demand instead, which is simpler and always current. The table stays unbuilt
  unless a reason appears; recorded so its absence reads as a decision.
- **The Drive backup cron** — blocked, not deferred. See §10a.

## 12. Known data discrepancies

The standing rule: **the guest list sheet wins over the Manual's summary table**, and any disagreement is reported rather than silently reconciled. Record your own chapter's discrepancies here.

## 13. For the next chair

*Start here. This section names roles, never people: who holds each role is
data in the app (Settings → Terms, Accounts, Integrations).*

### Built for the next ten chairs

**The rule.** Nothing may go stale because a person left, a year passed, or a
document was updated. So:

1. **What changes yearly reaches the app without a developer** — synced from
   Drive, or edited in the app.
2. **What changes rarely is edited in the app, and the app notices the Manual.**
   A standard the app holds the working copy of is changed in the app and
   recorded in the Manual; a change made in the Manual first is detected on
   sync and raised in Sync review. No developer is needed for either.
3. **No person, year, or account name in application code or UI copy**, except
   as data. `npm run check:durability` enforces it in `npm run verify`; its
   short allowlist gives a reason for each entry.

| Dataset | Source | Tier | Kind | How it reaches the app |
| :-- | :-- | :-- | :-- | :-- |
| Job posts, party and darty | Manual, Job Structure & Roster | Rarely | Mirrored | Sync engine: editable in the app or the Manual |
| Annual Party Calendar | Manual, the calendar table | Yearly | Mirrored | Sync engine |
| Equipment, in-house and rental | The app (the Drive docs were retired 2026-09-27) | Every party | App-owned | Edited on the Equipment page, with a history of every change; the report uploaded to the Equipment & Stock Reports folder is the offline copy |
| Beverage inputs: prices, sales tax, deposit, shipping, protection | Beverage doc | Yearly | Mirrored | Sync engine; the doc's own derived figures are checked on its Reference page |
| Ticket tariff, the standard | Manual, Party Info | Yearly | Mirrored | Sync engine; each event keeps its own copy |
| AP password pool | The Greens | Yearly | Mirrored | Synced; a new name waits for an ADMIN; names added in the app are pasted into the doc |
| Runway, event-day checks and pre-doors, risk calls, shift times, summer steps, handover steps | The app; the Manual is the written record | Rarely | App-owned | Edited in Settings → Standards; each change is recorded in the Manual and its Change Log. A change to the Manual's section is raised in Sync review |
| The Manual itself, and the ideas | Drive | Often | Reference | Synced daily, versioned; the ideas board follows the Footprints table |
| Each event's own tasks, posts, checklist and tariff | The app | Every event | App-only | Edited per event; never mirrored |
| Roster assignments, guests and decisions, the stock ledger, access, handovers, plans, idea statuses, custom metrics, the post log | The app | — | App-only | Edited in the app |
| The banned list | The app | — | App-only | **Never mirrored to a shared document** |
| Terms, accounts, integrations, Drive document ids | The app | Yearly | App-only | Settings |

### Always in sync, defined

The Manual is the written description and justification of the app; the app is
the Manual applied. A chair may edit either. **"Always in sync" means every
difference between a document and the app is caught and is one step from
resolved** — not that the app writes to Drive. The Drive service account stays
read-only.

- **Three versions per item.** For each mirrored dataset the app keeps the last
  version both sides agreed on (`sync_state`). Each sync compares the document
  and the app against it: only the document changed → apply to the app, one
  click; only the app → the app hands over the text to paste and where it goes;
  both the same way → nothing; both differently → a conflict, the chair
  chooses; removed on one side → remove on the other, with a reason. An item
  gone and a similar one new is offered as a rename.
- **Resolved at the moment of the edit.** An edit to a standard in the app shows
  "Now add this to the document" at once, and stays in Sync review until the
  next sync finds the document matching.
- **Justified.** After the baseline, every amendment and removal carries a
  one-line reason, who and when, and a code. The app drafts the line for the
  Manual's **Change Log**; the change stays open until a sync finds the code
  there. Prose is summarised as "Description reworded": the full before and
  after live in the app's history, not the Change Log.
- **The first comparison is the baseline, not amendments.** The differences
  present when a dataset is first compared are recorded, each with a
  fingerprint of both sides. Applying one of those adopts the document's
  existing wording: it needs no reason and writes no Change Log line. Any
  difference that appears later — or a baseline one that has since changed —
  needs a reason and a Change Log entry, whether or not the first alignment has
  finished. One unresolved difference never holds a dataset in its baseline.
  The Change Log starts after the baseline.
- **The operator is named, never assumed.** A change is credited to the
  operator who made it, as "Br. Name" when they are on the roster. A script
  that records or re-credits a change must be given `--operator=<email>`
  (`npm run sync:change-log`); it is never credited to the term's chair.

### App-owned standards: the app is the working copy, the Manual the record

Six standards are not mirrored item by item, because the Manual keeps them as
prose that is not restructured for parsing: the **runway** (Planned Event
Timeline), the **event-day checks** and pre-doors checklist (T−0 · Event day
Timeline), the **risk calls** (Risk Management & Safety), the **shift times**
(Job Structure & Roster), the **summer steps** (Phase 0: Pre-Rush Season
Planning) and the **handover steps** (Handing Over the Role).

- **The app holds the working copy.** Each is edited in Settings → Standards. Code
  in `lib/seed-data/` seeds a fresh install only and never overwrites an
  in-app edit; `db:reseed-tasks` and `db:reseed-risk-calls` refuse once the
  standard has been changed in the app, and `db:reseed-job-posts` once the job
  posts have been synced.
- **Every change is recorded in the Manual.** Saving one, additions included,
  asks for a reason and opens *Record this in the Manual*: the section, a
  ready-to-paste sentence in the Manual's style, and the Change Log line with
  its code. Closing it defers, never skips: the change stays in Sync review
  until a sync finds its code in the Change Log. The sentence
  (`lib/owned-sentences.ts`) says "add" when the Manual's section has no line
  with the old title — the app's own title for a step is not always the
  Manual's wording (`lineInManual`) — and is written in the Manual's style:
  no "- [ ]" checkbox, no "(SC)" owner, no list marker, all of which paste as
  literal symbols. Sync review shows the instruction as the label and copies
  only the line, with bold as bold. `sync:change-log repaste` rewrites the text
  of an open change recorded before this, never one already logged: what was
  pasted is the record. `check:manual` holds both rules against the mirror and
  every seeded standard.
- **Why a change is still open** (`whyOpen` in `lib/sync-engine.ts`): Sync
  review names the code it looked for and the Change Log row nearest in
  wording: a code one or two characters off (a typo), this change's words under
  a code no change has, or another change's own row (a party and a darty task
  can differ by a word). Changes sharing one paste text show it once, with
  every Change Log row they need. *Mark as resolved* comes after that, and
  closes a change as RESOLVED only with a one-line reason, kept with who and
  when and listed under *Resolved by hand*.
- **The other direction.** Each section is hashed on every Manual sync. When
  one changes and no app change is waiting to be recorded there, Sync review
  says "The Manual's {section} section changed on {date}. Check whether the
  app's {section} needs the same change," with a link to its editor and a
  *No app change needed* button — for a typo fix, say — that takes the
  section's current text as its new baseline, closes the item, and records who
  said so and when.
- **Formatting is never a change.** The section hash ignores whitespace and
  blank lines, emphasis, escapes, heading anchors and levels, list markers and
  numbering, a table's separator row, and the section note; `check:manual`
  asserts each.
- **The recording is not flagged.** When a change is waiting in a section and
  its Change Log code appears, that section's change is taken to be the
  recording: the item closes and the new text becomes the baseline.
- **Per-event edits never prompt.** An event's own tasks, posts, checklist and
  tariff are its own and are not mirrored.
- **The limit, plainly: the app verifies the Change Log line, not the prose.**
  It cannot read the Manual's prose for meaning, so it cannot tell whether the
  sentence pasted into the section says what the app now does. A chair who
  adds the Change Log line and not the sentence leaves the Manual behind the
  app, and the app cannot tell. The note under each of the six headings tells
  the next editor that the app holds the working version and that changes are
  recorded there and in the Change Log. Every note, and the two sentences that
  state this model, are in Settings → Sync review → *Keeping the documents
  readable* (`lib/sync-notes.ts`), so a chair who breaks one can restore it;
  [`docs/manual-text.md`](../docs/manual-text.md) only says so.
- **A document that can't be read never looks like a deletion.** A section that
  fails to parse is reported as "couldn't be read" with the reason; the app keeps
  its last good copy and reports no differences for it.
- **One review screen**, Settings → Sync review, behind one dashboard line.
  That line, and Settings' count, are kept on the settings row from the last
  full comparison with a fingerprint of what it read (`syncFingerprint` in
  `lib/sync.ts`: the documents' hashes, the standards, the agreed versions, the
  recorded changes, the acknowledged sections, the Drive ids, and the deployed commit), and recomputed
  only when the fingerprint moves; *Sync now* clears it. The comparison
  itself parses every document and the whole Manual, and had reached seconds
  on a ten-year Change Log, on every admin render.
- **Apply to upcoming events** is separate and deliberate: it lists exactly what
  would change and never touches a post someone is assigned to, or an event
  whose guests were priced at the old tariff, without naming it first.
- **Drive documents are settings.** Settings → Documents holds each synced
  document's Drive id; a sync that finds the document trashed, moved out of the
  folder, or a newer one with the same title beside it raises an alert with the
  id to switch to.

### What is built

The app runs the Social Chair's year end to end:

- **The year's shape.** Summertime Planning (checklist, ideas board with the
  chain of chairs, idea generator, brainstorm export, the plan) and the
  Dashboard's calendar: every party past, scheduled, planned, and last year's
  not yet scheduled, with alerts four weeks out.
- **Each party's runway.** Create event (pre-filled from the calendar), the
  T−14 to T+1 timeline generated from the Manual, the roster and its Messenger
  and PDF exports, risk calls, the pre-doors checklist, the AP password.
- **Guests.** Import from CSV or a Google Sheet, triage in batches, the unpaid
  list, the pacing forecast, the banned list and its scanner check.
- **Supplies.** The beverage calculator (shipping protection, multi-spirit
  plans, the case against the store), the stock tracker, equipment and
  decorations with a history of every change, the pull list, and the equipment
  and stock report.
- **The record.** Analytics this term and all time, event figures with their
  data-quality notes, custom metrics a chair defines as a formula over an
  event's figures, the Reference section synced daily from Drive with version
  history.
- **Learning what works.** Arrival history: when each event's invites came in,
  the typical curve across past events, and a live overlay against it while
  invites are open. Insights say what the history supports and on how many
  events. The post log records what was posted for each event and when, which
  is how the app starts to learn which posts move invites. Tactics: a promo
  tried at a party is written down as a bet before doors (what, for whom, the
  hypothesis and its target, the baseline events), read out after against the
  baseline with its cost and net revenue, and judged with a one-line reason;
  the hypothesis and baseline lock at doors. Every tactic ever run is in
  Analytics → Tactics log, failures included, with a running record per type.
  The door figures a chair enters after doors close (door girls, door guys,
  sorority girls, free entries) stand in for attendance until the scanner.
- **Each event its own.** An event's tasks, posts, pre-doors checklist and
  tariff can be edited for that event alone; the standard is untouched.
- **Keeping the standards true.** Settings → Sync review keeps the mirrored
  standards in step with the Drive documents; Settings → Standards holds the
  six app-owned ones, each change recorded in the Manual and its Change Log.
- **Keeping it alive.** Access requests, backups in the app, the morning push
  digest, terms that roll over in one confirmation, the account list, and a
  handover record for every change of chair.

### Deferred, and why

- **The ticketing endpoints** — `POST /api/ingest/guests`,
  `GET /api/export/approved-guests`, and hashed, revocable keys. They wait on
  the ticketing system's owner: the contract has to be agreed with them, not
  guessed. Settings → Integrations records the system and its owner, renders
  [`ticketing-integration.md`](ticketing-integration.md), and builds the
  prompt and the first message to send. Until it is live, import the CSV
  export on the event page; that path is never removed.
- **In-app AI, not built — a future chair may add it.** The Manual's
  Footprints ask for a poster generator and an AI decoration simulator. Both
  need an AI provider's API key, which is a paid external account: a billing
  account someone owns, another item on the Handover checklist, and a running
  cost. That is why they are not built, not a rule against them. Until then the
  brainstorm export and the Integrations prompt work with whichever assistant
  the chair already uses, with no key in the app.
- **Never, by decision:** a door scanner (the ticketing system owns it),
  multi-chapter, brother accounts, more than three operators.

### Known limits — the free plans

- **One notification a day.** Vercel Hobby runs each cron at most daily,
  somewhere within its hour: the digest goes at 12:00 UTC, the Drive sync at
  09:00 UTC. No reminders during the day; the digest names the times instead.
- **The Vercel project cannot change hands.** Handover is a redeploy under the
  incoming chair's own account, **before they commit anything** — a Hobby
  project only deploys its owner's commits. [`docs/vercel-handover.md`](../docs/vercel-handover.md)
  is the runbook, step by step; done in its order, the app keeps the address
  `your-app.vercel.app`, so Home Screen apps and notifications keep working.
- **Neon's free restore window is about seven hours.** The in-app backup
  (Settings → Backup) is the real one; the dashboard asks for it every 30 days
  and whenever the schema changes, and `db:migrate` refuses without it.
- **A Drive service account cannot write to a personal Drive**, so backups are
  downloaded by a person, not pushed by a cron.
- **iPhone notifications** need iOS 16.4 or later and the app opened from the
  Home Screen.
- **PDFs** use a built-in font that covers Western European text only: Greek
  letters and symbols are mapped to their nearest equivalent (the chapter prints Chapter).
- **Forecasts need history.** The invite forecast needs two past events with
  timestamped submissions, and trusts itself at five clean ones. Show rate
  needs the scanner's check-ins.

### What each year needs

All of it is on the summer checklist:

- **Re-verify the Beverage doc's prices in Drive.** The calculator reads them
  on the next sync; nothing to deploy.
- **Update The Greens and approve the new names** in Settings → The Greens.
- **Update the equipment in the app**, and upload the equipment and stock
  report to the Equipment & Stock Reports folder.
- **Update the dependencies and Node with Claude Code**, keep
  `npm run verify` green, and deploy. Vercel retires old Node versions.
- **Create the next term** in Settings → Terms before the current one ends;
  the dashboard warns a month out, and loudly if no term covers today.

**When the Manual changes:** nothing, usually. What the app parses follows on
the next sync. If one of the six app-owned sections changes with no app change
waiting to be recorded there, Sync review names the section and the date: make
the same change in Settings → Standards (and record it), or mark it *No app change
needed*.

**If a Drive document is replaced rather than edited,** its new id goes into
Settings → Documents, which also raises an alert when a sync finds the old one
trashed, moved, or a newer one with the same title beside it.

### The handover runbook

A handover is created when the active term names a different Social Chair
than the term before it — outgoing and incoming come from the terms. A chair
who continues gets no handover; the page says so and points to the summer
checklist. Everything is in **Settings → Handover**, with progress kept, a
dashboard warning while it is half done, and every past handover readable
below it. In short:

1. **Take a backup** (Settings → Backup) before anything else.
2. **Create the new term** in Settings → Terms with the incoming chair on it,
   and make it active. That opens the handover.
3. **In the app:** add the incoming chair as ADMIN, confirm they signed in,
   write your row in the Manual's Footprints table (drafted for you from the
   ideas board), and demote yourself to VIEWER — **last**.
4. **Accounts:** one step per account in Settings → Accounts, the app's and the
   role's. Marking a step done makes the incoming chair its owner. The Vercel
   step shows [`docs/vercel-handover.md`](../docs/vercel-handover.md) in the app,
   part by part, each naming which chair does it; the repository file is the
   same text, readable when the app is not. Its Part C is reversible until the
   old project is deleted, in the same sitting, because two live projects
   would delete each other's notification registrations. **Close the outgoing
   chair's access** is its own step: the credentials are always rotated, and
   the outgoing chair's named access is removed unless he is the confirmed
   technical steward.
5. **Technical steward:** a role, not a person, recorded in Settings →
   Accounts with its holder: a second Owner on Google Cloud, member on Neon,
   collaborator on GitHub, Viewer in the app, with two-step verification on
   every account holding this access. Each handover has a step where the
   incoming chair confirms the steward or removes them.
6. **Incoming chair:** record the house's equipment in the app, integrate the ticketing
   system (Settings → Integrations), turn notifications on, and set up a coding
   assistant (Settings → Working on the code).

The closing, steward and coding-assistant steps are part of the handover
standard, an app-owned standard: they were added through Settings → Standards,
each with its reason and Change Log line, and a step added while a handover
is open joins it. A step that links to `docs/<file>.md#<section>` shows that
section of the file in place. **Any text a chair must paste into a document
reaches him in the app**, in Sync review or a runbook, never only in a
repository file.

The outgoing chair can add, edit or remove steps on their handover; the
template and past handovers are untouched. The next summer starts on the ideas
board, where the outgoing chair's unfinished projects wait in the chain.
