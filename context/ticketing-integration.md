# Ticketing integration — the brief

*For the Social Chair and the ticketing system's owner — whoever holds each
role when this is read. Who the owner is, the system's name and how to reach
them are data, in **Settings → Integrations**, never in this file. Everything
here is also designed in [`SPEC.md`](SPEC.md) §4a; this is the version to work
from, and Settings → Integrations renders it and builds a prompt from it for any
ticketing system.*

## Where things stand

**The ticketing system is live.** It sells the tickets, reconciles the
payments and scans at the door. What is missing is the connection to this app:
nothing it records reaches the event page except through its CSV export, and
nothing the door sees reaches the app at all. The bridge is built onto the
system as it is, not a new system.

| Piece | State |
| :-- | :-- |
| Guest model: `source = TICKETING_API`, `sourceId`, `amountPaid`, `paymentConfirmed`, `paymentConfirmedAt`, `checkedInAt`, `submittedAt` | **Built.** In the database since phase 3. |
| Idempotency: unique `(eventId, source, sourceId)` | **Built.** Resending a guest updates it; it never duplicates. |
| Triage, auto-approval, the unpaid list, pacing forecast, analytics | **Built.** They read whatever the source is. |
| Door figures by hand: door girls, door guys, sorority girls, free entries, and attendance counted from them | **Built.** Entered on the event page after doors close, until the door sends them (*Door data* below). |
| Tactics: a promo recorded before doors, read out after against its baseline, with free entries as its cost | **Built.** Reads the hand-entered door figures until the door sends them. |
| `POST /api/banned/check` — the door scanner asks "is this person banned?" | **Live.** Interim auth: `SCANNER_TOKEN` (below). |
| `POST /api/ingest/guests` — the ticketing system pushes guests | **To build** (the Social Chair, with the owner). |
| Partial group check-ins: `checkedInGirls`, `checkedInGuys` on each submission | **To build.** *Door data* below. |
| `POST /api/ingest/door-entries` — the door reports everyone let in who is not a guest-list submission, by kind, with times and amounts | **To build.** *Door data* below. |
| End-of-night counts: refused at the door, when each promo's cap was hit | **To build.** *Door data* below. |
| `GET /api/export/approved-guests` — the scanner pulls the door list | **To build.** |
| Settings → Integrations — the system, its owner, this guide, the prompt | **Built.** |
| Settings → Integrations — hashed, revocable API keys | **To build.** The scanner moves onto them too. |
| CSV and Google Sheets import | **Built, and never removed.** The fallback if the ticketing system is ever down or retired. |

**Target:** live before the next party's guest list opens (T−7). Work back
from that date: agree the contract in the first week, build and test on preview
the week after, go live on the next event. Until then, import the ticketing system's CSV export on the event page
exactly as the Google Form's was imported, and enter the door clicker's counts
under *Correct figures* after doors close.

## The rule that shapes everything

**The ticketing system reports facts; this app makes decisions.** It tells the
app who submitted, how many guys and girls, who invited them, what they paid,
and whether the e-transfer matched. It never sets a guest's approval. The app
approves a guest automatically only when payment is confirmed **and** no flag
fires (banned, duplicate, price mismatch, and the rest); everything else goes to
triage. That split is why nothing the owner changes on their side can approve
someone the chair would not have.

**Privacy boundary — hard, not a preference.** This app never receives bank
details, e-transfer reference numbers, or email bodies. Reconciliation happens
entirely in the ticketing system; only the conclusion crosses: `paymentConfirmed`,
`amountPaid`, and when. Guests' names, emails and headcounts do cross — the
triage and the banned check need them.

## The conversation with the owner

Settle these before anyone writes code. Each one maps to a field below.

1. **Identity.** What is a stable id for one submission in their system — one that
   never changes on resend or edit? That becomes `sourceId`.
2. **Groups.** Does one submission carry a group (N guys, M girls under one
   name), as the Google Form did? The app expects exactly that shape.
3. **Inviter.** How does the system record who invited the guest — a free-text name, a
   handle, a brother id? Free text works today (the app matches it to the
   roster and flags what it cannot match); a stable brother identifier would be
   better. Ask
   what it has.
4. **Timestamps.** When the guest submitted (`submittedAt`) and when payment was
   confirmed (`paymentConfirmedAt`), as ISO 8601 with an offset. The invite
   forecast is built from submission times, so these must be the real moments,
   not the time of the push.
5. **Payment.** What does "matched" mean in the system — exact amount, or any
   amount from the right sender? What is `amountPaid` when the transfer was
   short? A group discount paid by DM is the most common manual case; the app
   flags it for one-key approval, so it should send the real amount, not the
   tariff.
6. **Tariff.** The app holds each event's prices (guys and girls) and checks
   `amountPaid` against them. Where does the system get prices — and who changes
   them? One source of truth; the app's event page is the natural one.
7. **Event mapping.** How the system's event maps to this app's event. Simplest: the app
   shows each event's id in Settings → Integrations, and the owner stores it with
   their event.
8. **Push or pull.** The design is push: the system calls `POST /api/ingest/guests` on
   every new submission and every payment change, and may resend freely. Ask
   whether it can retry on failure (the app answers per row).
9. **The door.** The scanner checks bans through `POST /api/banned/check` today,
   and will pull the approved list through `GET /api/export/approved-guests`
   before doors to cache it — house wifi has failed mid-party before, so it must
   work offline. Everything the door should report back is in **Door data**
   below, in four parts: for each guest-list submission, when it was scanned
   and how many of the group actually came in; for everyone else let in, one
   row per person or group with its kind (paid at the door, sorority, a promo's
   free entry, a comp), headcount, time and amount; and at the end of the
   night, how many were refused and when each promo's cap was hit. Ask what
   the scanner records today against that list, field by field: what it
   already has, what is missing, and how it would add each missing field.
   Until the door sends these, the chair enters the door clicker's counts on
   the event page after doors close (door girls, door guys, sorority girls,
   free entries), and the app counts attendance from them.
10. **Environments.** Is there a test instance? The app's preview deployment
    runs on a separate database, so both sides can test without touching real
    guests.
11. **The day the owner graduates.** What happens to the system then, and can it always
    export a CSV? The app keeps CSV and Sheets import forever for exactly this.

## The contract

All requests: HTTPS, JSON, `Authorization: Bearer <key>`. Keys are issued from
Settings → Integrations, shown once, stored hashed, revocable in one tap, and
scoped (`ingest`, `export`, `banned`).

### Push guests — `POST /api/ingest/guests` *(to build)*

```json
{
  "eventId": "<the app's event id>",
  "guests": [
    {
      "sourceId": "sub_8f2c91",
      "firstName": "Jane",
      "lastName": "Doe",
      "email": "jane.doe@mail.example.edu",
      "guys": 1,
      "girls": 2,
      "invitedBy": "Adam Barlow",
      "submittedAt": "2026-10-09T21:14:05-04:00",
      "submittedPrice": 25,
      "amountPaid": 25,
      "paymentConfirmed": true,
      "paymentConfirmedAt": "2026-10-09T21:40:12-04:00",
      "checkedInAt": "2026-10-09T22:48:30-04:00",
      "checkedInGirls": 2,
      "checkedInGuys": 0
    }
  ]
}
```

- Up to 500 guests per call; resending the same `sourceId` updates that guest.
- `checkedInAt` is the first scan of the submission; `checkedInGirls` and
  `checkedInGuys` are how many of the group actually came in, and may grow on
  a resend as the rest of the group arrives. Null until the first scan. See
  *Door data*.
- Response, per row, so one bad row never rejects the batch:
  `{ "results": [{ "sourceId": "sub_8f2c91", "ok": true, "status": "APPROVED" }, { "sourceId": "…", "ok": false, "error": "girls must be a whole number" }] }`
- `status` is the app's decision — `APPROVED`, `PENDING` (not yet paid, or
  waiting on the chair), `FLAGGED` or `REJECTED` — returned for the system's
  display only.
- 401 bad key · 403 key lacks the `ingest` scope · 404 unknown event · 429 rate
  limited (retry after the `Retry-After` seconds).

### Pull the door list — `GET /api/export/approved-guests?eventId=…` *(to build)*

Returns the approved guests with `sourceId`, name, headcount and inviter, so the
scanner can cache it before doors. Nothing else — no emails, no payment detail.

### Check a ban — `POST /api/banned/check` *(live)*

```json
{ "name": "Jane Doe", "email": "jane.doe@mail.example.edu" }
```
→ `{ "banned": true }` or `{ "banned": false }`. Yes or no only: never the list,
never the reason. Auth today is the `SCANNER_TOKEN` environment variable in
Vercel (the chair sets it and gives the same value to the owner); it moves onto an
Integrations key when that page is built. Rate limited to 600 a minute.

## Door data

What the scanner and the door should report, what each figure feeds in the
app, and why. Today the app has two attendance sources: the scanner's
check-ins, once they arrive, and the door clicker's counts a chair enters under
*Correct figures* after doors close. The scanner's figures replace the
hand-entered ones; where both exist, the scanner wins and a disagreement is
flagged beside it, never averaged, as `lib/attendance.ts` already does.

### Per guest-list submission

Extends the guest row in `POST /api/ingest/guests`.

| Field | What it is | Feeds |
| :-- | :-- | :-- |
| `checkedInAt` | First scan of the submission (already in the contract) | Attendance, arrivals by time |
| `checkedInGirls`, `checkedInGuys` | How many of the group actually came in. A group of 3 where 2 showed is 2, not 3 | Show rate, attendance. The app currently counts the whole group as soon as one person scans, so this fixes that |

### Door entries

One row per person or group let in who is **not** a guest-list submission.
**Recommended: a new endpoint, `POST /api/ingest/door-entries`**, rather than
a list inside the guest payload. A door entry has no submission behind it and
its own idempotency key, and it arrives in bursts during the night when the
guest push is quiet; keeping the two apart keeps each payload simple and each
retry safe. Same auth and scope as the guest push, up to 500 rows a call,
resending a `sourceId` updates that row, and the response is per row.

| Field | What it is | Feeds |
| :-- | :-- | :-- |
| `sourceId` | Stable id, so resends update, never duplicate | Idempotency |
| `kind` | `PAID_AT_DOOR`, `SORORITY`, `PROMO_FREE`, `COMP` (brothers' guests, DJ, staff) | Which door figure it counts toward |
| `girls`, `guys` | Headcount of the entry | Door girls, door guys, sorority girls, free entries |
| `enteredAt` | Time of entry, ISO 8601 with offset | Arrivals by half hour, when a promo's cap was hit |
| `amountPaid` | For `PAID_AT_DOOR`; 0 otherwise | Walk-in revenue |
| `paymentMethod` | `CASH`, `E_TRANSFER`, `CARD`. The method only, never the details | Walk-in revenue split |
| `promoLabel` | For `PROMO_FREE`: which promo, as written in the app's tactic (the tactic's description or id) | The tactic's free entries and cost |
| `organization` | For `SORORITY`: which sorority, optional. An organisation, never a person | Which sororities come |

```json
{
  "eventId": "<the app's event id>",
  "entries": [
    { "sourceId": "door_0412", "kind": "PAID_AT_DOOR", "girls": 1, "guys": 2, "enteredAt": "2026-10-09T23:12:40-04:00", "amountPaid": 45, "paymentMethod": "CARD" },
    { "sourceId": "door_0413", "kind": "SORORITY", "girls": 4, "guys": 0, "enteredAt": "2026-10-09T22:31:05-04:00", "amountPaid": 0, "organization": "<the sorority>" },
    { "sourceId": "door_0414", "kind": "PROMO_FREE", "girls": 2, "guys": 0, "enteredAt": "2026-10-09T22:35:51-04:00", "amountPaid": 0, "promoLabel": "first 100 girls in free" },
    { "sourceId": "door_0415", "kind": "COMP", "girls": 0, "guys": 1, "enteredAt": "2026-10-09T22:05:00-04:00", "amountPaid": 0 }
  ],
  "summary": { "refusedAtDoor": 6, "capReachedAt": { "first 100 girls in free": "2026-10-09T23:41:12-04:00" } }
}
```

### Per event, at the end of the night

One `summary` object on the last door-entries call, or derived from the rows
above where the app can.

| Field | What it is | Feeds |
| :-- | :-- | :-- |
| `refusedAtDoor` | People turned away (banned hit, capacity, no ID), as a count, no names | Door operations |
| `capReachedAt` | For each promo with a cap, when the last free entry was used | The tactic's readout |

### How these map to the app's door figures

- **Door girls** = guest-list girls checked in + `PAID_AT_DOOR` + `PROMO_FREE` + `COMP` girls
- **Door guys** = the same for guys
- **Sorority girls** = `SORORITY`
- **Free entries** = `PROMO_FREE`
- **Walk-in revenue** = the sum of `amountPaid` on `PAID_AT_DOOR`
- **Attended** = door girls + door guys + sorority girls, which is all of the above

This is the rule the app already applies to the hand-entered figures: free
entries are a subset of door girls and guys, never added again, and sorority
girls are counted apart from both, so a promo's cost never includes them. Once
the scanner sends these, they replace the hand-entered figures. Where both
exist, the scanner wins and a disagreement is flagged, as `lib/attendance.ts`
does today; the mapping only holds once `checkedInGirls` and `checkedInGuys`
arrive, since the app otherwise counts a whole group when one person scans.

### Privacy

The boundary above extends to the door: door entries carry no names, no
emails and no payment details, only kinds, counts, times and amounts. The
payment method is the method alone. `organization` names an organisation,
never a person. `refusedAtDoor` is a count, never who or why.

## What the Social Chair builds, in order

Everything below follows patterns already in the repository, and each step
ends with `npm run verify` green. With Claude Code, point it at this file and
`SPEC.md` §4a.

1. **`integration_key` table and Settings → Integrations** (ADMIN only): create
   a key with a label and scopes, shown in plaintext once and by prefix after;
   list with created, last used, revoke; recent activity (key, event, rows,
   outcome); each upcoming event's id; the endpoint URL and a copyable example
   payload. SHA-256 the key — it is a random token, not a password.
   *Pattern:* `app/api/banned/check/route.ts` (constant-time compare, rate
   limit), `app/(app)/more/access` (an ADMIN settings screen).
2. **`POST /api/ingest/guests`**: Zod-validate, map each row to the existing
   `ParsedGuest` (`lib/ingest/types.ts`) with `source: "TICKETING_API"`, write
   through `importGuests` (`lib/guests.ts`) — which upserts on
   `(eventId, source, sourceId)` and matches inviters to brothers — then call
   `autoApproveClean` (`lib/triage.ts`), exactly as the CSV import does in
   `app/(app)/events/[id]/actions.ts`. Log every call. Refuse any field the
   privacy screen forbids (`screenColumn` in `lib/ingest/types.ts`).
3. **`GET /api/export/approved-guests`**, same key auth, `export` scope.
4. **Move the scanner onto a key** (`banned` scope) and retire `SCANNER_TOKEN`.
5. **Security.** Run the `security-review` skill on the endpoints, and
   `claude-security` once on this one public surface (SPEC §11a). Add a
   `check:ingest` case for the new adapter and a smoke route for the page.
6. **Docs.** README's Deploying section and SPEC §4a: mark each piece built.
7. **Door entries** *(to build)*: a `door_entry` table (event, `sourceId`,
   kind, girls, guys, `enteredAt`, `amountPaid`, `paymentMethod`,
   `promoLabel`, `organization`), unique on `(eventId, sourceId)`, and
   `POST /api/ingest/door-entries` written the way the guest push is; the
   `summary` stored on the event. Add it to `BACKUP_TABLES` after events.
8. **Attendance from the door** *(to build)*: `checkedInGirls` and
   `checkedInGuys` on the guest row, and `lib/attendance.ts` reading them plus
   the door entries by the mapping above, with the hand-entered counts as the
   fallback it already has and the disagreement flag it already raises.
9. **The tactic readout from the door** *(to build)*: free entries and the cap
   time for a tactic from `PROMO_FREE` rows matched by `promoLabel`, in place
   of the hand-entered figure, with the same "estimate" rule when neither is
   there.
10. **Walk-in revenue from the door** *(to build)*: summed from
    `PAID_AT_DOOR` rows, by payment method, in place of the hand-entered
    figure.

## Test, then go live

1. On **preview**: create a test event, issue a key, give it to the owner with
   the preview URL. They push a handful of fake guests (never real ones — preview is
   shared), including a resend, an edit, a short payment and a check-in. Then
   the door: a group of three where two come in (`checkedInGirls` and
   `checkedInGuys` below the group's size), a paid-at-door entry with an amount
   and a method, a sorority entry, and a promo free entry past the promo's cap
   with the cap time in the summary.
2. Confirm in the app: no duplicates after the resend; the short payment lands
   in triage as a price mismatch; the unpaid list and the dashboard's guest card
   show the rest; the check-in shows as attended. Once the door steps are
   built: the partial group counts two, not three; the paid-at-door entry is
   walk-in revenue; the sorority entry is a sorority girl and never a free
   entry; the promo entry past the cap counts as a free entry and the tactic's
   readout shows when the cap was hit.
3. On **production**: issue a new key (preview keys never carry over), run one
   real event with the CSV export as a safety net beside it, and compare the two
   on the event page.
4. After the first live event: the pacing forecast and show rate start learning
   from it. Nothing else to switch on.

**If anything breaks on the night:** revoke the key, export the CSV from the
ticketing system, and import it on the event page. That path never goes away.

## A first message to the owner

Settings → Integrations builds it with the owner's name and the system's, and
a fuller prompt to hand the owner or an LLM to build their side.
