# Social OS — instructions for coding assistants

The operations console for a fraternity chapter's Social Chair, deployed once
per chapter. Every coding assistant reads this file: Claude Code through `CLAUDE.md`, which imports it; Codex,
Cursor, GitHub Copilot's coding agent, Windsurf and others directly; Gemini CLI
through `.gemini/settings.json`. It is the one source. Don't copy it into
another file; point that file here.

The person you are working with is the Social Chair, usually not a developer.
Explain what you will change in plain words, and wait for a yes before
anything on the list under *Working safely*.

## Source of truth

- **[`context/SPEC.md`](context/SPEC.md)** is the build specification. Read
  **§13, *For the next chair*,** before changing anything; it says what is
  built, what is deferred and why, and how the app and the Manual stay in step.
- **[`context/`](context/README.md)** mirrors the Social Chair's Google Drive
  folder: the Manual, the beverage maths, the job lists and the historical guest
  lists. Equipment and stock are the app's own: no Drive document holds them.
  As shipped, every file there is an invented example for the chapter to
  replace with its own.
- **[`README.md`](README.md)** covers setup, commands and deployment.

Precedence, highest first: the Drive folder → `context/the-manual.md` →
`context/SPEC.md` → this file. Where two disagree, the higher one wins, and
you tell the chair about the disagreement rather than quietly reconciling it.

## Four hard rules

1. **Single chapter, forever.** One deployment serves one chapter, named in
   `lib/chapter.ts` through its environment. No multi-tenancy, no chapter
   model, no `chapterId`.
2. **Brothers never sign in.** A `Brother` is a roster record. No accounts, no
   self-service, no notifications; information reaches brothers through the
   Messenger export.
3. **One to three operator accounts, ever.** Google sign-in against an
   allowlist, two roles, `ADMIN` and `VIEWER`.
4. **Never hard-delete a `Brother`.** Assignments and guest attribution point
   at those rows. Deactivate instead.

## Working safely

- **Check which database you are pointed at before any database command:**
  run `npm run db:where`. It prints only the host and the branch of each
  database variable, never the credentials, and fails if `DATABASE_URL` points
  at production. Never read `.env.local` to find out.
- **Work against preview.** `.env.local`'s `DATABASE_URL` points at the
  preview branch of the database. **Never write to production without the
  chair's explicit approval in the conversation.** That includes migrations,
  restores, reseeds, `sync:change-log` writes, and any script run with
  `--env=production`. Show the plan and the dry run first; production scripts
  print a plan until given `--yes`.
- **Run `npm run verify` before and after a change.** Run it on its own, one
  at a time, and never pipe it: a pipe reports the last command's exit code,
  not verify's.
- **Never commit `.env.local`**, and never paste a secret into a chat, a
  commit, an issue or a log. Don't print `.env.local`, and don't read the
  backups in `backups/`: they hold guests' personal data.
- **Ask before any destructive command:** deleting files or rows, `git reset
  --hard`, a force push, `db:restore`, dropping a table or a branch.
- **Commits deploy only once the Vercel owner ships them.** On Vercel's free
  Hobby plan, a commit by anyone but the project's owner is *Blocked* until the
  owner ships it. Pushing is not deploying.
- **Change a standard in the app, never by reseeding.** Settings → Standards
  and Settings → Sync review keep the app and the Manual in step, with a reason
  and a Change Log line for every change. The reseed commands refuse once a
  standard has been edited or synced.
- **Text a chair must paste into a document reaches him in the app**, never
  only in a repository file. Put it in `lib/sync-notes.ts` or a runbook in
  `docs/` that the app renders. An edit the Manual owes for a change in the
  app: in an app-owned section, through the Change Log (Settings → Standards,
  or `sync:change-log amend-standard`); anywhere else, as a `MANUAL_EDITS`
  entry, which Sync review shows until a sync finds the new wording.
- **Every user-visible change adds a line to `docs/CHANGELOG.md`**, under the
  day it ships, in plain words. A returning chair is shown the lines since his
  last visit.
- **Bump `TOUR_VERSION` in `lib/tour.ts` when the tour changes materially**:
  a screen added, removed or rewritten so the model it teaches is different.
  Everyone who saw an older version then gets the new tour once. A wording fix
  is not a new version.
- **Every page has its section in `docs/guide.md`**, and the guide says what
  the page is for, when it is used, what you can do there, what feeds it, and
  the common mistakes. A new page, or a changed one, updates its section in the
  same change. `npm run check:guide` fails on a page without one.
- **No person, year or account name in app code or copy**, except as data.
  `npm run check:durability` enforces it, over the guide too.
- **Never set `SMOKE_OPERATOR_EMAIL` in Vercel.** It is for local smoke runs
  only, and throws on Vercel by design.

Claude Code also enforces the production and push prompts through
`.claude/settings.json`. Other tools don't read that file, so the list above is
the rule everywhere.

## Conventions

- **Design:** dark-first. Graphite and vellum, with dark green `#1E5B3E` as
  the only accent, used sparingly and never as a large fill. Never blue or
  purple. Barlow Condensed for section headers, IBM Plex Mono for data and
  figures, the system font for UI text. Touch targets are at least 44px.
- **Two layouts, neither a fallback:** iOS patterns below 1024px, macOS and
  iPadOS patterns at 1024px and up. Check both at 375px and 1440px:
  `SMOKE_SHOTS=<dir> npm run verify` saves screenshots of every route at both
  (PowerShell: `$env:SMOKE_SHOTS="<dir>"; npm run verify`).
- **Copy** is terse and imperative, in the Manual's own vocabulary: T−14,
  Br. Risk, relief runner, AP. Empty states instruct; they
  never apologise.
- **Zod on every input.** Every server action checks its input and its role,
  returns `{ ok, error }`, and its caller reads the result (SPEC §10b).
- **Snapshot onto the event at creation:** job posts, pricing and the
  pre-doors checklist, so an edit to the standard never rewrites history.

## Commands

`npm run db:where` · `npm run dev` · `npm run verify` · `npm run typecheck` · `npm run lint` ·
`npm run db:generate` · `npm run db:export -- --env=<target>` ·
`npm run db:migrate -- --env=<target>` · `npm run db:seed` ·
`npm run sync:change-log -- --env=<target> <command>`

## Known pitfalls

Each of these has cost real time on this project.

- **UTC versus house time.** The house runs on its own time zone
  (`NEXT_PUBLIC_HOUSE_TIME_ZONE`); the server runs on UTC. In the evening in
  North America the UTC date is already tomorrow. Use
  `houseDay()`, `houseTime()` and `fromHouseWallClock()` from `lib/timeline.ts`,
  never `new Date().toISOString().slice(0, 10)`. `check:time` and
  `check:calendar` run across time zones.
- **Server-only code reaching the browser.** A client component that imports,
  even indirectly, a module that imports `lib/db` or `server-only` breaks the
  build. Keep parsers and rules in pure modules (`lib/sync-engine.ts`,
  `lib/runbook.ts`, `lib/sync-notes.ts`). Scripts that load server modules run
  with `tsx --conditions=react-server`.
- **A stale `next start` serving an old build.** A server left running from
  an earlier build serves old code, and holds `.next`, so the next build fails
  with `EPERM`. `npm run verify` starts its own; stop any stray server first.
- **Pipes swallow exit codes.** `npm run verify | tail` succeeds even when
  verify fails. Write the output to a file and read it afterwards.
- **Shell escaping, heredocs and CRLF files.** Heredocs and `node -e` expand
  `\n` and break on apostrophes; a file with CRLF line endings makes an exact
  string match fail; `String.replace` treats `$&` in the replacement as the
  match; and a heredoc halves backslashes, on a Mac as on Windows, so a path, a
  regular expression or an escape sequence written through one comes out wrong
  (a runner whose folder did not exist; a patch whose escaped newline became a
  real one). Write any file that holds a backslash with the editor tool, never
  a heredoc; a script file that normalises line endings is the other way.
- **Concurrent verify runs.** Two runs fight over the build and the preview
  fixture. Run one at a time, and don't create files in the repository while
  it runs: lint races a file that appears and disappears.
- **Drive exports' escaped markdown.** Drive's export escapes punctuation
  (`\$`, `\*`), writes in-cell line breaks as `&#10;`, and sometimes garbles
  UTF-8. `npm run clean:context` repairs a mirror. The parsers and the section
  hashes normalise escapes and formatting, so these never count as a change.
- **Hobby blocks non-owner commits.** A deployment of someone else's commit
  shows *Blocked*. The owner ships it by committing on top.
- **`drizzle-kit generate` prompts on a rename**, and fails without a
  terminal. Generate the addition and the drop as two steps, then merge them
  into one migration. Rename the file and its journal tag; appended SQL needs
  `--> statement-breakpoint`.
- **`brothersRequired` is a post's minimum**, not a fixed count; `brothersMax`
  and `brothersNote` complete the range (`lib/headcount.ts`). It keeps its old
  name because the key is in the sync baseline's fingerprints, in
  `sync_state.agreed` and in every backup; renaming it would make baseline
  differences owe reasons and break restoring older backups.
- **The old code keeps running between a migration and its deploy.** For the
  minutes until the new code is live, a page render or the cron can re-save
  state the migration just rewrote: production's job-post agreed state lost the
  maximums migration 0035 gave it this way. Push straight after migrating, then
  re-probe what the migration changed, read-only, before any follow-up write.
- **`db:migrate` refuses without a fresh backup.** Run `db:export` first. A
  migration never runs in the build.
- **The Neon HTTP driver has no interactive transactions.** Use `db.batch`, or
  write the record before the change so a failure can take it back.
- **A production script must point `DATABASE_URL` at production before
  importing `lib/db`**, with a dynamic import, or it silently writes to
  preview.
- **Scratch database branches.** Create them with the Neon tools and delete
  them afterwards. Never fetch a branch's connection string into the
  conversation, and never write one to a file or a command line: a branch
  inherits its parent's password, so a leaked scratch string is the parent's
  password. When a script needs a branch's own connection, prepare a runner
  that reads a file the steward creates from the Neon console, checks it is
  that branch's host before doing anything, and logs to a file; give the
  steward the one command, then read the log.
- **One-off data fixes live outside the repository.** They are copied in only
  to run, print a plan without `--yes`, are rehearsed on preview first, and
  are removed straight after: a committed one-off would tempt the next person
  to re-run it. Never create one while `npm run verify` is running, since lint
  races a file that appears and disappears.
- **A file the app reads at runtime must ship with the deployment.** Next's
  file tracing only sees imports; `next.config.ts` lists `docs/*.md` for the
  pages that read them.
- **Typed routes.** A new page needs `npm run typecheck`, which regenerates
  the route types, before its links type-check.
- **A document that cannot be read must never look like items removed.** A
  parser that fails says so; it never returns an empty list.
- **npm asks which dependencies may run install scripts.** `allowScripts` in
  `package.json` is the answer, so `npm ci` is the same on every machine and
  prints no install-script warning: `esbuild` and `unrs-resolver` may, because
  each installs or checks its own native binary for the dev tools, and
  `fsevents` may, a macOS watcher that ships its binary and is flagged the
  same way; `core-js` may not, because its script only prints a banner. The
  entries are by name, not pinned to a version, so the yearly dependency
  update does not need them re-approved. After any update run
  `npm install-scripts ls`: a new package on the list is approved only after
  reading what its script does, or denied. Never
  `--dangerously-allow-all-scripts`.

## What each review checks

The build used skills and plugins to review its own work. In Claude Code, the
project's own procedures are in `.claude/skills/`. With any other tool, apply
the same checks by hand:

- **UI (`impeccable`, and the project's `ui-review` skill):** the design tokens
  above; body text at least 4.5:1 contrast and large text 3:1; no side-stripe
  borders, no gradient text, no decorative glass; 44px targets; both layouts at
  375px and 1440px; motion respects reduced-motion; empty states instruct.
- **Charts (`dataviz`):** one y-axis, never two; colour by the data's job, not
  cycled; one hue for magnitude, two plus a grey midpoint for polarity; a legend
  for two or more series, and direct labels for up to four; a table view; lines
  and marks at least 3:1 against the surface.
- **Accessibility (`accessibility-review`):** WCAG 2.1 AA. Contrast, a label on
  every input, everything reachable by keyboard with a visible focus, 44px
  targets, and name, role and value on every control.
- **Code review (`code-review`):** read every changed line, and what each
  deleted line used to guarantee; check every caller of a changed function;
  flag duplication of an existing helper, needless complexity and wasted work.
- **Security (`security-review`):** every server action requires the right role
  and validates with Zod; no id reaches another event's data; Drive text and
  names reach HTML only through the sanitiser; no secret or personal data is
  logged; SQL only through Drizzle's builders.
- **Silent failures (`silent-failure-hunter`):** no error swallowed or turned
  into an empty result; no fallback that hides a broken document; no action
  that reports success when nothing was written.

## Why it is this way

| Decision | Where |
| :-- | :-- |
| One chapter, one to three operators, brothers never sign in | SPEC §2, §4 |
| Never hard-delete a brother; snapshot posts, pricing and checks onto an event | SPEC §5, §7 (modules 3 and 7) |
| The app and the Manual: mirrored standards, app-owned standards, the Change Log | SPEC §13, *Always in sync* and *App-owned standards* |
| The Drive service account only reads; the app never writes to Drive | SPEC §9a-i |
| The Greens' text is never stored; only approved names are shown or drawn | SPEC §7 (module 3a), §9a-i |
| Backups in the app, and `db:migrate` refuses without one | SPEC §10a |
| Migrations never run in the build | SPEC §9 |
| Server actions return a result the caller must read | SPEC §10b |
| Dark-first, one green accent, two designed layouts | SPEC §6 |
| No names or years in code; built for the next ten chairs | SPEC §13, *Built for the next ten chairs* |
| No in-app AI yet: it needs a paid account; a future chair may add it | SPEC §13, *Deferred, and why* |
| Free-plan limits: one digest a day, no project transfer, a short restore window | SPEC §13, *Known limits* |
| The handover, the Vercel move and the technical steward | SPEC §13, *The handover runbook*; `docs/vercel-handover.md` |
| Setting up a coding assistant | `docs/ai-assistants.md` |
