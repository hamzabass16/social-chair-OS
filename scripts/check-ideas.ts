/**
 * The ideas board against the Manual: the Footprints parser, and what a sync
 * does to each idea.
 *
 *   npm run check:ideas
 */
import { readFileSync } from "node:fs";

import { ideaKey, ideasInCell, parseFootprints, unreadableInCell } from "../lib/footprints";
import { driveChanged, shouldCheck } from "../lib/manual-check";
import { footprintDraft } from "../lib/footprint-draft";
import { brainstormPrompt, drawPair, parsePastedIdeas, stressFor } from "../lib/generator";
import { suggestTags } from "../lib/idea-tags";
import {
  confirmedBy,
  newIdeaValues,
  refreshValues,
  suggestedFrom,
  creditedTermLabel,
  chairsFromIdeas,
  chainWithKnown,
  keysOfMissingChairs,
  suggestSettlement,
  finishedFromChairs,
  ideasFromChairs,
  needsMatch,
  planIdeaRestore,
  planReconcile,
  suspiciousEmpty,
  type ExistingIdea,
  type RestorableIdea,
} from "../lib/ideas-reconcile";
import { IDEA_SEED } from "../lib/seed-data/idea-seed";

let failed = 0;
function is(actual: unknown, expected: unknown, what: string) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) return;
  failed++;
  console.error(`FAIL ${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

/* ── The Manual as mirrored ─────────────────────────────────────────────── */
const manual = parseFootprints(readFileSync("context/the-manual.md", "utf8"));
is(manual.ok, true, "the Manual's Footprints table parses");
const chairs = manual.ok ? manual.chairs : [];
const first = chairs.find((chair) => chair.name === "Br. Alex Example");
is(first?.chairClass, "2027", "the chair's class");
is(first?.reign, "2024-2025, 2025-2026", "the chair's reign");
is(chairs.some((chair) => chair.name === "Br. Sam Sample"), true, "a chair with an empty row is still in the lineage");
const found = ideasFromChairs(chairs);
is(found.length >= 20, true, "the Unfinished Projects are all read");
is(found.some((idea) => idea.key === "qr-bracelets-for-every-guest"), true, "a plain bolded title");

// Every seeded idea is still in the Manual — or DONE, and moved to a footprint.
for (const [key, seed] of Object.entries(IDEA_SEED)) {
  if (seed.status === "DONE") continue;
  is(found.some((idea) => idea.key === key), true, `seeded idea "${key}" is still in the Manual`);
}

/* ── The cell parser ────────────────────────────────────────────────────── */
is(ideaKey("All hangers, no tape"), "all-hangers-no-tape", "key is a slug of the title");
const cell =
  "**Ticket tiering:** Early bird, general.<br>  - **[**Setup Photos Repository**](https://drive.google.com/x)**:** Folder of setups.";
is(
  ideasInCell(cell).map((idea) => [idea.title, idea.description]),
  [
    ["Ticket tiering", "Early bird, general."],
    ["Setup Photos Repository", "Folder of setups."],
  ],
  "a bolded title, and a bolded link",
);
is(
  ideasInCell("**Direct guest feedback:** A loop.  **Decorations Tracker.** Keep track of decoration stock.").map((idea) => [idea.title, idea.description]),
  [
    ["Direct guest feedback", "A loop."],
    ["Decorations Tracker", "Keep track of decoration stock."],
  ],
  "a title that ends in a full stop is its own idea, not the tail of the one before",
);
is(found.some((idea) => idea.key === "decorations-tracker"), true, "the Manual's Decorations Tracker is on the board");
is(parseFootprints("| a | b |\n| - | - |").ok, false, "no Footprints table fails loudly");

/* ── What a sync does ───────────────────────────────────────────────────── */
const idea = (key: string) => ({ key, title: key, description: "", chair: "Br. X", chairClass: "2029", reign: "2026-2027" });
const board = (key: string, patch: Partial<ExistingIdea> = {}): ExistingIdea => ({
  key,
  source: "MANUAL",
  inManual: true,
  status: "OPEN",
  mergedIntoKey: null,
  ...patch,
});

const plan = planReconcile(
  [idea("kept"), idea("brand-new")],
  [
    board("kept"),
    board("finished", { status: "DONE" }),
    board("renamed"),
    board("chair-added", { source: "APP", inManual: false }),
  ],
);
is(plan.insert.map((i) => i.key), ["brand-new"], "a new title is inserted");
is(plan.refresh.map((i) => i.key), ["kept"], "an existing title is refreshed");
is(plan.leave, ["finished", "renamed"], "ideas gone from the column are marked out of the Manual");

// The intended flow: finished, moved to the footprint. Stays, done, not flagged.
is(needsMatch(board("finished", { status: "DONE", inManual: false })), false, "a DONE idea leaving is not flagged");
// Anything else leaving is probably a rename, and is flagged.
is(needsMatch(board("renamed", { inManual: false })), true, "an open idea leaving is flagged");
is(needsMatch(board("renamed", { inManual: false, status: "IN_PROGRESS" })), true, "an in-progress idea leaving is flagged");
is(needsMatch(board("renamed", { inManual: false, mergedIntoKey: "new-name" })), false, "a matched rename is not flagged again");
is(needsMatch(board("dropped", { inManual: false, status: "DROPPED" })), false, "a dropped idea leaving is not flagged");
is(needsMatch(board("chair-added", { source: "APP", inManual: false })), false, "a chair's own idea is never flagged");

/* ── A board built after a DONE idea moved to a footprint ─────────────── */
// A fresh database never saw Setup Photos Repository in an Unfinished cell: it
// was moved to Br. Alex Example's footprint first. It must still land DONE.
const seededDone = (key: string) => IDEA_SEED[key]?.status === "DONE";
const finished = finishedFromChairs(chairs, seededDone);
is(finished.map((i) => [i.key, i.chair]), [["setup-photos-repository", "Br. Alex Example"]], "the moved idea is read from his footprint, credited to him");
is(IDEA_SEED["setup-photos-repository"]?.doneTerm, "2025-26", "…in 2025-26");
const fresh = planReconcile(found, [], finished);
is(fresh.insert.length, 22, "a fresh board gets the 22 still in Unfinished");
is(fresh.insertDone.map((i) => i.key), ["setup-photos-repository"], "…and the one already moved, inserted DONE");
is(planReconcile(found, [board("setup-photos-repository", { status: "DONE", inManual: false })], finished).insertDone, [], "a board that kept it does not get it twice");
is(planReconcile([idea("setup-photos-repository")], [], finished).insertDone, [], "while still in Unfinished it is an ordinary insert");
is(finishedFromChairs(chairs, () => false), [], "only an idea known to be DONE is read from a footprint");

is(suspiciousEmpty([], [board("kept")]), true, "no ideas where there were some: refused");
is(suspiciousEmpty([], []), false, "no ideas on an empty board: fine");

/* ── The generator ──────────────────────────────────────────────────────── */
const pool = [
  { key: "photo", title: "Photo spot", description: null, kind: "SPECTACLE" as const, areas: ["production"], status: "OPEN" },
  { key: "lights", title: "Sound-sync lights", description: null, kind: "SPECTACLE" as const, areas: ["production"], status: "OPEN" },
  { key: "qr", title: "QR bracelets", description: null, kind: "SYSTEM" as const, areas: ["door"], status: "OPEN" },
  { key: "tyvek", title: "Tyvek bands", description: null, kind: "SYSTEM" as const, areas: ["coat check"], status: "OPEN" },
  { key: "dms", title: "Automate DMs", description: null, kind: "SYSTEM" as const, areas: ["social media"], status: "OPEN" },
  { key: "done", title: "Setup photos", description: null, kind: "SYSTEM" as const, areas: ["door"], status: "DONE" },
];
const halloween = stressFor({ type: "PARTY", floors: "TWO", date: "2027-10-15", expectedGuests: 600, typicalGuests: 420 });
is(halloween?.areas, ["door", "safety"], "a night well above the usual stresses the door and safety");
is(stressFor({ type: "PARTY", floors: "TWO", date: "2027-10-15", expectedGuests: 430, typicalGuests: 420 })?.areas, ["door", "coat check"], "a usual-sized October party: the default");
is(stressFor({ type: "DARTY", floors: "TWO", date: "2028-01-29" })?.areas, ["coat check", "door"], "a winter night stresses coat check");
is(stressFor({ type: "PARTY", floors: "ONE", date: "2027-11-12" })?.areas, ["production"], "a one-floor night: production");
is(stressFor({ type: "PARTY", floors: "TWO", date: "2027-09-10" })?.areas, ["social media", "door"], "September: a first impression");
is(stressFor({ type: "DARTY", floors: "TWO", date: "2027-06-20" })?.areas, ["darties", "production"], "a summer darty");
is(stressFor({ type: "PARTY", floors: "TWO", date: "2027-10-15", expectedGuests: 600, typicalGuests: null })?.areas, ["door", "coat check"], "no history, no size call");
is(drawPair(pool, halloween, 7), drawPair(pool, halloween, 7), "the same seed draws the same pair");
let doorPicks = 0;
for (let seed = 1; seed <= 300; seed++) {
  const pair = drawPair(pool, halloween, seed);
  is(pair.spectacle?.kind ?? "SPECTACLE", "SPECTACLE", "the spectacle side is a spectacle");
  is(pair.system?.status ?? "OPEN", "OPEN", "only OPEN ideas are drawn");
  if (pair.system?.areas.includes("door")) doorPicks++;
}
// One of three open system ideas is in the door area; weighted 3:1 it should come up about 60% of the time.
is(doorPicks > 140, true, `weighting favours the stressed area (${doorPicks}/300 door picks)`);
is(drawPair(pool, halloween, 99, { spectacle: "photo" }).spectacle?.key, "photo", "keep holds one side");
is(drawPair(pool.filter((i) => i.kind !== "SPECTACLE"), null, 3).spectacle, null, "no open spectacle, no spectacle drawn");

/* ── The brainstorm export ──────────────────────────────────────────────── */
const prompt = brainstormPrompt({
  termLabel: "2026-27",
  calendar: [{ slot: "Halloween Night", date: "2026-10-16", theme: "Halloween" }],
  figures: { basis: "4 clean events", revenue: "$2,600", conversion: "61%", approval: "78%" },
  ideas: pool,
  adopted: [],
  vision: "Sam wants Halloween Night bigger.",
  notes: [{ role: "Br. Risk", section: "Risk", text: "Br. Jordan Smith said Jordan will run the drills." }],
  event: null,
  names: ["Sam Sample", "Jordan Smith"],
});
is(/Sam|Jordan/.test(prompt.text), false, "no brother names reach the prompt");
is(prompt.text.includes("a brother wants Halloween Night bigger"), true, "names become roles, not blanks");
is(prompt.text.includes("Title | description | spectacle or system | area"), true, "it asks for the pasteable format");
const lopsided = brainstormPrompt({ ...{ termLabel: "x", calendar: [], figures: null, adopted: [], vision: "", notes: [], event: null, names: [] }, ideas: [
  pool[0], pool[1], ...Array.from({ length: 9 }, (_, i) => ({ ...pool[2], key: `s${i}` })),
] });
is(lopsided.lean, "spectacle", "a system-heavy board asks mostly for spectacle");
is(lopsided.text.includes("Propose mostly spectacle"), true, "and says so in the prompt");
is(brainstormPrompt({ termLabel: "x", calendar: [], figures: null, adopted: [], vision: "", notes: [], event: null, names: [], ideas: pool }).lean, null, "a balanced board asks for both");

const pasted = parsePastedIdeas(
  "Title | description | spectacle or system | area\n1. Fog tunnel | A fog walk at the door | spectacle | door\n- Coat QR | Scan coats | system | coat check\nsome chatter the assistant added\n\nBad | only three | parts",
);
is(pasted.drafts.map((d) => [d.title, d.kind, d.areas]), [["Fog tunnel", "SPECTACLE", ["door"]], ["Coat QR", "SYSTEM", ["coat check"]]], "well-formed lines become drafts");
is(pasted.unmatched, ["some chatter the assistant added", "Bad | only three | parts"], "every other line is kept for manual entry");

/* ── The Footprints handover draft ──────────────────────────────────────── */
const draft = footprintDraft(
  [
    { title: "Setup Photos Repository", description: "Folder of setups.", status: "DONE", doneTermId: "t1", plannedTermId: null },
    { title: "Dedicated photo spot", description: "A lit backdrop.", status: "PLANNED", doneTermId: null, plannedTermId: "t1" },
    { title: "Drills", description: null, status: "IN_PROGRESS", doneTermId: null, plannedTermId: "t1" },
    { title: "Someone else's", description: "x", status: "DONE", doneTermId: "t0", plannedTermId: null },
    { title: "Open idea", description: "y", status: "OPEN", doneTermId: null, plannedTermId: null },
  ],
  "t1",
);
is(draft.footprint, "- **Setup Photos Repository:** Folder of setups.", "done this term → Your Unique Footprint");
is(draft.unfinished, "- **Dedicated photo spot:** A lit backdrop.\n- **Drills:**", "planned or in progress → Unfinished Projects");
// The chain continues: what one chair leaves unfinished, the parser reads back next summer.
is(ideasInCell(draft.unfinished.replace(/\n/g, "<br>")).map((i) => i.title), ["Dedicated photo spot", "Drills"], "the draft parses back as ideas");

/* ── Restoring ideas over a rebuilt board ───────────────────────────────── */
const at = (day: number) => new Date(Date.UTC(2026, 8, day));
const kept = (key: string, patch: Partial<RestorableIdea> = {}): RestorableIdea => ({
  key, title: key, status: "OPEN", plannedTermId: null, doneTermId: null, note: null, kind: null, areas: [], ownerBrotherId: null, targetEventId: null, updatedByUserId: null, updatedAt: null, ...patch,
});
const decided = { status: "DONE", doneTermId: "t1", note: "shipped", updatedByUserId: "u1", updatedAt: at(10) } as const;
const restore = planIdeaRestore(
  [
    kept("reseeded", decided),
    kept("changed-since", decided),
    kept("older-here", decided),
    kept("never-touched"),
    kept("identical", decided),
    kept("gone"),
  ],
  [
    kept("reseeded", { title: "Reseeded (Manual text)", updatedAt: at(20) }), // a sync bumped it, no person did
    kept("changed-since", { status: "DROPPED", updatedByUserId: "u2", updatedAt: at(15) }),
    kept("older-here", { status: "PLANNED", plannedTermId: "t1", updatedByUserId: "u2", updatedAt: at(5) }),
    kept("never-touched", { status: "PLANNED" }),
    kept("identical", decided),
  ],
);
is(restore.map((r) => r.key), ["reseeded", "older-here"], "only a newer decision, or one over an untouched row, is restored");
is(restore[0].was, "OPEN", "the report shows the status being replaced");
is(restore[0].title, "Reseeded (Manual text)", "the Manual's title is kept, never the file's");
is(Object.keys(restore[0].set), ["status", "plannedTermId", "doneTermId", "note", "kind", "areas", "ownerBrotherId", "targetEventId", "updatedByUserId", "updatedAt"], "only app-owned fields are written, tags and assignments included");
{
  const tagged: Partial<RestorableIdea> = { ...decided, kind: "SYSTEM", areas: ["door"], ownerBrotherId: "b1", targetEventId: "e1" };
  const back = planIdeaRestore([kept("tagged", tagged)], [kept("tagged", { status: "DONE", doneTermId: "t1", note: "shipped" })]);
  is([back[0]?.set.kind, back[0]?.set.areas, back[0]?.set.ownerBrotherId, back[0]?.set.targetEventId], ["SYSTEM", ["door"], "b1", "e1"], "tags, owner and event come back after a reseed");
  is(planIdeaRestore([kept("same", tagged)], [kept("same", tagged)]), [], "an identical idea, arrays and all, is not listed");
  const old = { ...kept("old", decided) } as Partial<RestorableIdea>;
  delete old.kind; delete old.areas; delete old.ownerBrotherId; delete old.targetEventId;
  is(planIdeaRestore([old as RestorableIdea], [kept("old", { ...decided, kind: "SYSTEM", areas: ["door"] })]), [], "a backup from before tags were restorable lists nothing it would not change");
}
is(restore[1].set.doneTermId, "t1", "a DONE comes back credited to its term");

/* ── The board follows the Manual: every path, from one sync to the next ─── */
{
  const table = (unfinished: string, footprint = "") =>
    ["| Social Chair | Your Unique Footprint | Unfinished Projects | Words of Advice |", "| :-- | :-- | :-- | :-- |", `| *Br. Alex Example, 2027, 2024-2025, 2025-2026* | ${footprint} | ${unfinished} | Be bold. |`].join("\n");
  const read = (unfinished: string, footprint = "") => {
    const parsed = parseFootprints(table(unfinished, footprint));
    return parsed.ok ? parsed.chairs : [];
  };
  const before = read("**Ticket tiering:** Early bird.  **Decorations Tracker.** Keep track of decoration stock and simulate it with AI.");
  const onBoard = ideasFromChairs(before).map((idea) => board(idea.key));

  // Added: a new unfinished project arrives as a new idea.
  const added = planReconcile(ideasFromChairs(read("**Ticket tiering:** Early bird.  **Decorations Tracker.** Keep track.  **Poster Generator.** Posters in minutes.")), onBoard);
  is(added.insert.map((idea) => idea.key), ["poster-generator"], "added: a new entry joins the board");

  // Reworded: the same title, new words: the idea's text is refreshed, nothing else.
  const reworded = planReconcile(ideasFromChairs(read("**Ticket tiering:** Early bird, general and door.  **Decorations Tracker.** Keep track.")), onBoard);
  is([reworded.insert.length, reworded.refresh.find((idea) => idea.key === "ticket-tiering")?.description], [0, "Early bird, general and door."], "reworded: its text refreshed, no new idea");

  // Renamed: the Decorations Tracker becomes the Decorations Simulator.
  const renamedChairs = read("**Ticket tiering:** Early bird.  **Decorations Simulator.** Simulate how decorations would look, with AI.");
  const renamed = planReconcile(ideasFromChairs(renamedChairs), onBoard);
  is([renamed.insert.map((idea) => idea.key), renamed.leave], [["decorations-simulator"], ["decorations-tracker"]], "renamed: the new entry arrives as a new idea, and the old one leaves");
  const left = board("decorations-tracker", { inManual: false, status: "IN_PROGRESS" });
  is(needsMatch(left), true, "…and stays on the board, marked no longer in the Manual, until someone says what became of it");
  is(suggestSettlement("decorations-tracker", renamedChairs), null, "not in his Footprint cell: nothing pre-selected");
  is(needsMatch({ ...left, mergedIntoKey: "decorations-simulator", settledAs: "RENAMED" }), false, "renamed to the new entry: settled");
  is(needsMatch({ ...left, status: "DONE", settledAs: "DONE" }), false, "or done, credited: settled (the tracker, now that the app keeps equipment and photos)");

  // Moved to the Footprint: finished, and Done is pre-selected.
  const moved = read("**Ticket tiering:** Early bird.", "**Decorations Tracker.** Equipment and photos in the app.");
  is(planReconcile(ideasFromChairs(moved), onBoard).leave, ["decorations-tracker"], "moved to the Footprint: it leaves Unfinished");
  is(suggestSettlement("decorations-tracker", moved), "DONE", "…and Done is pre-selected, as with the Setup Photos Repository");
  is(creditedTermLabel("2024-2025, 2025-2026"), "2025-26", "credited to that chair's last term");
  is(creditedTermLabel(null), null, "no reign written: no term guessed");

  // Dropped: settled with a reason.
  is(needsMatch({ ...left, status: "DROPPED", settledAs: "DROPPED" }), false, "dropped: settled");

  // Unreadable: never skipped.
  is(unreadableInCell("A note with no title.  **Real idea:** It has one."), ["A note with no title."], "unreadable: text before any title is kept, and shown");
  is(unreadableInCell("Just a sentence, no bold at all."), ["Just a sentence, no bold at all."], "a cell with no title at all is kept whole");
  is(read("Loose words.  **Real idea:** Text.")[0]?.unreadable, ["Loose words."], "the reader carries it on the chair's row");
  is(unreadableInCell("**Ticket tiering:** Early bird."), [], "a readable cell leaves nothing over");

  // A sync skipped because the Manual had not changed, and at most one check every five minutes.
  const at = new Date("2026-09-28T09:00:00.000Z");
  is(driveChanged({ hasContent: true, driveModifiedAt: at }, new Date(at)), false, "Drive's modified time unchanged: no export, no reconcile");
  is(driveChanged({ hasContent: true, driveModifiedAt: at }, new Date(at.getTime() + 1000)), true, "moved: synced");
  is(driveChanged(null, at), true, "no copy yet: synced");
  is(shouldCheck(new Date(at.getTime() - 4 * 60_000), at), false, "checked four minutes ago: not asked again");
  is(shouldCheck(new Date(at.getTime() - 5 * 60_000), at), true, "five minutes: asked");
  is(shouldCheck(null, at), true, "never checked: asked");
}

/* ── Tags are the chair's: suggested until a person confirms them ───────── */
{
  const areas = [
    { name: "production", keywords: ["decoration", "decorations", "lighting", "stage", "simulator", "simulate"] },
    { name: "social media", keywords: ["instagram", "poster", "posters"] },
    { name: "door", keywords: ["door", "wristband", "bracelet"] },
  ];
  const now = new Date("2026-09-28T10:00:00.000Z");
  const simulator = { key: "decorations-simulator", title: "Decorations Simulator", description: "Simulate how decorations would look in the parties using AI.", chair: "Br. Alex Example", chairClass: "2027", reign: "2024-2025, 2025-2026" };

  // A new idea arrives with the rules' suggestion, marked suggested, and OPEN.
  const suggestion = suggestTags(simulator.title, simulator.description, areas);
  is(suggestion, { kind: "SPECTACLE", areas: ["production"] }, "the rules suggest: what guests see is a spectacle; decorations are production");
  const arriving = newIdeaValues(IDEA_SEED[simulator.key], suggestion);
  is(arriving, { status: "OPEN", kind: "SPECTACLE", areas: ["production"], tagsConfirmedAt: null }, "a new idea arrives OPEN, its tags marked suggested");
  is(
    newIdeaValues({ status: "IN_PROGRESS", kind: "SYSTEM", areas: ["door"] }, suggestion),
    { status: "IN_PROGRESS", kind: "SYSTEM", areas: ["door"], tagsConfirmedAt: null },
    "a seeded idea keeps its reviewed status, but its tags were only proposed: suggested",
  );

  // Confirm all: one chair's ideas whose tags wait, and nothing already confirmed or another chair's.
  const board = [
    { key: "a", chair: "Br. One", tagsConfirmedAt: null },
    { key: "b", chair: "Br. One", tagsConfirmedAt: now },
    { key: "c", chair: "Br. Two", tagsConfirmedAt: null },
    { key: "d", chair: "Br. One", tagsConfirmedAt: null },
  ];
  is(suggestedFrom(board, "Br. One").map((idea) => idea.key), ["a", "d"], "Confirm all takes one chair's suggested tags, never confirmed ones or another chair's");
  is(suggestedFrom(board, "Br. Three"), [], "a chair with nothing waiting: nothing to confirm");

  // A split idea does not inherit: the Simulator split from the Tracker, which was in progress.
  is(arriving.status, "OPEN", "split from an idea in progress, the new entry starts OPEN: status is never inherited from another entry");

  // Confirming sticks through a rewording sync: a sync writes only text.
  const written = refreshValues({ ...simulator, description: "Reworded: preview a theme's decorations with AI." }, now);
  is(Object.keys(written).filter((field) => ["status", "kind", "areas", "tagsConfirmedAt", "tagsConfirmedByUserId", "plannedTermId", "doneTermId"].includes(field)), [], "a reworded entry changes only its text: confirmed tags and status stay");
  is(written.description, "Reworded: preview a theme's decorations with AI.", "…and the text is the new one");

  // An edit is recorded, with who and when.
  is(confirmedBy("user-1", now), { tagsConfirmedAt: now, tagsConfirmedByUserId: "user-1" }, "a confirmation or edit is kept with who and when");

  // Restore brings confirmed tags back, like status.
  const saved = { key: "decorations-simulator", title: "Decorations Simulator", status: "OPEN" as const, plannedTermId: null, doneTermId: null, note: null, kind: "SPECTACLE" as const, areas: ["production", "social media"], ownerBrotherId: null, targetEventId: null, updatedByUserId: null, updatedAt: now, tagsConfirmedAt: now, tagsConfirmedByUserId: "user-1" };
  const rebuilt = { ...saved, kind: "SPECTACLE" as const, areas: ["production"], tagsConfirmedAt: null, tagsConfirmedByUserId: null, updatedAt: new Date("2026-09-29T09:00:00.000Z") };
  const back = planIdeaRestore([saved], [rebuilt]);
  is(back.map((idea) => [idea.set.areas, idea.set.tagsConfirmedAt, idea.set.tagsConfirmedByUserId]), [[["production", "social media"], now, "user-1"]], "restore puts back the tags a person confirmed over a board rebuilt with suggestions");
  is(planIdeaRestore([{ ...saved, tagsConfirmedAt: null, tagsConfirmedByUserId: null }], [rebuilt]), [], "suggested tags in the backup are nobody's decision: left to the board");
}

// A "|" in a chair's cell: escaped by Drive it is text; bare it breaks the row, and the whole table is refused rather than the chain ending there.
{
  const header = "| Name of Esteemed Social Chair, Class, & Reign | Your Unique Footprint on the chapter Under You as Social Chair | Unfinished Projects of Yours You Want to See Happen | Words of Advice & Reflection |";
  const sep = "| :---- | :---- | :---- | :---- |";
  const rowA = "| *Br. Alpha One, 2027, 2024-2025* | Did things. | **Idea A:** first. **Idea B.** second. | Advice. |";
  const rowBEscaped = "| *Br. Beta Two, 2029, 2026-2027* | Ran the Welcome Week \\| Western Night double. | **Idea C:** third. | Advice. |";
  const rowBBare = "| *Br. Beta Two, 2029, 2026-2027* | Ran the Welcome Week | Western Night double. | **Idea C:** third. | Advice. |";
  const rowC = "| *Br. Gamma Three, 2031, 2027-2028* | Later chair. | **Idea D:** fourth. | Advice. |";
  const doc = (rowB: string) => ["# The Manual", "", header, sep, rowA, rowB, rowC, "", "# Change Log", "", "| Date | Chair | What changed | Why | Code |", "| :-- | :-- | :-- | :-- | :-- |"].join("\n");
  const escaped = parseFootprints(doc(rowBEscaped));
  is(escaped.ok && escaped.chairs.map((c) => c.name), ["Br. Alpha One", "Br. Beta Two", "Br. Gamma Three"], "a pipe Drive escaped is text: every chair parses");
  is(escaped.ok && escaped.chairs[1].footprint, "Ran the Welcome Week | Western Night double.", "and the cell keeps its pipe");
  const bare = parseFootprints(doc(rowBBare));
  is(bare.ok, false, "a bare pipe splits the row: the table is refused, not read past it");
  is(!bare.ok && /Br\. Beta Two/.test(bare.reason) && /5 cells where the header has 4/.test(bare.reason), true, "the reason names the row and the cell count");
  is(!bare.ok && suspiciousEmpty([], [{ key: "idea-d", source: "MANUAL", inManual: true, status: "OPEN", mergedIntoKey: null }]), true, "…and a refused table leaves the board as it was (a sync that finds nothing is refused too)");
  // The chain the board's own rows remember, for a table that cannot be read.
  is(
    chairsFromIdeas([
      { chair: "Br. Alpha One", chairClass: "2027", reign: "2024-2025" },
      { chair: "Br. Alpha One", chairClass: "2027", reign: "2024-2025" },
      { chair: null, chairClass: null, reign: null },
      { chair: "Br. Gamma Three", chairClass: "2031", reign: "2027-2028" },
    ]),
    [{ name: "Br. Alpha One", chairClass: "2027", reign: "2024-2025" }, { name: "Br. Gamma Three", chairClass: "2031", reign: "2027-2028" }],
    "the chain from the board's rows: each chair once, in order, an idea with no chair skipped",
  );
  // A table further down the document is not a row of this one.
  const withTableBelow = parseFootprints([header, sep, rowA, "", "| When | Event |", "| :-- | :-- |", "| Sept | Western Night |"].join("\n"));
  is(withTableBelow.ok && withTableBelow.chairs.length, 1, "a blank line ends the table; the next table is not a broken row");
}

// A chair whose row left the Footprints table keeps his place and his ideas until his removal is recorded; a row that is back clears it.
{
  const alpha = { name: "Br. Alpha One", chairClass: "2027", reign: "2024-2025" };
  const beta = { name: "Br. Beta Two", chairClass: "2029", reign: "2026-2027" };
  const gamma = { name: "Br. Gamma Three", chairClass: "2031", reign: "2027-2028" };
  const kept = chainWithKnown([alpha, gamma], [alpha, beta, gamma], []);
  is(kept.chairs.map((c) => [c.name, c.missing]), [[alpha.name, false], [beta.name, true], [gamma.name, false]], "a missing chair keeps his place in the chain, after the chair before him");
  is(kept.missing.map((c) => c.name), [beta.name], "and is the one question Sync review asks");
  const removed = chainWithKnown([alpha, gamma], [alpha, beta, gamma], [beta.name]);
  is(removed.chairs.map((c) => c.name), [alpha.name, gamma.name], "removed on purpose, with a reason recorded: he leaves the chain");
  is(removed.missing, [], "and nothing is asked");
  const back = chainWithKnown([alpha, beta, gamma], [alpha, beta, gamma], [beta.name]);
  is([back.stale, back.chairs.length], [[beta.name], 3], "a row that is back clears the removal");
  is(chainWithKnown([gamma], [alpha, gamma], []).chairs.map((c) => c.name), [alpha.name, gamma.name], "a missing first chair goes first");
  is([...keysOfMissingChairs([{ key: "a1", chair: alpha.name }, { key: "b1", chair: beta.name }, { key: "x", chair: null }], kept.missing)], ["b1"], "his ideas are the ones left alone");
}

if (failed > 0) {
  console.error(`\n${failed} ideas check${failed === 1 ? "" : "s"} failed.`);
  process.exit(1);
}
console.log(`check:ideas: all passed (${found.length} ideas from ${chairs.length} chairs)`);
