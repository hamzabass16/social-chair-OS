---
name: production-change
description: Use before any write to the production database (a migration, a data fix, a reseed, a restore, a sync:change-log command with --env=production) or any git push. The order that keeps production safe, and what the chair must approve.
---

# Changing production

Production is the chapter's live data. The chair approves every write, and
every push, in the conversation, after seeing the plan. A permission prompt is
the chair's decision: never look for a way around one.

## The order

1. **Work on preview first.** Run `npm run db:where` to see which database each
   variable points at (host and branch only, never the credentials). Make the
   change on preview, run it there, and look at the result.
2. **`npm run verify`**, on its own and not piped, and read its result.
3. **Show the chair the plan:** every command you will run, in order, and what
   each changes. Then wait for a yes.
4. **Back up production:** `npm run db:export -- --env=production`. The
   backup is written to `backups/`; never open it, since it holds guests'
   personal data.
5. **A migration:** migrate preview first (`npm run db:migrate --
   --env=preview --yes`), then production (`npm run db:migrate --
   --env=production --yes`). A migration never runs in the build. The live code
   has to work against the new schema too, so add columns before code that
   needs them, and drop them only after code that stops using them is live.
6. **A data fix:** run the script without `--yes` first. It prints a plan and
   writes nothing. Show the chair the plan. Only after a yes, run it with
   `--yes`. A one-off script is not committed; keep it outside the repository.
7. **Push** only after a yes. Then wait for the deployment to finish, and
   check `https://your-app.vercel.app/api/health`: `"status":"ok"`, and the
   two schema numbers equal.
8. **Say what was done**, with each command's result, and what was not.

## Never

- Set `SMOKE_OPERATOR_EMAIL` in Vercel.
- Print or paste a secret, or read `.env.local`.
- Hard-delete a `Brother` row.
- Write to production from a script that imports `lib/db` before pointing
  `DATABASE_URL` at production (use a dynamic import after setting it).
