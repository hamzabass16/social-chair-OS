# The guide

Every page in the app, in order of the tabs: what it is for, when in the runway
you use it, what you can do there, what feeds it, and the mistakes to avoid.
The **?** beside a page's title opens its section here.

## How to use this guide

**What it's for.** The whole app in words, one section per page. The tour at
first sign-in teaches the shape of the app; this is the detail behind it.

**When.** Whenever a page is new to you, or a control does something you did
not expect. The **?** beside every page's title opens that page's section.

**What you can do here.** Open any section. Replay the tour from Settings →
This app.

**What feeds it.** The file `docs/guide.md` in the repository. The app shows it
as written, so the guide and the app change together.

**Common mistakes.** Treating the guide as the rules. The Manual is the rules
and the reasons; the guide only says how the app carries them out.

## Dashboard

**What it's for.** What needs you now. A calendar of every party (past,
scheduled, planned, and last year's not yet scheduled), with each runway drawn
as one band, and cards beneath it for the next party by phase.

**When.** Every day you work on the role. Cards follow the runway: stock and
equipment from T−14, the guest list from T−7, the roster from T−2, readiness on
the night, and the leftover count and results import after.

**What you can do here.**
- Tap a day on the calendar to see its tasks and events, and tick tasks there.
- A faded party is last year's, moved forward a year, not yet scheduled: open it
  to create the event, pre-filled.
- Alerts at the top say what is late or missing: a hard deadline passed, a
  backup due, a document that could not be read, a difference waiting in Sync
  review. Each carries *What this means, in the guide*, which opens its
  section here.

**What feeds it.** Events and their tasks, the Annual Party Calendar in the
Manual, last year's events, and the checks behind each alert.

**Common mistakes.** Ignoring a ghost party: it means last year's party has no
event yet, and its alert comes four weeks out for a reason. In summer, the
Dashboard tab still opens this page; the Summer tab is Summertime Planning.

## Events

**What it's for.** Every party in the term, past and upcoming, and the way into
each one.

**When.** Creating a party, and opening one to work on it.

**What you can do here.** Open an event. Create an event. Switch the term with
the term selector to see another year's events.

**What feeds it.** The events created in the app, and the historical events
imported from past guest lists.

**Common mistakes.** Creating a second event for a party that already has one.
Open the existing event instead; its timeline and roster are already built.

## Create an event

**What it's for.** A new party, with its timeline, job posts, pricing and
pre-doors checklist copied from the standards at the moment it is created.

**When.** As soon as a party is decided, ideally more than two weeks out, so the
whole runway from T−14 applies.

**What you can do here.** Name the party, pick the date, the type (party or
darty) and the number of floors, and create it. Starting from a calendar slot
or a ghost party fills these in.

**What feeds it.** The runway, job posts, tariff, shift times and pre-doors
checks in Settings → Standards. The event keeps its own copy of each.

**Common mistakes.** Expecting a later change to a standard to reach an event
already created. It does not, on purpose. To bring upcoming events into line,
use *Apply to upcoming events* on that standard's page.

## The event page

**What it's for.** One party end to end: its figures, its guest list, its
arrivals, its posts and its own settings.

**When.** Throughout the runway, and after the party to import results and
read how it went.

**What you can do here.**
- Import the guest list from a CSV or a Google Sheet, or type the figures in.
- Read approval rate, revenue and the inviter table, and compare with
  neighbouring events.
- Watch invites arrive against past events, and log each post you make so the
  app can learn which posts move invites.
- Edit this event's own tasks, posts, pre-doors checklist and tariff. The
  standard is untouched. A post's brothers are a range: at least, at most,
  and any condition in the Manual's words.
- After doors close, enter the door clicker's counts under *Correct figures*:
  door girls, door guys, sorority girls (let in free, counted apart from door
  girls; 0 when there were none) and free entries under a promo. Each keeps
  who entered it and when. *Attended* is then counted by hand from them, and
  the page and Analytics say so; with a count still blank, the page names it,
  and Analytics leaves that event out of its total until it is in. Once the
  ticketing system's scanner sends check-ins, those are the figure, and a hand
  count that disagrees is flagged beside it, never averaged in.
- Record a tactic under *Tactics*: a promo or a trick for this party ("first
  100 girls in free"), with its type, who it is for, any cap and window, when
  and where it was announced, the cost per use, the hypothesis with its target,
  and the events it is compared with (the last three of the same type unless
  you change them). Add it before doors open; edit or remove it until then.
  Once doors open, the hypothesis and baseline lock, and after the party the
  readout appears: this event against the baseline on sign-ups (with the
  arrival curve from the announcement), approved girls and guys, the ratio,
  revenue and attended, the cost (free entries × cost per use, or the cap as an
  estimate), net revenue, and whether the target was met. Then record the
  verdict, worked, didn't work or unclear, with a one-line reason. A tactic
  added after doors is kept, marked *recorded after the party*.

**What feeds it.** The guest list you import, the door counts you enter, the
event's own copies of the standards, and past events for comparison.

**Common mistakes.** Editing an event's posts or tariff when the standard is
what needs to change. If the change should apply to every future party, make
it in Settings → Standards. Putting sorority girls under Door girls or under
Free entries: they are their own count, so a promo's cost never includes them.

## Timeline

**What it's for.** The runway, one page per day from T−14 to T−0 and T+1, with
each task, its owner and its time.

**When.** Daily through the runway. The hard deadlines are the ones that cost a
party if missed.

**What you can do here.** Open a day. Tick tasks done. Assign an owner. Add,
edit or remove a task on this event only.

**What feeds it.** The runway in Settings → Standards, copied onto the event
when it was created, and the Manual's timelines behind it.

**Common mistakes.** Changing a task here to fix the runway for good. That
changes this event only. To change the runway, use Settings → Standards →
Runway, which also gives you the lines for the Manual.

## Roster

**What it's for.** Who works which post, in which shift, and the export to the
Messenger chat.

**When.** From T−2, and final before the pre-party meeting.

**What you can do here.**
- Assign brothers to posts and shifts. Each post shows how many it takes, as the
  Manual gives it: one number, or a range such as 1–2, with any condition
  beside it ("4 at close", "if needed").
- Any count within a post's range is fine. Below its minimum or above its
  maximum shows a warning in that shift; it never stops you.
- Read the fill: the roster is 100% filled when every post has at least its
  minimum in every shift. A post the Manual makes optional (0 at least) can
  stay empty.
- Group by pledge class, or rank across everyone. The ranking is advisory.
- See who is double-booked and who is not on the roster.
- Export as Messenger text, or as a printable PDF; both show each post's range.

**What feeds it.** The event's job posts, the brothers in Settings →
Brothers, their competency and voluntary-help ratings, and the weights.

**Common mistakes.** Leaving a brother inactive who is working: inactive
brothers do not appear in the pickers. Deleting a brother to tidy the list:
never delete, deactivate. Reading a range as a target: 1–2 means one is
enough.

## Guests

**What it's for.** Triage of the guest list in batches, and the unpaid list.

**When.** From the day invites open (T−7 for a party, T−5 for a darty) until the
list locks at 6:00 PM on T−0.

**What you can do here.**
- Work the queue batch by batch: approve, deny, apply a group discount, skip.
  Every decision can be undone.
- Open the unpaid list, grouped by inviter, with a chase list per brother.

**What feeds it.** The guest list imported on the event page, the banned list,
and the tariff.

**Common mistakes.** Approving past a flag without reading it. A banned match
or a price that does not add up is flagged for a reason.

## Beverage

**What it's for.** How many batches of punch, what to buy and where, and
the finished strength.

**When.** Two weeks out for a Spirits Direct case order; otherwise before the
City Liquor run.

**What you can do here.** Enter the batch count or the expected guests and
floors. Read what to buy, what stock already covers, the mixers, and the ABV,
which is always shown.

**What feeds it.** The prices in the Beverage document in Drive, synced daily
and kept in step through Sync review, and the stock on hand.

**Common mistakes.** Updating a price in the app and not in the Beverage
document, or the other way round. Sync review shows the difference; resolve it
there.

## Stock

**What it's for.** What is on hand: spirits, mixers and supplies, and every
movement in and out.

**When.** After each party, and before buying for the next.

**What you can do here.** Count stock after an event. Read the ledger of what
came in and went out. Add up to three photos to an item, as on Equipment.
Export the equipment and stock report.

**What feeds it.** The counts you record, and what the beverage plan used.

**Common mistakes.** Skipping the count after a party: the next beverage plan
then assumes stock that is gone.

## Equipment

**What it's for.** What the house owns and keeps: equipment and decorations by
party theme, with how many, where each lives and its condition. The Long &
McQuade quantities for a one- and a two-floor party. And the pull list for a
party: what to take out of storage, and what to rent.

**When.** At T−14, before ordering decorations. In the week before the party,
following the runway's equipment tasks. At T+1, after teardown.

**What you can do here.** Add an item. Open one to take or choose up to three
photos, one of them the main one that lists, the pull list and the report
show; decorations matter most. Photograph the item, not people. Record what
happened to it: added, used up, broken, lost, or recounted, tied to an event if
you like. Every
change is kept with who made it and when. Edit an item's theme, location or
condition, or retire it; nothing is deleted. Edit the rental shop list.
Export the equipment and stock report, as a viewer too. The file is named with
the date first, so the reports folder sorts by it. The app cannot write to
Drive: upload the file to the Equipment & Stock Reports folder yourself. The
page links to it once the file is downloaded.

**What feeds it.** What you record here. The two equipment documents in Drive
are retired: the app holds this list, like stock.

**Common mistakes.** Skipping the T+1 update: the next pull list then counts
what broke or went missing. And not uploading the report to the Equipment &
Stock Reports folder after it: the newest report there is the list if the app
is ever down.

## Pre-doors

**What it's for.** The checks before doors open, in run-sheet order, each
recorded with who did it.

**When.** On the night, before 10:00 PM.

**What you can do here.** Tick each check and record who did it. The roster
check is read from the roster, never ticked. Edit this event's checklist
without touching the standard.

**What feeds it.** The event-day checks in Settings → Standards, copied onto
the event.

**Common mistakes.** Ticking a check nobody did. The record is who did it, for
the night and for the next chair.

## Analytics

**What it's for.** How the parties went, this term or all time: the conversion
funnel, every event side by side, the inviter leaderboard, girl-to-guy ratios
and the operational figures.

**When.** After each party, and when planning the next term.

**What you can do here.** Switch between this term and all time. Read the
funnel, the events table and the leaderboard. Read arrival history and what it
supports. The leaderboard keeps the chapter's own account apart by the handle
in the Instagram link under Settings → Accounts; when that link is not the
profile, the leaderboard says so instead of ranking the account as a brother.

**What feeds it.** Imported guest lists and the figures on each event.
Flagged figures are never summed.

**Common mistakes.** Reading a total without reading which events it covers.
Each total says so.

## Custom metrics

**What it's for.** Your own figures, written as a formula over what each event
already holds.

**When.** When a question comes up that the built-in figures do not answer.

**What you can do here.** Add a metric, name it, write its formula, order the
metrics, and retire one you no longer need. Show-up rate is `attended /
approved`; a free-entry promo's cost is `free_entries` times the girls' price.

**What feeds it.** Each event's figures, the door counts entered after the
party among them (`door_girls`, `door_guys`, `sorority_girls`,
`free_entries`), and `attended`: the scanner's check-ins, or failing those the
hand count. A formula only reads the listed variables, and a door count not
yet entered leaves that event out, saying so.

**Common mistakes.** Writing a formula over a figure that is missing for some
events: those events are left out, and the metric says so.

## Tactics log

**What it's for.** Every tactic ever run, across all terms, newest first: the
event, the type and description, the hypothesis, the result against its
target, the cost, the verdict and the reason. Repeats of a type are grouped
with a running record, "Free entry: 2 worked, 1 unclear", and the average
lift on their target metric. Failures stay in on purpose.

**When.** When planning a party and deciding whether to run a promo, and after
each party once its verdict is in.

**What you can do here.** Filter by type and by verdict. Read the record for a
type before repeating it. Open an event to see the full readout. The table
view lists every row; on a phone each tactic is its own card.

**What feeds it.** The tactics recorded on each event's page, the figures each
event holds, and the door figures entered after the party. A tactic recorded
after doors opened is marked, because its bet was not set in advance.

**Common mistakes.** Calling a tactic proven after one party. One party isn't
proof: the night, the weather and the calendar move the figures as much as a
promo does, so run a tactic more than once before calling it. And making a
tactic a standard from here: that goes through Settings → Standards, with the
readouts as the reason.

## Summer

**What it's for.** Summertime Planning: the checklist for the summer before
the term, the ideas board, and next year's plan.

**When.** From the end of one term to the start of the next.

**What you can do here.** Work the checklist and record meetings. Open the ideas
board and the plan.

**What feeds it.** The summer steps in Settings → Standards, and the Manual's
Phase 0.

**Common mistakes.** Leaving the checklist to August. The meetings in it need
people who are away in summer.

## Ideas board

**What it's for.** Every past chair's unfinished projects and ideas, in the
chain of Social Chairs, with their status.

**When.** Summer planning, and whenever you want an idea for a party.

**What you can do here.** Filter by kind, area and status. *Adopt* an idea for
the current term, which puts it in that term's plan. Edit an idea. When an idea
leaves a chair's Unfinished Projects, say what became of it: done (credited to
that chair's term, and pre-selected when it now sits in his Footprint), renamed
to a new entry (its status and plan carry across), or dropped with a reason.
*Sync now* brings in the Manual at once. Check each idea's tags: each arrives
with the app's suggestion, marked *Suggested*; confirm it in one click, or edit
its kind and areas. When all of one chair's are right, *Confirm all* confirms
them together, each kept with your name and the date; the two latest chairs'
lines are shown, earlier chairs' fold away behind a count. Add an area from
the edit form when the list lacks one.
Tags live here, never in the Manual: write your Footprints as prose.

**What feeds it.** The Manual's Footprints table, and the statuses set here.
Opening the board asks Drive, in the background, whether the Manual changed:
at most once every five minutes, and it syncs only if it did. A new chair's row
joins the chain, a new entry arrives as an open idea, a reworded one is
updated, and an entry the app cannot read is shown as such, never skipped. A
chair whose row is no longer in the table keeps his place, marked, until Sync
review records that the row went on purpose.

**Common mistakes.** Editing an idea's title here when the Footprints table is
the source: the next sync follows the Manual. Renaming an entry in the Manual
without settling the old one here: it waits, marked no longer in the Manual.
And choosing *Renamed* for an entry split from an old one: a rename carries the
old status across; a split is *Done* or *Dropped*, and the new entry keeps its
own.

## The plan

**What it's for.** Next year's plan: the calendar of parties and the notes from
the summer meetings.

**When.** Summer, before the term starts.

**What you can do here.** Edit the plan's sections, which save as you type.
Download it as a PDF.

**What feeds it.** The calendar, the ideas you adopt, and the meeting notes.

**Common mistakes.** Waiting for a finished plan before sharing it. It saves as
you go, and the PDF is always current.

## Reference

**What it's for.** The Manual, the Beverage document, The Greens and the floor
plans, readable in the app.

**When.** Whenever you need the rules or the reasons, and on the night.

**What you can do here.** Read a document, search it, open an earlier version,
and jump to the document in Drive to edit it.

**What feeds it.** The Drive documents, synced daily. The repository's copies
stand in only on a fresh install.

**Common mistakes.** Editing in the app: Reference is read-only. Edit in Drive,
and the next sync brings the change in.

## Settings

**What it's for.** Everything that is not a party: the chapter, the standards,
the documents, the accounts, and this app.

**When.** Rarely, and at the start and end of each term.

**What you can do here.** Open any of the pages below. Replay the tour, and
open this guide, from *This app*. See how much of the free database the photos
use: the dashboard warns at 60%.

**What feeds it.** Each page's own section below.

**Common mistakes.** Changing a standard from an event page when Settings is
where the standard lives.

## Brothers

**What it's for.** The roster: every brother, active or not, with competency
and voluntary-help ratings.

**When.** At the start of each term, and when a pledge class joins.

**What you can do here.** Add a brother, edit one, rate competency and
voluntary help, and switch a brother to inactive.

**What feeds it.** You. Brothers never sign in.

**Common mistakes.** Deleting a brother. Never delete: past rosters and the
inviter leaderboard point at those rows. Switch him to inactive.

## Banned list

**What it's for.** Who is banned, why, and when the ban was lifted.

**When.** After an incident, and when reviewing old bans.

**What you can do here.** Add a ban with the reason and the event. Edit it.
Lift it.

**What feeds it.** You. The list is never shared to a document. The door
scanner can ask only yes or no.

**Common mistakes.** Recording who reported the incident. The app never records
the reporter, to protect the brother who saw it.

## Access

**What it's for.** Who can sign in, and their role: ADMIN or VIEWER. One to three
operators, ever.

**When.** At handover, and when someone requests access.

**What you can do here.** Add an email with a role; adding it is the
invitation, and no email is sent. Approve or deny a request. Change a role.

**What feeds it.** Sign-in requests, and the emails you add.

**Common mistakes.** Expecting the app to email the person. Tell them yourself.

## Sync review

**What it's for.** Every difference between the Drive documents and the app,
each one step from resolved, and every change waiting for its line in the
Manual's Change Log.

**When.** Whenever the dashboard says something is waiting here.

**What you can do here.**
- Apply the document's side of a difference, or keep the app's.
- Copy the sentence and the Change Log line for a change, and paste them into
  the Manual. The change closes when a sync finds its code. Changes that share
  one text show it once, with every row they need.
- Answer for a chair whose row is no longer in the Footprints table: *Remove
  from the chain*, with a reason that is kept with your name and the date, or
  leave it. Until you remove him he keeps his place on the board and his ideas
  stay as they were, so a blank line typed into the table costs nothing; a row
  that comes back clears the removal. When the table itself cannot be read,
  the section says so instead of going quiet.
- See why a change is still open: the code the app looked for, and the nearest
  row it found. Then, if it is truly done, *Mark as resolved* with a one-line
  reason, kept with your name and the date under *Resolved by hand*.
- For a section the app holds, confirm the app needs the same change, or say no
  app change is needed.
- Copy an edit the Manual owes for a change in how the app works, in a section
  that is the Manual's own. It owes no Change Log line, and goes away once a
  sync finds the new wording. List markers, bold, spacing and a name Drive made
  a link don't count as a difference. A pasted line that still differs shows
  only the words that differ, not the whole text again.
- Under *Keeping the documents readable*: every note the documents keep, the
  two sentences that state how the sync works, and the Change Log's heading.

**What feeds it.** The Drive documents, synced daily, and the standards in the
app.

**Common mistakes.** Using *No app change needed* for a change made in the app.
That is for the other direction and skips the Change Log.

## Standards

**What it's for.** What new events copy and the app applies: job posts, the
calendar, beverage prices, the tariff, and the six the app holds
(the runway, event-day checks, risk calls, shift times, summer steps and
handover steps).

**When.** When a rule changes, not an event.

**What you can do here.** Add, change or remove an item, with a reason. For the
six the app holds, *Record this in the Manual* gives you the sentence and the
Change Log line to add; a handover step already ticked on the open handover is
named there, since it keeps the words it was done under. Apply a change to
upcoming events.

**What feeds it.** The Drive documents for the synced standards, and your
changes for the six the app holds.

**Common mistakes.** Closing *Record this in the Manual* and forgetting it. It
stays in Sync review until the Change Log line is in the Manual.

## Documents

**What it's for.** Which Drive file each synced document is, and the Drive
folders the app links to without reading: the Equipment & Stock Reports
folder.

**When.** When a document is replaced by a new file rather than edited, or a
folder is moved.

**What you can do here.** Change a document's Drive id, or switch to a
replacement the sync has found. Paste a folder's new link.

**What feeds it.** The sync, which raises an alert when a document is trashed,
moved out of the folder, or has a newer copy beside it.

**Common mistakes.** Making a copy of a document to edit it. Edit the original,
or switch the id here.

## Terms

**What it's for.** One academic year each, and who chairs it.

**When.** Before the current term ends.

**What you can do here.** Create the next term, name its Social Chair, and make
a term active.

**What feeds it.** You. A new term with a new chair opens the handover.

**Common mistakes.** Leaving the next term uncreated: the dashboard warns a
month out, and loudly once no term covers today.

## Accounts

**What it's for.** What the app and the role run on, and who holds each now,
including the technical steward.

**When.** At handover, and when an account changes hands.

**What you can do here.** Add, edit or retire an account, and name who holds it.

**What feeds it.** You, and each handover, which moves an account to the
incoming chair as its step is done.

**Common mistakes.** Leaving an account with a chair who has left. If its owner
loses access, the app can break with nobody able to repair it.

## Integrations

**What it's for.** The outside systems the app connects to, who runs each, and
how.

**When.** When the ticketing integration is set up with its owner.

**What you can do here.** Record the system and its owner, read the
integration brief, and copy the message to send them. The brief and the
prompt now cover the door too: partial group check-ins, everyone let in who
is not on the guest list by kind, and the end-of-night counts, with how each
maps to the door figures the chair enters by hand until then.

**What feeds it.** You, and the brief in the repository.

**Common mistakes.** Guessing the contract with the ticketing system. Agree it
with its owner first.

## Working on the code

**What it's for.** Setting up a coding assistant and using it safely, for a
chair who is not a developer, and who the technical steward is.

**When.** Before the first change to the app, and at the start of every
session with the assistant.

**What you can do here.** Read the setup guide. Copy the first message to paste
into every session. See who holds the steward role.

**What feeds it.** The repository's guide, and the steward named in Settings →
Accounts.

**Common mistakes.** Starting a session without the first message. It makes the
assistant read the rules and wait for your yes.

## The Greens

**What it's for.** The AP password pool: the names approved to be drawn as the
password at the 6:00 PM T−0 guest list lock.

**When.** When new names appear, and when adding one.

**What you can do here.** Approve or deny a new name from Drive. Add a name in
the app.

**What feeds it.** The Greens document in Drive. Its text is never kept; only
names you approve are shown or drawn.

**Common mistakes.** Approving a name without reading it. Nothing unreviewed is
ever drawn, so the review is the whole protection.

## Notifications

**What it's for.** A morning digest to your devices, sent only when there is
something to do.

**When.** Once, on each device, and again after a handover.

**What you can do here.** Turn notifications on for this device, send a test,
and see your other devices.

**What feeds it.** The dashboard's alerts and the day's tasks.

**Common mistakes.** Turning them on in a browser tab on an iPhone. It needs the
app opened from the Home Screen, on iOS 16.4 or later.

## Backup

**What it's for.** A download of everything the app holds that cannot be
rebuilt from the repository.

**When.** Every 30 days, before any change to the database, and before a
handover. The dashboard asks when one is due.

**What you can do here.** Download a backup, the photos, and the document
history: the last two are files of their own, fetched a page at a time. Keep
the three files together. If the main backup ever nears what one download can
carry, the button says so and what to do.

**What feeds it.** The database.

**Common mistakes.** Keeping the file where others can open it. It holds
guests' personal data. And downloading the backup without the photos: a photo
cannot be taken again once the item is gone.

## Handover

**What it's for.** Moving the role to the next chair: every step in order,
with progress kept, including the Vercel move and closing the old chair's
access.

**When.** Once the new term names a different chair, and until every step is
done.

**What you can do here.** Tick each step. Read each step's runbook in place.
Add a step of your own, and edit or remove the ones you added. A step from the
handover standard is changed in Settings → Standards, and the open handover
follows: an unticked copy takes the new words, a retired step leaves, and a
ticked one keeps the words it was done under, and says so under the step.

**What feeds it.** The handover steps in Settings → Standards, and the accounts
in Settings → Accounts.

**Common mistakes.** Demoting yourself before the incoming chair has signed in
as an ADMIN. Do that last.
