# Working on the code with a coding assistant

You will maintain this app with a coding assistant: Claude Code, Codex,
Cursor, or whatever comes next. You don't need to be a developer. The
assistant writes the code; you decide what changes, check the result, and
approve anything that touches the live app.

**The rules travel with the code.** `AGENTS.md`, at the top of the
repository, tells every assistant how to work on this app: the hard rules,
the mistakes this project has already made, and why things are the way they
are. Claude Code also reads `.claude/settings.json`, which makes it ask you
before it touches production or pushes code.

This guide is shown in the app under Settings → Working on the code, and kept
in the repository at `docs/ai-assistants.md`.

## Install a coding assistant

Pick one. Each works with this repository as it is.

- **Claude Code:** claude.com/claude-code. It reads `CLAUDE.md`, which brings
  in `AGENTS.md`, and it loads the project's skills from `.claude/skills/`.
  When it asks to install the plugins the project uses, say yes.
- **Codex, Cursor, GitHub Copilot, Windsurf:** each reads `AGENTS.md`
  directly.
- **Gemini CLI:** reads `AGENTS.md` through `.gemini/settings.json`, already in
  the repository.

You also need **Node.js 24** and **Git** (git-scm.com). On Windows, install
Node 24 from nodejs.org, or with nvm-windows run `nvm use 24`.

On a Mac, install nvm (github.com/nvm-sh/nvm) and run `nvm install` inside
the repository: it reads `.nvmrc`. Two things its installer leaves out:

- **It may end with *Profile not found*** and add nothing to your shell, so
  every new Terminal window forgets Node. Then add its two lines to `~/.zshrc`
  yourself (`nano ~/.zshrc`, paste, save):

  ```
  export NVM_DIR="$HOME/.nvm"
  [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"
  ```

- **A pasted command with a `#` comment on it fails**, because Terminal reads
  the comment as part of the command. The README's command blocks carry such
  comments. Add `setopt interactivecomments` to `~/.zshrc` as a third line,
  and the shell ignores them.

Open a new Terminal window after editing `~/.zshrc`: the one you have does
not reread it.

## Get the code

The repository is on GitHub, owned by the Social Chair. Once it has been
transferred to you, or you have been added as a collaborator, open a terminal
(Terminal on a Mac, PowerShell on Windows).

1. **On a Mac, give GitHub an SSH key first**, or every push asks for a
   token. Make a key and keep it in the Keychain:

   ```
   ssh-keygen -t ed25519
   ssh-add --apple-use-keychain ~/.ssh/id_ed25519
   ```

   Then create `~/.ssh/config` with these four lines, so a new Terminal
   window finds the key without asking for its passphrase again:

   ```
   Host github.com
     AddKeysToAgent yes
     UseKeychain yes
     IdentityFile ~/.ssh/id_ed25519
   ```

   Add the public key, the contents of `~/.ssh/id_ed25519.pub`, under GitHub →
   Settings → SSH and GPG keys. `ssh -T git@github.com` should then greet you
   by name. On Windows, Git's own credential helper signs you in on the first
   push; nothing to set up.

2. **Tell git who you are**, once per computer:

   ```
   git config --global user.name "Your Name"
   git config --global user.email "the address on your GitHub account"
   ```

   The email must be one linked to the GitHub account that owns the Vercel
   project. Vercel's free plan deploys only the owner's commits, and it knows
   the owner by the commit's email: a commit under any other address shows as
   *Blocked* on Vercel and never goes live until the owner commits on top.

3. Get the code and what it needs:

   ```
   git clone https://github.com/<owner>/social-os.git
   cd social-os
   npm ci
   npx playwright install chromium
   ```

   On a Mac, clone with the SSH address instead:
   `git clone git@github.com:<owner>/social-os.git`. `npm ci` installs
   exactly what the lockfile records; the last line installs the browser that
   the checks use, once per computer.

4. Open the folder in your coding assistant.

## Fill in .env.local

Copy `.env.example` to a new file named `.env.local`, in the same folder (in
the terminal, `cp .env.example .env.local`, the same on both systems). It
holds your own values, stays on your computer, and is never committed. Point it
at **preview**, the copy of the database for trying things out:

- `DATABASE_URL` and `DATABASE_URL_PREVIEW`: Neon console → the **Social OS**
  project → *Connect* → branch **preview**, **Pooled connection** on → copy
  the string into both. The whole string, which starts with `postgresql://`:
  Neon's *Reset password* dialog shows only the password, and that alone is
  refused with a message saying so.
- `DATABASE_URL_PRODUCTION`: leave it empty until you need a production step.
  Then add it from branch **production**, the same way.
- `AUTH_SECRET` and `CRON_SECRET`: run
  `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
  twice, one value for each.
- `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`: Google Cloud → project
  **Social OS** → APIs & Services → Credentials → the OAuth *Web client*. Add
  `http://localhost:3000` as an origin and
  `http://localhost:3000/api/auth/callback/google` as a redirect, if they are
  not there.
- `NEXTAUTH_URL`: `http://localhost:3000`.
- `BOOTSTRAP_ADMIN_EMAIL`: your own email, so the checks can sign in as you.
- Leave `GOOGLE_SERVICE_ACCOUNT_KEY`, `SCANNER_TOKEN` and the `VAPID_` keys
  empty. The app works without them on your computer.

**Never paste these values into a chat**, not even with your assistant. It
doesn't need them; it reads what it needs from your computer.

**Moving to a new computer,** `.env.local` moves by hand, from the old machine
to the new one directly, never through a chat, an email or your assistant. If
a copy ever sits in a cloud folder, iCloud Drive or Google Drive or a synced
Downloads folder, delete it once it has arrived, and empty that folder's
recently-deleted bin too: a connection string in it is the database's
password.

## Check it works

Run `npm run db:where` first. It prints which database each variable points
at, host and branch only, and must say *preview* for `DATABASE_URL`. Then run
`npm run verify`. It checks everything and ends with *verify: all passed*.
Run it before you ask for a change, and again after. If it fails, ask your
assistant to explain the failure before changing anything.

## Windows and macOS

The steps above are the same on both. Three things differ: how Node 24 is
chosen (above); how an environment variable is set for one command, which the
README shows under *Windows and macOS*; and the shape of a path, `/Users/you/…`
or `C:\Users\you\…`. The repository keeps one line ending everywhere, so a
file never shows as changed for moving between the two. The Mac has two setup
steps of its own, above: nvm's lines in `~/.zshrc`, and the SSH key in the
Keychain with its `~/.ssh/config`.

## The first message

Paste this as the first message of every session, before asking for anything:

```
Before we change anything: read AGENTS.md, section 13 of context/SPEC.md ("For the next chair"), and README.md. Then tell me back, in your own words, the four hard rules and the rules under "Working safely" in AGENTS.md. Then tell me what you are about to change and why, in plain words, and wait for my yes before you edit any file. Never write to the production database, and never push, without asking me first.
```

## Working safely

- **Work on preview.** Changes to the live app's data (migrations, fixes to
  records, anything with `--env=production`) need your explicit yes, after the
  assistant shows you the plan and a dry run.
- **Pushing is not deploying.** On Vercel's free plan, only the project
  owner's commits deploy. A collaborator's commits wait until the owner ships
  them.
- **Change standards in the app.** Job posts, the runway, the risk calls and
  the other standards are changed under Settings → Standards and Settings →
  Sync review, never by editing the code or the database.
- **If something looks wrong in production**, stop and take a backup
  (Settings → Backup) before trying to fix it.

## Asking for help

The **technical steward** is the second person who can repair the app. The
app shows who holds the role under Settings → Accounts → *Technical steward*,
and this page names them. Reach them there before a risky change, or when
production misbehaves and you are not sure why.
