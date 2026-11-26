/**
 * The sync engine: every row of the three-way table, a possible rename, a
 * justification open until its code reaches the Change Log.
 *
 *   npm run check:sync
 */
import assert from "node:assert/strict";

import { executable, named, planPosts, planTariff, type EventPost } from "../lib/apply-upcoming";
import { editableStandard } from "../lib/sync-coverage";
import { changeCode, changeLogLine, compare, duplicateItem, fieldSummary, fingerprint, groupByPaste, inBaseline, isLogged, sectionOutcome, sharedPasteNote, whyOpen, type Item } from "../lib/sync-engine";

let checks = 0;
const is = (actual: unknown, expected: unknown, what: string) => {
  checks++;
  assert.deepStrictEqual(actual, expected, what);
};
const item = (key: string, fields: Item["fields"]): Item => ({ key, fields });
const kinds = (base: Item[], doc: Item[], app: Item[]) => compare(base, doc, app).differences.map((d) => `${d.kind}:${d.key}`);

const dj = item("party:dj", { name: "DJ guard", brothers: 1 });
const dj2 = item("party:dj", { name: "DJ guard", brothers: 2 });
const dj3 = item("party:dj", { name: "DJ guard", brothers: 3 });

// ── The three-way table, row by row ──
is(kinds([dj], [dj], [dj]), [], "nothing changed: nothing to do");
is(kinds([dj], [dj2], [dj]), ["doc-changed:party:dj"], "only the document changed: apply to the app");
is(kinds([dj], [dj], [dj2]), ["app-changed:party:dj"], "only the app changed: paste into the document");
{
  const both = compare([dj], [dj2], [dj2]);
  is(both.differences, [], "both changed the same way: nothing to do");
  is(both.agreed, [dj2], "…and the agreed version moves to it");
}
is(kinds([dj], [dj2], [dj3]), ["conflict:party:dj"], "both changed differently: a conflict");
is(kinds([dj], [], [dj]), ["doc-removed:party:dj"], "removed in the document: remove in the app, with a justification");
is(kinds([dj], [dj], []), ["app-removed:party:dj"], "removed in the app: remove from the document");
is(kinds([dj], [], [dj2]), ["conflict:party:dj"], "removed on one side, changed on the other: a conflict");
is(kinds([], [dj], []), ["doc-changed:party:dj"], "new in the document: apply to the app");
is(kinds([], [], [dj]), ["app-changed:party:dj"], "new in the app: paste into the document");
is(kinds([], [dj], [dj]), [], "new on both sides, the same: agreed");
{
  const gone = compare([dj], [], []);
  is([gone.differences, gone.agreed], [[], []], "removed on both sides: agreed, and gone");
}
is(compare([dj], [dj], [dj]).agreed, [dj], "the agreed version is kept");

// ── A possible rename, not a delete plus an add ──
{
  const old = item("party:basement-dj-guard", { area: "Basement", name: "Basement DJ guard", brothers: 1, description: "Guards the booth." });
  const renamed = item("party:basement-dj-guard-security", { area: "Basement", name: "Basement DJ guard + security", brothers: 1, description: "Guards the booth." });
  const doc = compare([old], [renamed], [old]);
  is(doc.differences.map((d) => d.kind), ["doc-renamed"], "renamed in the document");
  is(doc.differences[0].kind === "doc-renamed" && doc.differences[0].to.key, "party:basement-dj-guard-security", "…to the new key");
  is(compare([old], [old], [renamed]).differences.map((d) => d.kind), ["app-renamed"], "renamed in the app");
  const unrelated = item("party:coat-check", { area: "Inside", name: "Coat check", brothers: 2, description: "Coats." });
  is(kinds([old], [unrelated], [old]).sort(), ["doc-changed:party:coat-check", "doc-removed:party:basement-dj-guard"], "an unlike pair stays a removal and an addition");
}

// ── Justifications stay open until their code is in the Change Log ──
{
  const code = changeCode(() => 0.5);
  is(/^CL-[A-Z2-9]{6}$/.test(code), true, "a short code");
  const line = changeLogLine({ date: "2031-10-01", chair: "Br. Chair", what: "Basement DJ guard: 2 brothers → 1", why: "One guard is enough | with the barrier", code });
  is(line, `| 2031-10-01 | Br. Chair | Basement DJ guard: 2 brothers → 1 | One guard is enough / with the barrier | ${code} |`, "the drafted line");
  const manual = "# Manual\n\n## Job Structure\n\nText.\n";
  is(isLogged(manual, code), false, "no Change Log yet: open");
  const withLog = `${manual}\n# ***Change Log*** {#change-log}\n\n| Date | Chair | What changed | Why | Code |\n| :-- | :-- | :-- | :-- | :-- |\n`;
  is(isLogged(withLog, code), false, "a Change Log without the code: still open");
  is(isLogged(`${withLog}${line.replace("-", "\\-")}\n`, code), true, "the code pasted, even escaped by the export: closed");
  is(isLogged(`${manual}\nSomewhere else: ${code}\n`, code), false, "the code outside the Change Log does not count");
}

// ── Which standards are editable: mirrored and app-owned; nothing else ──
is(editableStandard("job-posts").ok, true, "a mirrored standard is editable");
for (const owned of ["runway", "pre-doors", "risk-calls", "shifts", "summer-checklist", "handover"]) is(editableStandard(owned).ok, true, `app-owned ${owned} is editable`);
is(editableStandard("task-templates").ok, false, "a Manual section key is not a standard");
is(editableStandard("anything-else").ok, false, "an unknown standard: refused");

// ── The baseline: only what differed at the first comparison ──
{
  const item = (key: string, brothers: number): Item => ({ key, fields: { name: key, brothers } });
  const first = compare([item("a", 2), item("b", 1)], [item("a", 1), item("b", 1)], [item("a", 2), item("b", 1)]).differences;
  const baseline = Object.fromEntries(first.map((d) => [d.key, fingerprint(d)]));
  is(first.every((d) => inBaseline(baseline, d)), true, "a difference present at the first comparison is the baseline");
  const later = compare([item("a", 2), item("b", 1)], [item("a", 1), item("b", 3)], [item("a", 2), item("b", 1)]).differences;
  is(later.find((d) => d.key === "b") && inBaseline(baseline, later.find((d) => d.key === "b")!), false, "one that appears later owes a reason, with the first still unresolved");
  const moved = compare([item("a", 2)], [item("a", 4)], [item("a", 2)]).differences[0];
  is(inBaseline(baseline, moved), false, "a baseline difference that has since changed owes a reason");
  is(inBaseline(null, first[0]), false, "no baseline captured: nothing is exempt");
  const reordered = { ...first[0], base: first[0].kind === "doc-changed" ? { key: "a", fields: { brothers: 2, name: "a" } } : null } as typeof first[0];
  is(fingerprint(reordered) === fingerprint(first[0]), true, "a fingerprint ignores field order, as the database returns it");
}

// ── A key listed twice is caught, never collapsed ──
is(duplicateItem([{ key: "a", fields: {} }, { key: "b", fields: {} }]), null, "every key once: nothing to report");
is(duplicateItem([{ key: "a", fields: { n: 1 } }, { key: "a", fields: { n: 2 } }])?.fields.n, 2, "the second of two rows with one key is named");

// ── A changed Manual section the app owns ──
is(sectionOutcome({ changed: false, waiting: true, justLogged: true }), "none", "unchanged: nothing, whatever is pending");
is(sectionOutcome({ changed: true, waiting: true, justLogged: false }), "hold", "changed while an app change waits there: held, not flagged");
is(sectionOutcome({ changed: true, waiting: false, justLogged: true }), "absorb", "its Change Log code lands: the change is the recording, the new text the baseline");
is(sectionOutcome({ changed: true, waiting: true, justLogged: true }), "hold", "another change still waits there: still held");
is(sectionOutcome({ changed: true, waiting: false, justLogged: false }), "flag", "changed with nothing pending: a new difference");

// ── Change Log summaries: figures in full, prose as reworded ──
is(fieldSummary("Brothers", false, 2, 1), "Brothers 2 → 1", "a figure: before and after");
is(fieldSummary("Description", true, "Short.", "Shorter."), "Description reworded", "a prose field: reworded, however short");
is(fieldSummary("Name", false, "x".repeat(41), "y"), "Name reworded", "a long value: reworded, never quoted in full");
is(fieldSummary("Owner", false, null, "Social"), "Owner — → Social", "an empty side reads as a dash");

// ── Apply to upcoming events never touches an assigned post unannounced ──
{
  const std = [
    { name: "Coat check", area: "Inside", brothersRequired: 2, brothersMax: 2, brothersNote: "4 at close", description: "Coats." },
    { name: "Basement DJ guard + security", area: "Basement", brothersRequired: 1, brothersMax: 2, brothersNote: "", description: "Guards." },
    { name: "Water runner", area: "Inside", brothersRequired: 1, brothersMax: 1, brothersNote: "", description: "Water." },
  ];
  const current: EventPost[] = [
    { id: "p1", name: "Coat check", area: "Inside", brothersRequired: 2, brothersMax: 2, brothersNote: "4 at close", description: "Coats.", assigned: ["Sam"] },
    { id: "p2", name: "Basement DJ guard + security", area: "Basement", brothersRequired: 2, brothersMax: 2, brothersNote: "", description: "Guards.", assigned: ["Alex", "Jo"] },
    { id: "p3", name: "Old post", area: "Outside", brothersRequired: 1, brothersMax: 1, brothersNote: "", description: null, assigned: ["Lee"] },
    { id: "p4", name: "Empty post", area: "Outside", brothersRequired: 1, brothersMax: 1, brothersNote: "", description: null, assigned: [] },
  ];
  const ops = planPosts(std, current);
  is(ops.map((op) => `${op.op}:${op.op === "add" ? op.post.name : op.name}`).sort(), ["add:Water runner", "remove:Empty post", "remove:Old post", "update:Basement DJ guard + security"].sort(), "exactly what would change; the unchanged post is untouched");
  is(named(ops).map((n) => [n.name, n.assigned]), [["Basement DJ guard + security", ["Alex", "Jo"]], ["Old post", ["Lee"]]], "posts with brothers on them are named, with the brothers");
  const blind = executable(ops, new Set());
  is(blind.some((op) => op.op !== "add" && op.assigned.length > 0), false, "nothing acknowledged: no assigned post is touched");
  is(blind.map((op) => op.op).sort(), ["add", "remove"], "…while the rest goes ahead");
  is(executable(ops, new Set(["p2"])).some((op) => op.op === "update"), true, "acknowledged by id: that post, and only it");
  is(executable(ops, new Set(["p2"])).some((op) => op.op === "remove" && op.id === "p3"), false, "…the unacknowledged one still untouched");
  is(planTariff([{ field: "girls", label: "Girls", unitPrice: 5 }, { field: "guys", label: "Guys", unitPrice: 20 }], [{ field: "girls", label: "Girls", unitPrice: 5 }, { field: "guys", label: "Guys", unitPrice: 15 }]), [{ field: "guys", label: "Guys", from: 15, to: 20 }], "the tariff: only the changed tier");
}

// ── Why a change is still open, before anyone marks it resolved ──
{
  const party = "| 2026-09-28 | Br. H | Update equipment in the app: anything broken, lost, or used up (T+1): Task reworded; Detail reworded | The docs are retired. | CL-EEFK6P |";
  const darty = "| 2026-09-28 | Br. H | Update equipment in the app: anything broken, lost, or used up (T+1 (darty)): Task reworded; Detail reworded | The docs are retired. | CL-YY7H85 |";
  const manual = (rows: string[]) => ["# The Manual", "", "# Change Log", "", "| Date | Chair | What changed | Why | Code |", "| :-- | :-- | :-- | :-- | :-- |", ...rows].join("\n");
  // The darty row left out: its paste text matched the party one, so it read as a duplicate.
  const missing = whyOpen(manual([party]), { code: "CL-YY7H85", line: darty }, ["CL-EEFK6P"]);
  is(missing.kind === "missing" && missing.typo, null, "the darty row missing: no code there is a near-miss of it");
  is(missing.kind === "missing" && missing.nearest, { code: "CL-EEFK6P", other: true, text: "Update equipment in the app: anything broken, lost, or used up (T+1): Task reworded; Detail reworded", sameWords: false }, "the nearest row is the party change's own: named, and not taken for this one");
  const typo = whyOpen(manual([party, darty.replace("CL-YY7H85", "CL-YY7H8S")]), { code: "CL-YY7H85", line: darty }, ["CL-EEFK6P"]);
  is(typo.kind === "missing" && typo.typo, { code: "CL-YY7H8S", distance: 1 }, "a code one character off: a typo to correct");
  const wrongCode = whyOpen(manual([darty.replace("CL-YY7H85", "CL-ZZZZZZ")]), { code: "CL-YY7H85", line: darty }, []);
  is(wrongCode.kind === "missing" && wrongCode.nearest?.sameWords, true, "this change's words under a code no change has: its code should be this one");
  is(whyOpen("# The Manual\n\nNo log yet.", { code: "CL-YY7H85", line: darty }).kind, "no-log", "no Change Log at all: said so");
  is(isLogged(manual([party, darty]), "CL-YY7H85"), true, "with its own row added, it is logged and closes");
}

{
  // Two changes asking for the same paste text in the same place: one text, both rows.
  const change = (id: string, where: string | null, paste: string | null) => ({ id, where, paste });
  const groups = groupByPaste([
    change("party", "Teardown", "Update the equipment in the app."),
    change("runway", "Runway", "Under T−1, add a bullet."),
    change("darty", "Teardown", "Update the equipment in the app."),
    change("no-text-1", null, null),
    change("no-text-2", null, null),
    change("same-text-elsewhere", "Setup", "Update the equipment in the app."),
  ]);
  is(groups.map((group) => group.map((c) => c.id)), [["party", "darty"], ["runway"], ["no-text-1"], ["no-text-2"], ["same-text-elsewhere"]], "the same text in the same place is shown once; nothing without a text, or elsewhere, is grouped");
  is(sharedPasteNote(2), "These two changes share one text. Paste it once, and add both Change Log rows: each change closes only when its own code is in the Log.", "two changes: both rows are needed, said so");
  is(sharedPasteNote(3).includes("add all 3 Change Log rows"), true, "three: all three rows");
}

console.log(`sync: all checks passed (${checks} assertions)`);
