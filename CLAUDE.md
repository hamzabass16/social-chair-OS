@AGENTS.md

## Claude Code only

- **Skills.** `.claude/skills/` holds this project's procedures: `production-change`
  before any write to production or any push, `change-a-standard` before
  changing a standard, and `ui-review` before and after any screen change. Load
  the matching one first.
- **Guardrails.** `.claude/settings.json` asks before production migrations,
  restores, reseeds, `sync:change-log` against production, and `git push`, and
  keeps `.env.local` and `backups/` unread. Never work around a prompt: it is
  the chair's decision.
- **Plugins.** The same file offers the plugins the build used; accept them
  when Claude Code asks. `code-review`, `security-review` and `dataviz` are
  built in. SPEC §11a says which to load before which work.
