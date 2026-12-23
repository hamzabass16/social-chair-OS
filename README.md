# Social OS

**The whole job of a fraternity Social Chair in one app, so the next chair inherits it instead of rebuilding it.**

Every year the job changes hands, and what the last chair knew sits in long
documents, spreadsheets and a group chat. Social OS turns that into a working
system: a two-week plan for every event, who works which post, who is on the
guest list, what to check before the doors open, and a handover checklist for
the next chair.

Free and open source (MIT). One copy serves one chapter.

```mermaid
flowchart LR
  A["14 days before<br/>Stock and equipment"] --> B["7 days before<br/>Guest list"]
  B --> C["2 days before<br/>Who works which post"]
  C --> D["On the night<br/>Safety checks"]
  D --> E["After<br/>Results and lessons"]
  E --> F["End of term<br/>Handover to the next chair"]
```

## What it does

| The problem | What the app does |
| :-- | :-- |
| The plan is rebuilt for every event | Builds a dated two-week timeline from the chapter's own manual |
| Hundreds of guest submissions to read | Flags duplicates, junk and price mismatches, and groups the rest for quick decisions |
| Filling every post on the night | Assigns people to posts and shifts, then exports the list to the group chat or a PDF |
| Safety checks live in someone's head | A pre-doors checklist, with who did each check |
| No one knows if the last event worked | Compares events side by side and says which figures to distrust |
| The chair graduates and the knowledge goes | A handover checklist, an in-app guide and a record of every change to the rules |

The full list is under [What is built](#what-is-built).

## Before you use it

- **Setup needs some technical comfort.** You create free accounts with Neon,
  Google Cloud and Vercel, and follow [First run](#first-run). There is no
  hosted version to sign up for.
- **Your organisation's rules come first.** The beverage and pricing documents
  in `context/` are invented test data that prove the arithmetic. They are not
  advice, and they do not follow every organisation's policy. For example,
  members of the North American Interfraternity Conference
  [do not allow alcohol above 15% ABV](https://nicfraternity.org/policy-prohibiting-alcohol-above-15-abv/)
  unless a licensed third-party vendor serves it. Replace them with documents
  that meet your national, campus and local rules.
- **Guest lists are personal data.** Keep your copy private and give access
  only to the people who run the event.

**Everything in `context/` is an invented example**: the Manual, the beverage
spec, the job lists, The Greens and the four demo guest lists. They contain no
real member, guest, house or chapter. Replace them with your own (see
*Make it yours* below).

## How it is built

Next.js 16, TypeScript, Postgres and Drizzle, with Google sign-in limited to
the people you allow. Three choices worth a look if you are reading the code:

- **The manual is the source of truth.** The app reads the chapter's own
  document, shows every difference between the two, and never overwrites either
  one silently ([`lib/sync-engine.ts`](lib/sync-engine.ts)).
- **Every figure says how far to trust it.** Totals name the events they cover,
  and flagged figures are never added up ([`lib/insights.ts`](lib/insights.ts)).
- **The rules are tested.** `npm run verify` runs the check scripts, a build,
  and every page in a real browser at phone and laptop width
  ([`scripts/verify.ts`](scripts/verify.ts)).

## Who made it

Social OS was created by **Hamza Bassatne**
([@hamzabass16](https://github.com/hamzabass16)), a former Social Chair, who
designed it, wrote the specifications and reviewed the work. The code was
written with Claude Code. [`context/SPEC.md`](context/SPEC.md) is the
specification it was built from.

Found a problem or have an idea? Open an
[issue](https://github.com/hamzabass16/social-chair-os/issues).

## Contents

[Make it yours](#make-it-yours) ·
[What is built](#what-is-built) ·
[Stack](#stack) ·
[First run](#first-run) ·
[Deploying to Vercel](#deploying-to-vercel) ·
[Working on the code](#working-on-the-code) ·
[Handing over](#handing-over-to-the-next-social-chair) ·
[Commands](#commands) ·
[Notes](#notes) ·
[License](#license)

## Make it yours

1. **Name it.** Set these in `.env.local` and in Vercel. None is a secret.

   | Variable | Example | Used for |
   | :-- | :-- | :-- |
   | `NEXT_PUBLIC_APP_NAME` | `ΣΧ Social OS` | Tab title, Home Screen name, sidebar |
   | `NEXT_PUBLIC_CHAPTER_NAME` | `ΣΧ Example Chapter` | Sign-in page, page description |
   | `NEXT_PUBLIC_CHAPTER_NAME_ASCII` | `Sigma Chi, Example Chapter` | PDF headers (Helvetica cannot draw Greek) |
   | `NEXT_PUBLIC_OPERATOR_ROLE` | `Social Chair` | The role the app is for |
   | `NEXT_PUBLIC_HOUSE_TIME_ZONE` | `America/Chicago` | Every date, deadline and T-date. Default `America/New_York` |
   | `NEXT_PUBLIC_CURRENCY_CODE` | `CAD` | Optional code after ticket prices ("$5 CAD"). Default none ("$5") |

2. **Write your Manual.** `context/the-manual.md` is the example. Keep its
   headings and the column headers of its tables (job posts, calendar, Party
   Info, Footprints): the app parses them. Put your own copy in Google Drive
   and point Settings → Documents at it to have the app sync it daily, or edit
   the file in the repository.
3. **Replace the example data.** `context/beverage-management.md` (prices and
   suppliers; the example shops and prices are invented), `context/the-greens.md`
   (your after-party password pool), `context/guestlists/` (delete the demo
   lists, or import your own past events from the event page), and the three
   drawings in `public/floorplans/`.
4. **Your icon.** `node scripts/generate-icons.mjs` draws the app icon. Swap the
   `glyphs` function for your letters as SVG paths and run it again.
5. **Follow *First run* below** to create the database, the Google sign-in and
   the Vercel project.

Built and maintained with coding assistants: [`AGENTS.md`](AGENTS.md) is the
rulebook any of them reads first, and `docs/ai-assistants.md` walks a
non-developer chair through setting one up.

## What is built

- Design system as real tokens and shared components (see [DESIGN.md](DESIGN.md))
- Google sign-in restricted to an allowlist; ADMIN and VIEWER roles
- Terms with a term selector, and an event selector below it
- Brother roster: add, edit, deactivate, and rate competency and voluntary help
- Events: list with the seeded history, a four-step create wizard, edit and delete
- Timeline: one page per T-date from T−14 to T−0, generated from the Manual
- Reference: the Manual, beverage spec, floor plans and The Greens
- Drive sync: the Manual and beverage spec pull themselves from
  Drive daily, keeping the last good copy when a fetch fails and saying so on the
  page. The Greens syncs too, but its text is never kept: new names wait for an
  ADMIN, and the app shows only the approved ones
- Equipment: the house's equipment and decorations, and the rental shop list,
  held in the app like stock, with every change kept; the pull list for each
  event; and the equipment and stock report, uploaded to the Equipment & Stock
  Reports folder in Drive as the offline copy
- Sync review and Standards: the job posts, calendar, beverage inputs and
  tariff are kept in step with their Drive documents, every difference one
  step from resolved; the runway, event-day checks, risk calls, shift times,
  summer and handover steps are held in the app, each change recorded in the
  Manual and its Change Log (SPEC §13)
- Arrival history and insights: when each event's invites came in, the typical
  curve across past events, a live overlay while invites are open, and what the
  history supports, each figure with the events it covers
- The post log: what was posted for each event and when, beside its arrivals
- Per-event editing: an event's own tasks, posts, pre-doors checklist and tariff,
  without touching the standard
- Custom metrics: a chair-defined formula over an event's figures, shown beside
  the built-in ones
- Access management with self-service requests, the handover checklist, and a
  first-run tour
- AP password picker: draws from The Greens at the T−0 lock, never repeating one
  already used this term
- Guest triage: the queue batched by flag, bulk decisions inside a batch, one-key
  group discounts, free skipping, generous undo, and throughput measured
- Invite pacing forecast, with how far to trust it stated beside the number
- Job roster: assign brothers to posts and shifts, exported as Messenger text or
  a printable PDF. The assignment list is grouped by pledge class and ordered by
  the Manual's weighted score, with the breakdown behind a tap — advisory only,
  and the weights are editable
- Event detail: import a guest list from a CSV or a Google Sheet, or type the
  figures in; approval rate, revenue, automation rate, the invite curve, the
  inviter table, and a comparison against neighbouring events

- Unpaid list, grouped by inviter, with a chase list per brother and the one
  inviter nobody owns flagged
- Backups: one button in Settings downloads everything that cannot be rebuilt,
  the dashboard asks when one is due, and `db:migrate` refuses on a stale one
- Beverage calculator: batch count by batches or guests, finished ABV always
  shown, the spirit substitution table, City Liquor run with its coverage, bulk vs
  City Liquor, mixers, and every standard drink on site — each figure asserted against
  the verified beverage document by `npm run check:beverage`
- Pre-doors checklist: the Manual's T−0 checks in run-sheet order, each
  attributed to the brother who did it, the roster fill read rather than ticked,
  and one red-to-green state on the dashboard on the night
- Analytics, this term or all time: the conversion funnel as the hero (submitted,
  approved, paid, attended), every event side by side with flags in the cell,
  the inviter leaderboard, the guest mix event by event, and the operational
  figures. Each total says which events it covers; flagged figures are never
  summed
- Dashboard: what to know about the next party right now. A calendar of every
  party — past, scheduled, planned, and last year's not yet scheduled — with
  each runway as one band; cards by phase beneath it (stock and gear from T−14,
  the guest list from T−7, the roster from T−2, readiness on the night, the
  leftover count and results import after)
- Notifications: a morning digest by Web Push, ADMIN only and opt-in per device
  from Settings → Notifications, sent only when there is something to do
- The tour and the guide: a first sign-in gets a short tour of how the app
  works; the ? beside every page's title opens its section of the guide
  (`docs/guide.md`); a returning chair sees what changed since his last visit
  (`docs/CHANGELOG.md`)

Still to come: the ticketing integration, which waits on the ticketing system's
owner — the brief is [`context/ticketing-integration.md`](context/ticketing-integration.md).

The full plan is [`context/SPEC.md`](context/SPEC.md). **A new chair starts at
its §13, *For the next chair*:** what is built, what is deferred and why, the
free-plan limits, what each year needs, and the handover runbook.

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS v4 · Drizzle ORM · Neon
Postgres · Auth.js v5 (Google only) · Zod · date-fns · Framer Motion · Playwright
· Vercel.

## First run

**Node 24.** The Vercel project builds on 24, `.nvmrc` names it, and `engines`
refuses older. On a Mac, `nvm use` (or fnm) reads `.nvmrc`; nvm-windows does
not, so on Windows run `nvm use 24`, or install 24 from nodejs.org. Node 20
reached end of life in April 2026 and Vercel stopped building on it that
October; Node 22 ends in April 2027.

```bash
npm ci                            # not `npm install`; the lockfile is the record
cp .env.example .env.local
npx playwright install chromium   # only needed for `npm run smoke`
```

`npm ci` installs exactly what `package-lock.json` records and removes any
existing `node_modules` first. Reach for `npm install` only when you are
deliberately changing a dependency. The commands are the same in Terminal on a
Mac and in PowerShell on Windows; only setting an environment variable for one
command differs, see *Windows and macOS* under *Moving this repo*.

**Playwright's browser is not installed by `npm ci`.** It lives in a per-user
cache outside the repository, so a fresh clone — or a new machine — has none, and
`npm run smoke` fails with "Executable doesn't exist" before it loads a route.

### 1. Create the database

1. Sign in at [neon.tech](https://neon.tech) and create a project. The free tier
   is enough — this app holds a few thousand rows.
2. Copy the **pooled** connection string into `DATABASE_URL` in `.env.local`.

### 2. Create the Google OAuth client

1. In the [Google Cloud console](https://console.cloud.google.com), create a
   project, then go to **APIs & Services → Credentials**.
2. Configure the OAuth consent screen. **External**, and add yourself as a test
   user (or publish it — access is controlled by this app's allowlist, not by
   Google).
3. Create an **OAuth 2.0 Client ID**, type **Web application**, with these
   authorised redirect URIs:
   - `http://localhost:3000/api/auth/callback/google`
   - `https://<your-vercel-domain>/api/auth/callback/google`
4. Put the client ID and secret into `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`.

### 3. Fill in the rest of the environment

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Put the output in `AUTH_SECRET`. Any strong random value works, and a local one
need not match production.

**Do not use `npx auth secret`,** which older Auth.js docs recommend. The npm
package called `auth` is now the Better Auth CLI: it prints a
`BETTER_AUTH_SECRET` that this app never reads, and sign-in fails for want of a
secret that looks, at a glance, as though it was set.

Set `BOOTSTRAP_ADMIN_EMAIL` to the current Social Chair's Google address. That
address is admitted on first sign-in and becomes ADMIN; everyone else is added
from inside the app.

### 3a. Create a preview branch

In Neon, branch the database once and call it `preview`, then set `DATABASE_URL`
for Vercel's **Preview** environment to that branch's pooled string. Branch
deploys then run against a copy rather than production. Neon branching is on the
free tier.

Put both pooled strings in `.env.local` as `DATABASE_URL_PRODUCTION` and
`DATABASE_URL_PREVIEW`. `db:migrate` reads those by name and has no default
target, so a migration cannot land on the wrong branch by accident.

### 4. Migrate and seed

```bash
npm run db:migrate -- --env=production --yes
npm run db:seed
```

The seed is safe to re-run, and unlike `db:migrate` it deliberately has no
`--env` guard because **it is purely additive**. There is no delete, truncate,
drop, or overwrite in it: brothers are matched by name, the template tables are
only filled when empty, terms and events are looked up before inserting, and the
allowlist insert is `onConflictDoNothing`. Run against an already-seeded database
it is a no-op, so pointing it at the wrong branch costs nothing.

It creates the chapter settings, both terms, the roster read out of
`context/guestlists/summary-total.csv`, and the four historical events with their
headcounts computed from the guest list rows. It prints a note wherever the Event
Summary tab disagrees with the underlying rows.

### 5. Run it

```bash
npm run dev
```

### Moving this repo to another machine

Clone it. Everything the app needs is in the repository except three things, all
deliberately gitignored:

| Not in the repo | How to get it back |
| :-- | :-- |
| `.env.local` | Copy it across, or rebuild it from `.env.example` — that file is the complete list |
| `backups/` | Copy it across to keep the history. `npm run db:export` recreates the directory either way |
| `node_modules/`, `.next/` | **Never copy these.** `npm ci` and `npm run build` rebuild them |

```bash
git clone https://github.com/<owner>/social-os.git
cd social-os
nvm use                            # or install Node 24
npm ci
cp /path/to/old/.env.local .       # or rebuild it from .env.example
npx playwright install chromium
npm run verify
```

`npm run verify` is the check that the toolchain works from the new path, and it
belongs at the end of a move rather than on the list of things to skip. It starts
its own server for the smoke step, so stop anything already running on port 3100
first — it refuses to test a server it did not start.

Copying `node_modules` between machines carries platform-specific binaries —
`sharp`, the Rust resolver bindings, Playwright's browser — built for the wrong
operating system. Windows to macOS is exactly the case where that breaks, and it
breaks at runtime rather than at install, which is the expensive way to find out.

**Windows and macOS.** `.gitattributes` keeps text as LF in the repository
and in every working copy, so a chair on either system sees the same bytes and
no file as modified for its line endings. Everything else is the same on both
except three things: how Node 24 is chosen (above); how an environment
variable is set for one command — `SMOKE_SHOTS=/Users/you/shots npm run verify`
in Terminal, `$env:SMOKE_SHOTS="C:\Users\you\shots"; npm run verify` in
PowerShell; and the shape of that path. `git clone`, `npm ci`,
`npx playwright install chromium`, `npm run db:where` and `npm run verify` are
identical, and the first `npm run verify` on a new machine is the proof that
the toolchain works there.

## Deploying to Vercel

1. Push the repository to GitHub.
2. In Vercel, **Add New → Project**, and import it. The framework is detected.
3. Add every variable from `.env.example` under **Settings → Environment
   Variables**, with `NEXTAUTH_URL` set to the production domain.
4. Deploy.
5. Add the production callback URL to the Google OAuth client if you have not.

### Deploying a schema change

**Migrations do not run in the build.** A build has no business writing to the
database — a preview deploy from a branch would otherwise migrate production.
Applying a migration is a deliberate step you take, pointed at one environment:

```bash
npm run db:generate                        # after editing lib/db/schema.ts
npm run db:migrate -- --env=preview
npm run db:migrate -- --env=production --yes
```

**The target is mandatory and there is no default.** `db:migrate` reads
`DATABASE_URL_PRODUCTION` or `DATABASE_URL_PREVIEW` by name, prints the host it
is about to touch, and refuses production without `--yes`. This exists because
the old command used whatever `DATABASE_URL` happened to be in the local
environment, which put a migration on preview while production kept serving a
schema the code no longer matched — invisible until a page 500s on a missing
column.

Migrate **every** environment that needs it, and do it before pushing code that
depends on the new tables.

### After any deploy, hit `/api/health`

```bash
curl https://your-app.vercel.app/api/health
```

```json
{ "status": "ok", "schema": { "applied": 3, "expected": 3, "latestExpected": "0002_..." } }
```

`status` is `ok`, `drift`, or `unreachable`, and anything but `ok` returns 503
with a line saying what to do. This is the first thing to check after a deploy:
schema drift is otherwise discovered as a runtime error on whichever page
happens to touch the missing column first. The smoke test checks it too.

## Working on the code

The app is maintained with a coding assistant, by chairs who are mostly not
developers. **[`AGENTS.md`](AGENTS.md)** is the instructions file every
assistant reads: the hard rules, working safely, the known pitfalls, and why
things are the way they are. **[`docs/ai-assistants.md`](docs/ai-assistants.md)**,
also shown in the app under Settings → Working on the code, sets one up, with
the first message to paste in every session. Claude Code also loads the
project's skills from `.claude/skills/` and asks before any production write
or push, from `.claude/settings.json`.

## Handing over to the next Social Chair

**Settings → Handover** opens once the new term names the incoming chair
(Settings → Terms), with a step per account in Settings → Accounts and every
past handover below it; SPEC §13 has the runbook. Take a backup first. Beside it:

1. Sign in, go to **Settings → Brothers**, and update the roster: add the new
   pledges, and switch graduating brothers to inactive. **Never delete a
   brother.** Assignments and guest attribution point at those rows, so deleting
   one would destroy past rosters and the inviter leaderboard. Inactive brothers
   disappear from assignment pickers and stay in history.
2. Create the new term in **Settings → Terms** — it defaults from the last one —
   and make it active. Past terms stay visible, read-only.
3. Add the incoming chair to the allowlist as ADMIN, and set yourself to VIEWER
   so you can still answer questions about past years. They can also just sign in
   with Google and request access — it appears under **Settings → Access** with a
   count in the sidebar. **Nobody is emailed either way**, so tell them yourself.
4. Transfer the six external accounts below.
5. Update `context/` if the Manual has changed. It is the specification, and it
   is expected to be updated yearly by every successive Social Chair.

### Re-mirroring `context/` from Drive

The Reference section renders the copy the Drive sync keeps in the database,
pulled daily; the documents in [`context/`](context/README.md) are
**snapshots** of the Drive folder that a fresh install serves until its first
sync, and that the checks (`check:manual`, `check:beverage`, `check:ideas`)
run against. Nothing in the app reads them once a sync has happened.

Re-mirror them when the checks should follow a changed document, or before a
fresh install:

1. Export the changed document from Drive as Markdown and replace the matching
   file in `context/`. Keep the filenames as they are; the Reference pages read
   them by path.
1a. Run `npm run clean:context`. Drive's export escapes punctuation that was
   never markup, encodes in-cell line breaks as `&#10;`, and sometimes emits
   UTF-8 read as Latin-1 — none of which is legible when rendered. The script
   repairs all three and is safe to run twice. `npm run clean:context -- --check`
   reports what it would change without writing.
2. If a guest list tab changed, re-export the sheet and replace the CSVs in
   `context/guestlists/`.
3. Note any new disagreement between the Manual and the guest list sheet in
   [`context/README.md`](context/README.md). **The sheet wins**; the Manual gets
   corrected.
4. Commit and push. Reference does not change: it follows the sync. The
   checks do.

### The six external accounts

The app depends on six external accounts: the **Google Cloud OAuth client**,
the **Neon database**, the **Vercel project**, the **GitHub repo**, the **Google
Drive source folder**, and the **`social-os-drive-sync` service account**, which
holds Viewer on that folder and nothing else. All are owned by an individual,
not by the chapter. Transferring them is part of handover, and **Settings →
Handover** tracks every step — the last ones for the incoming chair, because
recording the house's equipment needs someone in the house.

### Handing over Vercel on the free plan

The app runs on Vercel's free Hobby plan, and a Hobby project **cannot be
transferred between people**: a transfer needs the source team's owner to be a
member of the target team, and Hobby teams cannot add members. The handover is a
redeploy under the incoming chair's own account.

**Follow [`docs/vercel-handover.md`](docs/vercel-handover.md), in its order.**
Settings → Handover shows the same file, part by part, naming which chair does
each. The incoming chair deploys a copy under a temporary name and checks it;
the outgoing chair removes `your-app.vercel.app` from his project and the
incoming chair adds it to his, which can be undone until the outgoing chair
deletes his project in the same sitting. Keeping that address is what keeps every Home Screen
app, notification and sign-in working; the runbook says what to redo if it
cannot be kept. No secret passes between the chairs: the incoming chair makes
every value himself, then removes the outgoing chair's access and old
credentials (Part D). New notification keys mean each device turns
notifications on again once.

**The technical steward** is a second person who can repair the app: a second
Owner on Google Cloud, member on Neon, collaborator on GitHub, Viewer in the
app, with two-step verification on. It is a role, recorded in Settings →
Accounts with its holder, and each handover asks the incoming chair to confirm
or remove them.

**Do this before the incoming chair commits anything.** A Hobby project only
deploys commits authored by its owner. The moment he commits code while the
project is still on the outgoing chair's account, his deploys are blocked.

**If the OAuth client's owner loses access to their Google account, sign-in
breaks for everyone and cannot be repaired without it.** Add the incoming chair
as an Owner of the Google Cloud project at
[console.cloud.google.com/iam-admin/iam](https://console.cloud.google.com/iam-admin/iam)
before you graduate, not after.

These transfers are deliberately manual. Automating them would mean storing a
credential able to modify IAM, billing, and repository ownership — a far more
dangerous secret than anything else this app holds. They are two-minute tasks
done once a year; the app's job is to make sure they aren't forgotten.

## Commands

| Command | What it does |
| :-- | :-- |
| `npm run dev` | Development server |
| `npm run build` | Build for production. Does **not** touch the database |
| `npm run db:generate` | Generate a migration after editing `lib/db/schema.ts` |
| `npm run db:migrate -- --env=<target>` | Apply migrations to `preview` or `production`. No default target; refuses on a stale backup unless `--skip-backup` |
| `npm run db:studio` | Browse the database |
| `npm run db:seed` | Seed settings, terms, roster, historical events |
| `npm run db:import-history -- --env=<target>` | Import the four historical guest lists, with quality flags |
| `npm run db:reseed-job-posts -- --env=<target>` | Fresh install only: refuses once the job posts have been synced |
| `npm run db:reseed-tasks -- --env=<target>` | Fresh install only: refuses once the runway has been edited in the app |
| `npm run sync:change-log -- --env=<target> <list|apply|credit|baseline>` | Change Log bookkeeping; anything credited needs `--operator=<email>` |
| `npm run db:reseed-ideas -- --env=<target>` | Reconcile the ideas board with the Manual's Footprints table |
| `npm run db:export -- --env=<target>` | Write a timestamped backup, its photo file and its document-history file, to `backups/` |
| `npm run db:restore -- --env=<target> --file=… --photos=… --versions=…` | Put one back, with its photos and document history. Reports first; needs `--yes` |
| `npm run typecheck` | Regenerate the typed routes, then TypeScript, no emit — so a new page type-checks without a build first |
| `npm run lint` | ESLint |
| `npm run check:score` | Assert the roster ordering arithmetic (`lib/brother-score.ts`) |
| `npm run check:ingest` | Assert the guest-list parser rejects a file it cannot read correctly |
| `npm run check:sanitize` | Assert a Drive document cannot inject markup or a script into a page |
| `npm run check:beverage` | Assert every beverage figure against `context/beverage-management.md` |
| `npm run smoke` | Load every route in a real browser at 375px and 1440px |
| `npm run verify` | Every check, a build, and the smoke suite against a server it starts itself. One line per step, one exit code — never pipe it |
| `npm run clean:context` | Repair a fresh Drive export (see re-mirroring above) |
| `node scripts/generate-icons.mjs` | Regenerate the PWA icons |

### If a job post or the runway changes

Job posts are kept in sync with the Manual: edit either, and **Settings → Sync
review** shows the difference, one step from resolved. The runway, event-day
checks, risk calls, shift times, summer steps and handover steps are held in the
app: edit them in **Settings → Standards**, and the app gives you the sentence and
the Change Log line to add to the Manual. SPEC §13 has the rules.

The seeds in `lib/seed-data/` fill a fresh install only. The reseed commands
refuse once a standard has been edited in the app or synced, so they can never
overwrite that work.

### The ideas board after a Manual edit

Every sync that changes the Manual reconciles the ideas board with its
Footprints table on its own. For the first run after deploying the board, or
to rebuild it:

```bash
npm run db:reseed-ideas -- --env=production
npm run db:reseed-ideas -- --env=production --yes
```

The first prints what would change; the second writes it. A status, tag or plan
set in the app is never overwritten.

### Drive sync

The Manual and the beverage spec pull themselves from Drive once a day. Edit the Doc; the app catches up. **Reference → Sync now**
(admin only) if you have just edited something and do not want to wait.

Two variables make it work, both in `.env.example`:
`GOOGLE_SERVICE_ACCOUNT_KEY` and `CRON_SECRET`. **Without `CRON_SECRET` the
scheduled sync refuses to run** — deliberately, so a deployment that forgets it
loses the schedule rather than exposing an open endpoint. "Sync now" still works.
Without the service-account key nothing syncs and every page serves the
repository copy, saying so.

**`SCANNER_TOKEN`** lets the ticketing system's door scanner ask
`/api/banned/check` whether someone is banned. Unset, that endpoint refuses
every request. Set it in Vercel when the scanner is ready, and give the same
value to whoever runs the ticketing system.

**Sync follows file IDs, not titles.** A Doc that is replaced rather than
edited — a new file, even with the same name — gets a new ID, and the old one
404s from then on. Put the new ID in **Settings → Documents**; no deploy is
needed. A sync that finds the old file trashed, moved out of the folder, or a
newer one with the same title beside it raises an alert with the ID to switch
to. Until then the page keeps serving the last good copy.

**A document that fails keeps its last good copy** and the page says why. The
copies in `context/` sit underneath as the floor, so a fresh deploy still renders
real content. Stale is recoverable; blank two days before an event is not.

**The Greens syncs, but its text is never kept.** The Drive original mixes
usable nicknames with entries that should not be reproduced, so each sync turns
the export into entries and stores nothing else: a new name waits in **Settings
→ The Greens** until an ADMIN approves or denies it, and only approved names are
shown or drawn as a password. The copy in `context/` is deliberately filtered and
seeds a fresh install only. See `context/SPEC.md` § *Why the Greens mirror is
filtered*.

Images in the Drive documents are not shown in the app; open the Doc for those.
The Manual's are 844 KB of inline base64, which is not worth sending to a phone.

### Notifications

A digest at **12:00 UTC** — 8:00 AM at the house in summer time, 7:00 AM in
winter — to every ADMIN device that turned it on in **Settings →
Notifications**. It is sent only when there is something to do: overdue tasks,
today's tasks with their times, a hard deadline inside 48 hours, the run sheet
on the night, results waiting to be imported. A tap opens the page for the
first of those. Lock-screen text is titles and counts only, never guest data.

Three variables, in `.env.example`: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
`VAPID_SUBJECT`. Generate the pair once with `npx web-push generate-vapid-keys`.
A new chair's deployment makes its own pair: a subscription is bound to the
public key, so each device turns notifications on again once, and the old
registrations are removed when their push service refuses them. The cron shares `CRON_SECRET` with the Drive sync and refuses without it.

**On an iPhone** Web Push needs iOS 16.4 or later and the app opened from the
Home Screen; in a Safari tab the Settings screen says to add it first. A device
the push service reports gone (404 or 410) is removed from the list.

**No reminders during the day.** Vercel's free Hobby plan runs a cron at most
once a day, somewhere within the scheduled hour, so there is nothing to fire a
"5:00 PM deadline in an hour" push. The digest names the times instead.

### Backups

Neon's free tier keeps a **0.3-day restore window** — about seven hours of
point-in-time recovery. A bad migration or a mistaken delete noticed the next
morning is already outside it, and a rolling seven-day window costs money every
month for an app used six times a year.

A timestamped file that never expires is better insurance and free.

**Settings → Backup, and press the button.** That is the whole procedure. It
downloads everything that cannot be rebuilt, to whoever clicked, and records
when and by whom. Admin only.

**The dashboard asks for one** when the last is over 30 days old, or when the
schema has changed since — which is the case that matters, because restoring
from a file that predates the current shape is the hardest kind. You do not
have to remember; the app does.

The same file from a terminal, if you prefer one:

```bash
npm run db:export -- --env=production
```

Both paths produce the identical file and both clear the nudge.

**Take one at two moments**, and it is enough:

1. **Before any migration.** That is the one operation that can lose data
   wholesale — and `db:migrate` now refuses if you have not, printing the
   backup and schema timestamps it compared. `--skip-backup` overrides it
   deliberately.
2. **After each event**, once the roster is final and the metrics are in. That is
   when the irreplaceable data has just been created.

Files land in `backups/`, which is gitignored — they contain guest names and
emails and have no business in a public repository.

**Most of the database is deliberately not in the export**, because it rebuilds
from this repository: guests from `context/guestlists` via `db:import-history`,
event metrics recomputed on import. What the file holds is what nobody can
reconstruct — brothers, terms, assignments with each event's own posts, shifts
and pricing, task completion and ownership, manual metric corrections, AP
password history, handover progress, pre-doors checks, access decisions, the
allowlist, chase ownership, the banned list, the stock ledger, the standards as
edited in Settings → Standards (the seed writes only the Manual's version), and
Summertime Planning — idea statuses and credited terms, the summer checklist,
meeting notes, and each term's plan. Push subscriptions are left out: they are
bound to a device, re-created by turning notifications on again, and hold push
keys. `lib/backup-tables.ts` lists every table left out and why, and
`check:backup` fails on a new table that is in neither list.

**A backup is three files.** The main one is one download, and Vercel serves
one response up to 4.5 MB, so the two things that grow without bound are in
files of their own, fetched a page at a time and joined in the browser:
`<name>.photos.json` (hundreds of kilobytes a photo, and the one thing that
cannot be taken again once an item is gone) and `<name>.versions.json` (every
text the Manual and the Beverage doc have had; a version is the whole document,
and every pasted Change Log line makes one, so inside the main file they took it
past one download within a few years). `db:export` writes all three; Settings
→ Backup has *Download the photos* and *Download the document history* beside
*Download backup*. The main file is compact JSON, and if it ever nears the cap
the button refuses with what to do instead of failing with Vercel's own page.

To put one back:

```bash
npm run db:restore -- --env=preview --file=backups/production-2026-09-05T14-16-24.json --photos=backups/production-2026-09-05T14-16-24.photos.json --versions=backups/production-2026-09-05T14-16-24.versions.json
```

The photos come back after the rest, for the items they belong to; a photo
whose item is not there is named and skipped. `--photos` alone puts the photos
back for items already there, and `--versions` alone puts the document history
back: it depends on nothing.

It **reports what it would write and does nothing** until you add `--yes`. Rows
are matched by id and inserted only where missing — nothing is deleted, so
anything created since the backup survives. Restore into `preview` first and look
at it before going near production. Into an empty database, restore **before**
`db:seed`: a standard the seed has already written is left alone rather than
doubled, and the dry run names it.

Operators are not restored: they sign in again. The file keeps each one's id
and email, so a change they made (a Change Log line, an AP password, a stock
count) is pointed at whoever has signed in here with the same email, and
cleared of its name otherwise. The dry run counts both, per column, and names
the operators cleared: have them sign in first, then restore, to keep their
names. The roster weights come back too, unless they have been tuned here since.

Restore stays a terminal operation on purpose: taking a backup should be one
click, and overwriting the database should not be.

**Read the written counts, not the file's.** It reports `N written, M already
present` per table, because a row skipped on *any* unique constraint — an email,
a composite — is not restored, and a brother recreated by hand with a new id
still collides on his email. If a table says `0 written` it says so plainly.

**Ideas are the one table restore overwrites**, and only the chair's
decisions: status, the terms that planned and finished it, the note, and who
set them and when. Never the title or description — those belong to the Manual.
`db:reseed-ideas`, and any sync that changes the Manual, rebuilds the board
under new ids with the same keys, so without this every status in the file
would collide on its key and be dropped. An idea is overwritten only when the
backup's decision is newer than the board's, or nobody has touched the board's
copy since it was seeded; a status set after the backup was taken survives.
Every overwritten idea is listed, old status and new, before `--yes` and after.

**Why this is not automatic.** The plan was a Vercel Cron pushing the export to
a Drive folder, `Social OS Backups` — since deleted (2026-09-24), because the
in-app download replaced it and nothing wrote there. The folder existed and was shared correctly —
the service account really does have `canAddChildren` there and nowhere else —
but the write fails anyway:

```
403 storageQuotaExceeded
"Service Accounts do not have storage quota."
```

A service account owns no Drive storage, and it cannot own files inside a
personal My Drive. Nothing about the sharing fixes that; the two documented
escapes are shared drives and domain-wide delegation, and **both require Google
Workspace**. The chapter is on a consumer account.

So these two commands are the backup, and running them is a habit rather than a
schedule. `context/SPEC.md` §10a records the alternative — a user OAuth refresh
token — and why it was not taken.

### Running the smoke test locally

`npm run verify` does all of this for you, including the fixture and the server.
Two sessions running it at once queue for the smoke phase — a Postgres advisory
lock on the preview database — rather than dropping each other's fixture.
The sequence below is for running smoke on its own.

Every route is behind Google OAuth, which a headless browser cannot complete, so
the smoke run needs a signed-in operator:

```bash
npx playwright install chromium    # once per machine, not once per clone
npm run build
npm run smoke:fixture create
SMOKE_OPERATOR_EMAIL=you@example.com npx next start -p 3100
npm run smoke
npm run smoke:fixture drop
```

In PowerShell, a variable for one command is set as
`$env:SMOKE_OPERATOR_EMAIL="you@example.com"; npx next start -p 3100`, and the
same for `SMOKE_SHOTS` and `SMOKE_PUSH` below; the rest is identical.

**Chromium is not installed by `npm ci`.** Playwright keeps it in a per-user
cache, so a new machine has none and the run fails with "Executable doesn't
exist" before it loads a single route.

Build first — `next start` serves whatever is in `.next`, and a running server
holds that directory, so building afterwards fails with `EPERM`. Drop the
fixture when you are done, or the smoke event stays in the database.

`SMOKE_OPERATOR_EMAIL` skips the OAuth round trip for an email that must already
be an operator row — it skips the sign-in, never the allowlist. It does nothing
unless set, and **throws on Vercel**, which always sets `VERCEL`, so setting it
on a deployment by mistake fails closed rather than opening the app. Never set it
in Vercel's environment.

Two opt-ins, both passed through `npm run verify`:

- **`SMOKE_SHOTS=<dir>`** saves a full-page screenshot of every route at both
  widths, for looking at a change.
- **`SMOKE_PUSH=chrome`** (or `msedge`) turns notifications on in that installed
  browser, sends the test through its real push service, checks the service
  worker showed it, and turns them off again. It needs the VAPID keys in
  `.env.local`, opens a visible window, and leaves the machine — which is why it
  is not on by default. Playwright's bundled Chromium cannot do this: it has no
  push-service credentials.

## Notes

- **One chapter, permanently.** There is no chapter model and no tenancy. If
  another chapter ever needs this, that is a migration, not a setting.
- **Brothers never sign in.** A brother is a roster record used for assignment
  and attribution. Information reaches brothers through the Messenger export.
- **Snapshots, once events exist.** Job posts and pricing rules are copied onto
  an event when it is created, so editing a template never rewrites what a past
  event charged or how it was staffed.

## License

MIT. See [LICENSE](LICENSE).
