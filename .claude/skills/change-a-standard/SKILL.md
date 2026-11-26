---
name: change-a-standard
description: Use before changing a standard the app keeps with the Manual (job posts, the calendar, equipment, beverage prices, the tariff, the runway, event-day checks, risk calls, shift times, summer steps, handover steps). How the change is made, justified and recorded, so the app and the Manual never drift.
---

# Changing a standard

SPEC §13 is the full account. In short:

- **Mirrored standards** (job posts, the calendar, equipment, beverage inputs,
  the tariff) live in a Drive document and in the app. A change in either
  shows up in Settings → Sync review, one step from resolved. After the
  baseline, an amendment or removal needs a reason and a Change Log line.
- **App-owned standards** (the runway, event-day checks, risk calls, shift
  times, summer steps, handover steps) are worked in the app, under Settings →
  Standards, and recorded in the Manual. Every change, additions included,
  asks for a reason and returns the sentence for the Manual's section and the
  Change Log line. Both wait in Sync review until a sync finds the code in the
  Manual's Change Log.

## Rules

- **Never reseed a standard to change it.** The reseed commands are for a
  fresh install, and they refuse once a standard has been edited or synced.
- **Never edit a standard's table directly.** The Change Log would not know,
  and the Manual would drift.
- **From a script**, use `npm run sync:change-log -- --env=<target>
  add-standard --dataset=<key> --file=<items.json> --reason="…"
  --operator=<email>`, or `apply` for a document-side difference. Every command
  that changes the record names its operator; it is never credited to the
  term's chair. Run without `--yes` first and show the plan.
- **Text the chair pastes into a document reaches him in the app.** The
  sentence and the Change Log line come from Sync review; notes and fixed text
  live in `lib/sync-notes.ts`. Never leave text only in a repository file.
- **"No app change needed"** is for the other direction: the Manual changed and
  the app does not need to. It records no Change Log line, so never use it for
  a change made in the app.
- **An event's own copy** (its tasks, posts, checklist, tariff) is edited on
  the event and never prompts: it is not a standard.
