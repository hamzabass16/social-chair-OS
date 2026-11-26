# Moving the app to the incoming chair's Vercel

On Vercel's free Hobby plan a project cannot be moved from one person to
another. So the incoming chair **deploys his own copy of the repository** and
takes over its address, **`your-app.vercel.app`**, and the outgoing chair's
project is then deleted.

**Why the address matters.** The Home Screen app and Google sign-in are tied to
it. If it changes, installed apps stop working **with no error shown**, and the
Manual and the Google sign-in client need the new address. The steps below keep
it, and every step until the last can be undone.

**No secret passes between the two chairs.** The incoming chair makes or
fetches every value himself, from accounts he has been given. Nothing is sent
in a chat or copied from a laptop. At the end, every old credential is
rotated, because anything left on the outgoing chair's laptop would still reach
production.

**Do Parts B and C on the same day.** While both projects exist, both run the
morning digest, each with its own notification keys. A push service refuses a
registration made under the other project's keys, and the app deletes a
refused registration. So an old project that outlives the switch would delete
every device's new registration. It is deleted in the same sitting as Part C.

**Where this lives.** In the app, under Settings → Handover, in the *Vercel
project* and *Close the outgoing chair's access* items, with each part naming
who does it. In the repository, at `docs/vercel-handover.md`, readable when the
app is not. Both are this same file.

Nothing here moves data. It stays in Neon throughout, and both projects point
at the same database.

## The technical steward

A second person with enough access to repair the app when the Social Chair
cannot. **It is a role, not a person:** Settings → Accounts → *Technical
steward* names who holds it now, and it can pass to any brother. The steward
holds:

- a second **Owner** on the Google Cloud project,
- **member** access on the Neon project,
- **collaborator** access on the GitHub repository,
- **Viewer** in the app (Settings → Access).

**Every account holding this access uses two-step verification**: the
steward's Google, Neon and GitHub accounts, and the Social Chair's. Each
handover has an item where the incoming chair confirms the steward or removes
them.

## Part A — Outgoing chair: before leaving

1. **Take a backup.** Settings → Backup → download it, and keep the file.

2. **Give the incoming chair access to the three accounts he needs.** In the
   app, Settings → Handover, finish these items:
   - **Google Cloud project:** add him as **Owner**, and confirm he can open
     the OAuth client and the service accounts.
   - **Neon database:** add him to the project, and confirm he can open it.
   - **GitHub repository:** Settings → General → *Danger Zone* → **Transfer
     ownership** → his GitHub username. He accepts from his email.

   Once the repository is his, a collaborator's commits (yours included, if you
   are the steward) don't deploy until he ships them. A Hobby project only
   builds its owner's commits.

3. **Agree a day for Parts B and C**, and keep your Vercel login on your
   phone.

Send nothing else. He makes every value himself in Part B.

## Part B — Incoming chair: deploy your copy

You need Node.js 24 installed (nodejs.org) to run the `node` and `npx` lines
below in a terminal.

1. **Accept the repository transfer** from the email GitHub sent you. The repo
   is now `<your-github>/social-os`. Then add the technical steward
   (Settings → Accounts names them) as a collaborator: the repository →
   Settings → *Collaborators* → *Add people*.

2. **Create a Vercel account** at vercel.com → *Sign Up* → **Hobby** →
   *Continue with GitHub*, using the GitHub account that now owns the repo.
   Turn on two-step verification for it.

3. **Make your values.** Keep them in your own password manager.

   | Variable | Where it comes from | What making it new costs |
   | :-- | :-- | :-- |
   | `DATABASE_URL` | Neon console → the **Social OS** project → *Connect* → branch **production**, **Pooled connection** on → copy the string | Nothing: it is the same database |
   | `AUTH_GOOGLE_ID` | Google Cloud → project **Social OS** → APIs & Services → Credentials → the OAuth 2.0 *Web client* → *Client ID*. Not a secret, and unchanged | — |
   | `AUTH_GOOGLE_SECRET` | The same client → **Add secret** → copy the new secret. Leave the old one enabled for now: the old project still uses it, and Part D removes it | Nothing: same sign-in client, same users |
   | `GOOGLE_SERVICE_ACCOUNT_KEY` | Google Cloud → IAM & Admin → Service Accounts → **social-os-drive-sync** → *Keys* → *Add key* → *Create new key* → JSON. Open the downloaded file and copy its whole contents as one value | Nothing: same account, same Drive access |
   | `AUTH_SECRET` | New. Run `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` | Sign-ins may end: each operator signs in once more |
   | `CRON_SECRET` | New. Run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` | Nothing: only Vercel's crons use it |
   | `SCANNER_TOKEN` | New, made the same way as `CRON_SECRET` | Nothing now. When the ticketing scanner is connected, its owner is given this value |
   | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | New pair. Run `npx web-push generate-vapid-keys` and copy the two lines | **Every device's notifications stop.** Each person turns them on again once, under Settings → Notifications. The old registrations are refused by the push services and removed automatically at the next send |
   | `VAPID_SUBJECT` | `mailto:chapter@example.com`, the chapter's address, so it outlives every handover | — |
   | `NEXTAUTH_URL` | **For now** `https://your-app-new.vercel.app`. Part C changes it | — |

   Not needed on Vercel: `BOOTSTRAP_ADMIN_EMAIL` (you are already an ADMIN),
   and `DATABASE_URL_PRODUCTION` and `DATABASE_URL_PREVIEW` (they are for
   scripts on a laptop).

4. **Import the repository.** In Vercel: *Add New…* → *Project* → pick
   `social-os` → *Import*. On the configure screen:
   - **Project Name: `social-os-new`.** The name `social-os` is still taken by
     the outgoing chair's project. You take the address over in Part C.
   - Framework Preset: **Next.js** (detected). Leave the build settings as
     they are; the build never touches the database.
   - **Environment Variables:** add every variable from step 3, for the
     *Production* environment, and tick **Sensitive** on each one except
     `AUTH_GOOGLE_ID`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT` and `NEXTAUTH_URL`.

   Then **Deploy**.

5. **If the deployment says *Blocked*:** a Hobby project only builds commits
   by its owner, and the latest commit is the outgoing chair's. On GitHub, open
   `README.md` → the pencil → add one blank line at the end → *Commit
   changes*. That commit is yours, and Vercel deploys it.

6. **Check the address.** Project → Settings → **Domains**. If it shows
   something other than `your-app-new.vercel.app`, set `NEXTAUTH_URL` to
   exactly that address (Settings → Environment Variables → edit), then
   Deployments → the latest → ⋯ → **Redeploy**.

7. **Let Google sign-in accept the temporary address.** Google Cloud →
   APIs & Services → Credentials → the OAuth *Web client*:
   - *Authorized JavaScript origins* → **Add URI** →
     `https://your-app-new.vercel.app`
   - *Authorized redirect URIs* → **Add URI** →
     `https://your-app-new.vercel.app/api/auth/callback/google`
   - **Keep** the `your-app.vercel.app` entries → *Save*. It can take a few
     minutes to apply.

8. **Check the temporary deployment.**
   - Open `https://your-app-new.vercel.app/api/health`. It must show
     `"status":"ok"`, the two `schema` numbers equal, and
     `"driveSync":"configured"`.
   - Open `https://your-app-new.vercel.app` and **sign in with Google**. You
     land on the dashboard as yourself.
   - Project → Settings → **Cron Jobs** lists two jobs:
     `/api/cron/drive-sync` (daily 09:00 UTC) and `/api/cron/digest` (daily
     12:00 UTC).

   If all three pass, go to Part C, the same day. If any fails, stop and fix it
   first. It is almost always a mistyped variable: correct it, Redeploy, and
   check again. The outgoing chair's app keeps running meanwhile, so nothing is
   broken yet.

## Part C — Both chairs: move the address

Everything until step 4 can be undone.

1. **Outgoing chair:** Vercel → the **social-os** project → Settings →
   **Domains** → `your-app.vercel.app` → ⋯ → **Remove**. The project stays; only
   the address is released. The app is offline at that address until step 2,
   so do step 2 straight away.

   If Vercel offers no *Remove* for this address, the only way to release it is
   to delete the project (step 4 now, not later). That cannot be undone, so
   only do it once Part B's checks have all passed.

2. **Incoming chair:** your project → Settings → **Domains** → *Add Domain* →
   `your-app.vercel.app` → *Add*. Once it is listed as valid:
   - Settings → Environment Variables → `NEXTAUTH_URL` → edit →
     `https://your-app.vercel.app` → *Save*.
   - Deployments → the latest → ⋯ → **Redeploy**.
   - Optional: Settings → General → **Project Name** → `social-os`.

   **If Vercel refuses the address:** tell the outgoing chair. He adds
   `your-app.vercel.app` back to his project (Settings → Domains → *Add
   Domain*), and everything is as it was. Try again another day, or read *If the
   address cannot be taken over*, below.

3. **Checks, on `your-app.vercel.app`:**
   - **Health:** `https://your-app.vercel.app/api/health` shows
     `"status":"ok"`, the schema numbers equal, and
     `"driveSync":"configured"`.
   - **Sign-in:** sign out, then sign in with Google at
     `https://your-app.vercel.app`.
   - **Crons:** Settings → Cron Jobs lists both jobs.
   - **The Home Screen app** opens straight in, with no reinstall. Sign in
     again if it asks.

   If any fails and cannot be fixed now, undo step 2 (remove the domain from
   your project) and have the outgoing chair add it back to his.

4. **Outgoing chair, in the same sitting, once step 3 has passed:** Vercel →
   the **social-os** project → Settings → *General*, scroll down → **Delete
   Project** → confirm. This stops its crons: left running, its morning digest
   would delete every device's new notification registration.

5. **Notifications, after step 4:** on your phone, open the Home Screen app →
   Settings → Notifications → turn them **on** (the new keys need a new
   registration) → **Send a test**. It arrives within a minute. Tell the other
   operators to turn theirs on again the same way.

6. **Tidy up.** Google Cloud → the OAuth client → remove the two
   `social-os-new` entries → *Save*. The next morning, Reference shows the Manual
   synced that day.

7. **Point the app at the new owner's accounts.** In the app, Settings →
   Accounts → the pencil on **GitHub repository** and on **Vercel project**:
   replace the links with your own — the repository's settings page under
   your GitHub account, and the runbook in your copy of the repository. The
   old links open the outgoing chair's pages, which he is about to close.

## Part D — Incoming chair: close the outgoing chair's access

Do this once you no longer need the outgoing chair's help. Until it is done,
copies on his laptop of the old database password, the old service-account key
and the old sign-in secret still reach production. **The credentials are always
rotated**, whoever the steward is.

1. **Rotate the database password.** Neon console → the **Social OS** project
   → branch **production** → *Roles* → the app's role → **Reset password**.
   Copy the new pooled connection string (as in Part B step 3), set it as
   `DATABASE_URL` in Vercel, and **Redeploy**. Then check `/api/health`. The
   preview branch has its own copy of the role, so reset it there too, or delete
   the preview branch if you do not use it.
2. **Delete the old service-account key.** Google Cloud → Service Accounts →
   **social-os-drive-sync** → *Keys*. Keep only the key you created in Part B
   (check its creation date) and **delete every other key**. The next morning,
   check that Reference shows the Manual synced.
3. **Remove the old sign-in secret.** Google Cloud → the OAuth client → the
   secret you did not create → **Disable**, then **Delete**. Sign in once to
   confirm it still works.
4. **Remove the outgoing chair's named access** from Google Cloud (IAM),
   Neon (the project's members) and GitHub (the repository's collaborators),
   **unless he is the technical steward you confirmed** in this handover. A
   confirmed steward keeps the steward's access, with two-step verification on.
5. In the app, Settings → Handover → tick *Close the outgoing chair's access*.
   Once every item is ticked, the handover is finished.

## If the address cannot be taken over

If Vercel refuses `your-app.vercel.app` in Part C step 2 and it cannot be
taken over another day, keep the `social-os-new` address, delete the old project,
and redo each of these, or it silently stays broken:

- `NEXTAUTH_URL` stays the new address. The new origin and callback in the
  Google OAuth client stay, and you remove the old ones.
- **Every phone and laptop reinstalls the Home Screen app** from the new
  address, and turns notifications on there. The old app icon opens a dead
  address and shows no error.
- **The Manual:** the link under *SOCIAL OS*, and the install instructions
  under it, get the new address.
- The ticketing system's owner gets the new address for the scanner check,
  once that integration exists.

## If something goes wrong

- **The build fails:** read the build log, which names a missing variable. A
  missing `DATABASE_URL` builds and deploys all the same; `/api/health` then
  says it is not set.
  The project builds on Node 24: Project → Settings → General → *Node.js
  Version*. An older version is refused by `engines` in `package.json`.
- **The build fails with `DATABASE_URL isn't a valid connection string`:**
  the value is not the whole string. Neon's *Reset password* dialog shows only
  the new password; the connection string is on the branch's *Connect* panel
  and starts with `postgresql://`. Paste that whole string into the variable
  and redeploy. The last working deployment stays live meanwhile, and the
  message never repeats the value, so the log is safe to show anyone.
- **Sign-in fails with a redirect error:** the origin or callback in Part B
  step 7 (or Part C) is missing, or `NEXTAUTH_URL` does not match the address
  in the browser exactly.
- **Health shows `driveSync` not configured:** `GOOGLE_SERVICE_ACCOUNT_KEY`
  is missing or not the whole JSON. Paste the file's full contents again.
- **A test notification does not arrive:** turn notifications off and on
  again on that device, and check `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`
  are the pair `npx web-push generate-vapid-keys` printed together.
