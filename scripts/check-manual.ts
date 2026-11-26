/**
 * What the app reads from the Manual, against the mirror and the ways a Manual
 * edit can break it: the annual calendar, the job posts, and the sections the
 * app still seeds from code, whose changes it detects.
 *
 *   npm run check:manual
 */
import { readFileSync } from "node:fs";

import { parseAnnualCalendar, repeatables, slotsForDate } from "../lib/annual-calendar";
import { parseJobPosts, validateJobPostSync } from "../lib/job-posts-parse";
import { normaliseGreen, parseGreens, validateGreensSync } from "../lib/greens-parse";
import { parseTariff } from "../lib/tariff";
import { parseBeverageDoc } from "../lib/beverage-doc";
import { splitRunbook } from "../lib/runbook";
import { MANUAL_EDITS, MODEL_SENTENCES, OWNED_NOTES, SYNC_NOTES } from "../lib/sync-notes";
import { lineInManual, owedEdits, SEEDED_SECTIONS, sectionHash, sectionOf } from "../lib/manual-sections";
import { handoverSentence, preDoorsSentence, richPaste, riskSentence, runwaySentence, splitPaste, summerSentence, TASK_FORMAT } from "../lib/owned-sentences";
import { HANDOVER_ITEMS } from "../lib/seed-data/handover-items";
import { PRE_DOORS_ITEMS } from "../lib/seed-data/pre-doors-items";
import { RISK_CALLS } from "../lib/seed-data/risk-calls";
import { SUMMER_ITEMS } from "../lib/seed-data/summer-items";
import { DARTY_TASKS, PARTY_TASKS } from "../lib/seed-data/task-templates";
import { DARTY_JOB_POSTS, PARTY_JOB_POSTS } from "../lib/seed-data/job-posts";

let failed = 0;
let checks = 0;
function is(actual: unknown, expected: unknown, what: string) {
  checks++;
  if (JSON.stringify(actual) === JSON.stringify(expected)) return;
  failed++;
  console.error(`FAIL ${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

// A Windows checkout may write CRLF; the checks below expect the committed LF.
const MANUAL = readFileSync("context/the-manual.md", "utf8").replace(/\r\n/g, "\n");

// ── The annual calendar ──
{
  const parsed = parseAnnualCalendar(MANUAL);
  is(parsed.ok, true, "the Annual Party Calendar parses");
  const slots = parsed.ok ? parsed.slots : [];
  is(slots.length >= 8, true, "every slot of the table is read");
  is(slots.filter((slot) => slot.recurring).length, 1, "one standing night, from its When column");
  const darties = slots.filter((slot) => slot.type === "DARTY");
  is(darties.length, 2, "two darty slots, from their own names");
  is(repeatables(slots).map((kind) => [kind.max]), [[3]], "one slot comes as a range, up to three");
  is(slotsForDate(slots, "2027-10-15").some((slot) => slot.recurring), false, "a date never matches the standing night");
  // Columns by header: reorder them and nothing changes.
  const table = MANUAL.split(/\r?\n/);
  const at = table.findIndex((line) => /^\|\s*\**when/i.test(line));
  const swap = (line: string) => {
    const cells = line.trim().replace(/^\||\|$/g, "").split("|");
    return `|${[cells[1], cells[0], ...cells.slice(2)].join("|")}|`;
  };
  const reordered = table.map((line, index) => (index >= at && line.trim().startsWith("|") && index < at + 14 ? swap(line) : line)).join("\n");
  const again = parseAnnualCalendar(reordered);
  is(again.ok && again.slots.map((slot) => slot.name), slots.map((slot) => slot.name), "columns are matched by header, not position");
  is(parseAnnualCalendar(MANUAL.replace(/annual party calendar/gi, "Year at a glance")).ok, false, "a renamed heading fails loudly");
}

// ── Job posts ──
{
  const parsed = parseJobPosts(MANUAL);
  is(parsed.ok, true, "the job tables parse");
  const posts = parsed.ok ? parsed.posts : [];
  const seed = [...PARTY_JOB_POSTS, ...DARTY_JOB_POSTS];
  is(posts.length, seed.length, "as many posts as the seed");
  is(
    posts.map((post) => `${post.appliesTo}:${post.name}`),
    seed.map((post) => `${post.appliesTo}:${post.name}`),
    "the same posts, in the Manual's order",
  );
  is(posts.every((post) => post.area && post.brothersMax > 0 && post.brothersMax >= post.brothersRequired && post.description), true, "every post has an area, a headcount range and its rules");
  is(validateJobPostSync(MANUAL, MANUAL).ok, true, "an unchanged Manual passes the shrink guard");
  // A table that loses rows while the Manual does not shrink is refused.
  const lines = MANUAL.split(/\r?\n/);
  const firstRow = lines.findIndex((line) => /^\|\s*\**(outside|inside)/i.test(line));
  const dropped = firstRow > 0 ? [...lines.slice(0, firstRow), ...lines.slice(firstRow + 1), "x".repeat(2000)].join("\n") : MANUAL;
  is(firstRow > 0 && !validateJobPostSync(dropped, MANUAL).ok, true, "a lost post with no shorter Manual is refused");
  is(parseJobPosts(MANUAL.replace(/for parties/gi, "Party roles")).ok, false, "a renamed table heading fails loudly");
}

// ── Detected sections ──
for (const section of SEEDED_SECTIONS) {
  const text = sectionOf(MANUAL, section);
  is(text !== null && text.length > 100, true, `the ${section.label} section is found`);
}
{
  const [first] = SEEDED_SECTIONS;
  const hash = sectionHash(MANUAL, first);
  // Drive varies its escaping from one export to the next; that is not an edit.
  is(sectionHash(MANUAL.replace(/\$/g, "\\$").replace(/\*\*/g, ""), first), hash, "escapes and emphasis are not a change");
  const body = sectionOf(MANUAL, first)!;
  const edited = MANUAL.replace(body, body.replace(/\b(\w{5,})\b/, "$1 changed"));
  is(sectionHash(edited, first) === hash, false, "a changed word is a change");
  // Formatting only: never a change, so it never raises an item.
  const same = (what: string, doc: string) => is(sectionHash(doc, first), hash, what);
  same("extra blank lines and spaces are not a change", MANUAL.replace(body, body.replace(/\n/g, "\n\n").replace(/ /g, "  ")));
  same("a bullet's marker is not a change", MANUAL.replace(body, body.replace(/^(\s*)- /gm, "$1* ")));
  same("a table's separator width is not a change", MANUAL.replace(body, body.replace(/:--/g, ":------")));
  same("italic, bold or underscore emphasis is not a change", MANUAL.replace(body, body.replace(/\b(\w{6,})\b/, "_$1_")));
  const heading = MANUAL.split("\n").find((line) => /^#{1,6}\s/.test(line) && /planned event timeline/i.test(line))!;
  same("a heading anchor is not a change", MANUAL.replace(heading, `${heading} {#h.x1y2z3}`));
  same("the section note is not a change", MANUAL.replace(heading, `${heading}\n\n*The app holds the working version of this timeline (Settings → Standards → Runway). Changes are recorded here and in the Change Log.*`));
}

// Job Structure & Roster carries two notes: the shift times' and the job tables'. Neither is a change.
{
  // As Sync review gives it for the job tables (lib/sync-datasets.ts).
  const JOB_NOTE = "Kept in sync with the app. Keep these column headers — Area, Post, # of Brothers on Job, Description (no Area for darties) — and one row per post.";
  const shifts = SEEDED_SECTIONS.find((section) => section.key === "shifts")!;
  const hash = sectionHash(MANUAL, shifts);
  const heading = MANUAL.split("\n").find((line) => /^#{1,6}\s/.test(line) && /job structure & roster/i.test(line))!;
  const noted = MANUAL.replace(
    heading,
    `${heading}\n\n*The app holds the working version of the shift times (Settings → Standards → Shift times). Changes are recorded here and in the Change Log.*\n\n*${JOB_NOTE}*`,
  );
  is(sectionHash(noted, shifts), hash, "both notes under Job Structure & Roster: no shift-times change");
  is(parseJobPosts(noted).ok, true, "…and the job tables still parse");
}

// ── Sync review's notes: pasted right beside the values they describe, never read as data ──
{
  const read = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  /** The document with the note on its own line, in italics, right after the first line starting with `line`. */
  const beside = (doc: string, line: string, note: string) => {
    const lines = doc.split("\n");
    const at = lines.findIndex((candidate) => candidate.trimStart().startsWith(line));
    if (at < 0) throw new Error(`no line starting ${line}`);
    lines.splice(at + 1, 0, "", `*${note}*`, "");
    return lines.join("\n");
  };
  const same = (what: string, parse: (doc: string) => unknown, doc: string, noted: string) =>
    is(JSON.stringify(parse(noted)), JSON.stringify(parse(doc)), what);
  const manual = read("context/the-manual.md");
  const beverage = read("context/beverage-management.md");

  for (const at of ["### **For Parties:**", "### **For Darties:**", "## **Job Structure & Roster**"]) {
    same(`the job-post note under ${at} is not a post`, parseJobPosts, manual, beside(manual, at, SYNC_NOTES["job-posts"]));
  }
  same("the calendar note under its heading is not a slot", parseAnnualCalendar, manual, beside(manual, "## **Annual Party Calendar**", SYNC_NOTES.calendar));
  for (const at of ["**Party Info**", "**🎟️ TICKETS & ACCESS", "* **Girls:**", "* **Guys:**"]) {
    same(`the tariff note beside ${at} is not a tier`, parseTariff, manual, beside(manual, at, SYNC_NOTES.tariff));
  }
  for (const at of ["## 3", "### City Liquor", "### Spirits Direct", "- Shipping protection:", "**How the total is built.**"]) {
    same(`the beverage note beside ${at} is not a price`, parseBeverageDoc, beverage, beside(beverage, at, SYNC_NOTES.beverage));
  }
}

// ── The Vercel runbook splits into the parts the handover shows, each naming who does it ──
{
  const { intro, sections } = splitRunbook(readFileSync("docs/vercel-handover.md", "utf8"));
  const parts = sections.filter((section) => section.part);
  is(parts.map((part) => `${part.part}:${part.who}`), ["A:outgoing", "B:incoming", "C:both", "D:incoming"], "Parts A to D, in order, each with who does it");
  is(parts.every((part) => part.task.length > 0 && part.markdown.length > 200), true, "every part has its task and its steps");
  is(sections.some((section) => section.anchor === "the-technical-steward"), true, "the steward section the steward step links to");
  is(sections.filter((section) => section.anchor.startsWith("if-")).length, 2, "the two what-ifs the Vercel step shows after Part C");
  is(intro.includes("same day"), true, "the introduction says Parts B and C are done the same day");
}

// ── The notes the app holds sections with, and the sync model's sentences ──
{
  const headingOf = (text: string) => MANUAL.split("\n").find((line) => /^#{1,6}\s/.test(line) && line.replace(/[*_\\]/g, "").includes(text.replace(/[*_\\]/g, "")));
  let noted = MANUAL;
  for (const owned of OWNED_NOTES) {
    const heading = headingOf(owned.heading);
    is(Boolean(heading), true, `the Manual has the heading ${owned.heading}`);
    if (heading) noted = noted.replace(heading, `${heading}\n\n*${owned.note}*`);
  }
  for (const section of SEEDED_SECTIONS) is(sectionHash(noted, section), sectionHash(MANUAL, section), `every owned note pasted again: no change to the ${section.label}`);
  // A sentence the app changed is carried once its edit is pasted; until then Sync review owes it.
  const owed = owedEdits(MANUAL);
  for (const sentence of MODEL_SENTENCES) {
    is(MANUAL.includes(sentence.text) || owed.some((edit) => edit.text === sentence.text), true, `the Manual carries, or is owed: ${sentence.text.slice(0, 40)}…`);
  }
}

// ── Equipment left the documents: the Manual's edits, owed until pasted ──
{
  const owed = owedEdits(MANUAL);
  is(owed.map((edit) => edit.key), ["equipment-in-the-app-model", "equipment-in-the-app-setup", "equipment-in-the-app-teardown"], "the mirror still has the old wording: every edit is owed");
  // Pasted as Sync review says: the model paragraph replaced, the equipment bullets, tables and line replaced, Teardown's old line deleted.
  const lines = MANUAL.split("\n");
  const model = lines.findIndex((line) => line.includes("The Manual, the Beverage doc and the equipment docs are written here in Drive."));
  const from = lines.findIndex((line) => line.startsWith("* **List of Out-of-House Equipment"));
  const to = lines.findIndex((line) => line.includes("The app reads both equipment docs"));
  is(model >= 0 && from > model && to > from, true, "the passages the edits replace are where Sync review says");
  const pasted = [...lines.slice(0, model), owed[0].text!, ...lines.slice(model + 1, from), owed[1].text!, ...lines.slice(to + 1)]
    .filter((line) => !line.includes("Update the equipment docs for anything broken, lost or used up."))
    .join("\n");
  is(owedEdits(pasted), [], "once pasted, nothing is owed");
  // As production's Manual has it: the folder name made a link by Drive, the bold spans drawn differently, a list marker.
  const asDriveHasIt = pasted
    .replace("**Equipment & Stock Reports**", "**[Equipment & Stock Reports](https://drive.google.com/open?id=folder)**")
    .replace("(**Equipment** or **Stock** → **Export report**)", "(**Equipment** or **Stock → Export report**)")
    .replace("**The offline copy:**", "* **The offline copy:**");
  is(asDriveHasIt === pasted, false, "the Drive-formatted copy differs in its characters");
  is(owedEdits(asDriveHasIt), [], "a link, bold drawn differently and a list marker are no difference: nothing is asked for again");
  // A word changed: only that word is owed.
  const oneWord = pasted.replace("the newest report there is the list", "the latest report there is the list");
  is(
    owedEdits(oneWord).map((edit) => ({ key: edit.key, differs: edit.differs })),
    [{ key: "equipment-in-the-app-setup", differs: [{ line: owed[1].text!.split("\n")[1], changes: [{ after: "ever down, the", manual: "latest", expected: "newest" }] }] }],
    "one word different: that word, where it is, not the whole text",
  );
  // A line never pasted: nothing close, so it is owed whole.
  const noOffline = pasted.split("\n").filter((line) => !line.includes("The offline copy")).join("\n");
  is(owedEdits(noOffline)[0]?.differs, [{ line: owed[1].text!.split("\n")[1], changes: null }], "a line with nothing close: owed whole");
  // The old wording still there: the whole text, as before.
  is(owed.every((edit) => edit.differs === null), true, "while the old wording is there, the whole text is owed");
  is(pasted.split("\n").filter((line) => line.includes("equipment docs")), [], "no mention of the equipment docs is left");
  for (const edit of MANUAL_EDITS) is(edit.text !== null && TASK_FORMAT.test(edit.text), false, `the ${edit.key} paste has no list marker or checkbox`);
  for (const section of SEEDED_SECTIONS) is(sectionHash(pasted, section), sectionHash(MANUAL, section), `pasting them is no change to the ${section.label}`);
  is(JSON.stringify(parseJobPosts(pasted)), JSON.stringify(parseJobPosts(MANUAL)), "the job posts read the same");
  is(JSON.stringify(parseAnnualCalendar(pasted)), JSON.stringify(parseAnnualCalendar(MANUAL)), "the calendar reads the same");
  is(JSON.stringify(parseTariff(pasted)), JSON.stringify(parseTariff(MANUAL)), "the tariff reads the same");
  is(MODEL_SENTENCES.every((sentence) => pasted.includes(sentence.text)), true, "the model sentence it carries is the one Sync review restores");
}

// ── The coding-assistant guide keeps its first message, and AGENTS.md its rules ──
{
  const { sections } = splitRunbook(readFileSync("docs/ai-assistants.md", "utf8"));
  const first = sections.find((section) => section.anchor === "the-first-message");
  const prompt = first?.markdown.match(/```\n?([\s\S]*?)\n?```/)?.[1] ?? "";
  is(prompt.includes("AGENTS.md") && prompt.includes("wait for my yes"), true, "the guide's first message names AGENTS.md and waits for a yes");
  const agents = readFileSync("AGENTS.md", "utf8");
  is(["Single chapter", "Brothers never sign in", "One to three operator", "Never hard-delete"].every((rule) => agents.includes(rule)), true, "AGENTS.md carries the four hard rules");
  is(readFileSync("CLAUDE.md", "utf8").trimStart().startsWith("@AGENTS.md"), true, "CLAUDE.md imports AGENTS.md rather than copying it");
}

// ── The Greens ──
{
  const mirror = readFileSync("context/the-greens.md", "utf8");
  const bullets = mirror.split("\n").filter((line) => line.trim().startsWith("- ")).length;
  is(parseGreens(mirror).length, bullets, "every mirror name is read, and none of its prose");
  // The live export is bare lines under a title and a sentence.
  const live = ["The Greens", "", "The AP password pool, used and recycled one per event.", "", "Night Owl", "Golden Hour", "night  owl", "\\*Paper Moon\\*"].join("\n");
  is(parseGreens(live, "The Greens"), ["Night Owl", "Golden Hour", "Paper Moon"], "bare lines are names; the document's title, a sentence and a repeat are not");
  is(parseGreens("**The Greens**\n\nNight Owl\nGolden Hour").includes("The Greens"), false, "a wholly bold title line is skipped");
  is(normaliseGreen("  Night   OWL "), "night owl", "names match however they are spaced or cased");
  is(validateGreensSync(["a", "b"], 0).ok, false, "a near-empty export is refused");
  is(validateGreensSync(Array.from({ length: 30 }, (_, i) => `n${i}`), 79).ok, false, "a list cut by more than half is refused");
  is(validateGreensSync(Array.from({ length: 70 }, (_, i) => `n${i}`), 79).ok, true, "a trimmed list is accepted");
}

// ── The ticket tariff ──
{
  const parsed = parseTariff(MANUAL);
  is(parsed.ok && parsed.tiers, [{ field: "girls", label: "Girls", unitPrice: 5 }, { field: "guys", label: "Guys", unitPrice: 15 }], "Party Info: girls $5, guys $15");
  is(parseTariff(MANUAL.replace("Guys:", "Gents:")).ok, false, "a renamed tier fails loudly");
  is(parseTariff("# Manual\n\nNo party info here.").ok, false, "no Party Info: could not be read");
}

// ── The text a chair pastes for an app-owned change: only a line the Manual has is changed, and in its style ──
{
  const inManual = (section: string, title: string) => lineInManual(MANUAL, section, title);
  // The app's own titles for these steps were never the Manual's wording: an addition, not a change.
  const summerOld = { title: "Update both equipment docs in Drive", detail: "What is in the house.", for: "ALL" };
  const summerNew = { ...summerOld, title: "Update the equipment in the app" };
  is(inManual("summer-checklist", summerOld.title), false, "the Manual's Phase 0 has no line “Update both equipment docs in Drive”");
  is(summerSentence(summerOld, summerNew, inManual("summer-checklist", summerOld.title)).startsWith("Under Phase 0, add as a bullet:"), true, "so its change is an addition");
  const handoverOld = { group: "Incoming chair", title: "Populate both equipment docs in Drive", why: "Walk the storage locations." };
  is(inManual("handover", handoverOld.title), false, "Handing Over has no line “Populate both equipment docs in Drive”");
  is(handoverSentence(handoverOld, { ...handoverOld, title: "Record the house's equipment in the app" }, false).startsWith("Under Handing Over the Role, add as a paragraph:"), true, "so its change is an addition");
  // A line the Manual has is replaced, named by its title.
  const decorations = { appliesTo: "PARTY", dayOffset: -14, timeOfDay: null, title: "Order decorations", detail: "Check the decoration stock first.", defaultOwnerRole: "SC", isHardDeadline: false, isPost: false };
  is(inManual("task-templates", decorations.title), true, "the Manual's T−14 has “Order decorations”");
  const t14 = runwaySentence(decorations, { ...decorations, detail: "Check the decoration stock in the app's Equipment page first." }, true);
  is(t14, "Under T−14, replace the line on “Order decorations” with:\nOrder decorations. Check the decoration stock in the app's Equipment page first.", "so its change replaces that line, in the Manual's words");
  is(splitPaste(t14), { instruction: "Under T−14, replace the line on “Order decorations” with:", paste: "Order decorations. Check the decoration stock in the app's Equipment page first." }, "and only the line is copied, not the instruction");
  is(runwaySentence({ ...decorations, dayOffset: 1, title: "Update the equipment doc: anything broken, lost, or used up" }, { ...decorations, dayOffset: 1, title: "Update equipment in the app" }, inManual("teardown", "Update the equipment doc: anything broken, lost, or used up")).startsWith("Under Teardown, add as a bullet:"), true, "a T+1 line the Manual's Teardown never had is added there");
  is(summerSentence({ title: "Gone", detail: "", for: "ALL" }, null, false), "Under Phase 0: nothing to remove, the Manual has no line on “Gone”.", "removing a line the Manual never had asks for nothing");
  // Never the app's task format: no checkbox, no owner in brackets, no list marker. Every seeded standard, added and replaced.
  const pastes = [
    ...[...PARTY_TASKS, ...DARTY_TASKS].flatMap((task) => {
      const f = { appliesTo: "PARTY", dayOffset: task.dayOffset, timeOfDay: task.timeOfDay ?? null, title: task.title, detail: task.detail ?? "", defaultOwnerRole: task.defaultOwnerRole ?? "", isHardDeadline: Boolean(task.isHardDeadline), isPost: Boolean(task.isPost) };
      return [runwaySentence(null, f, false), runwaySentence(f, f, true)];
    }),
    ...PRE_DOORS_ITEMS.map((item) => preDoorsSentence(null, { title: item.title, detail: item.detail, time: item.time ?? "", owner: item.owner ?? "" }, false)),
    ...RISK_CALLS.map((call) => riskSentence(null, { call: call.call, meaning: call.meaning, action: call.action }, false)),
    ...SUMMER_ITEMS.map((item) => summerSentence(null, { title: item.title, detail: item.detail ?? "", for: item.for }, false)),
    ...HANDOVER_ITEMS.map((item) => handoverSentence(null, { group: item.group, title: item.title, why: item.why }, false)),
  ];
  is(pastes.filter((text) => TASK_FORMAT.test(splitPaste(text).paste ?? "")), [], "no paste carries a checkbox, an owner in brackets, or a list marker");
  is(TASK_FORMAT.test("- [ ] Order decorations (SC)"), true, "the old task format is what that test catches");
  is(richPaste("**In the app:** Upload it."), { plain: "In the app: Upload it.", html: "<p><b>In the app:</b> Upload it.</p>" }, "bold is copied as bold, and as plain words where rich text is refused");
}

if (failed > 0) {
  console.error(`\nmanual: ${failed} of ${checks} checks failed`);
  process.exit(1);
}
console.log(`manual: all checks passed (${checks} assertions against the mirror)`);
