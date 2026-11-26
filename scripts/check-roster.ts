/**
 * The brothers a post takes, as the Manual writes it: every form it uses,
 * read back from the app's own wording the same, the warning at both edges of
 * a range, and when a roster counts as filled.
 *
 *   npm run check:roster
 */
import { readFileSync } from "node:fs";

import { countChange, formatHeadcount, headcountStatus, manualHeadcount, parseHeadcount, rosterFill } from "../lib/headcount";
import { parseJobPosts } from "../lib/job-posts-parse";

let checks = 0;
let failures = 0;
function is(actual: unknown, expected: unknown, what: string) {
  checks++;
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures++;
    console.log(`FAIL ${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

// ── Every form the Manual uses ──
const forms: [string, { min: number; max: number; note: string }][] = [
  ["1", { min: 1, max: 1, note: "" }],
  ["3", { min: 3, max: 3, note: "" }],
  ["1-2", { min: 1, max: 2, note: "" }],
  ["1-3", { min: 1, max: 3, note: "" }],
  ["2 (4 at close)", { min: 2, max: 2, note: "4 at close" }],
  ["1, if needed", { min: 0, max: 1, note: "if needed" }],
  ["1-2, can be incorporated into the relief runner if there are not enough brothers.", { min: 0, max: 2, note: "can be incorporated into the relief runner if there are not enough brothers" }],
];
for (const [text, expected] of forms) {
  is(parseHeadcount(text), expected, `"${text}" is read as ${expected.min} to ${expected.max}${expected.note ? `, "${expected.note}"` : ""}`);
  // Written back in the Manual's words, it reads the same: a sync never sees a change that is not there.
  is(parseHeadcount(manualHeadcount(expected)), expected, `"${text}" written back reads the same`);
}
// Drive's export escapes and dashes vary; none of that is a different count.
is(parseHeadcount("1\\-2"), { min: 1, max: 2, note: "" }, "an escaped hyphen is still a range");
is(parseHeadcount("1–2"), { min: 1, max: 2, note: "" }, "an en dash is still a range");
is(parseHeadcount("**2** (4 at close)"), { min: 2, max: 2, note: "4 at close" }, "bold is not part of the count");
is(parseHeadcount("As needed"), null, "a cell with no number is not read as a count");
is(manualHeadcount({ min: 0, max: 1, note: "if needed" }), "1, if needed", "an optional post keeps the Manual's own 1");
is(manualHeadcount({ min: 2, max: 2, note: "4 at close" }), "2 (4 at close)", "a note that does not make a post optional goes in brackets");

// ── As the app shows it ──
is(formatHeadcount({ min: 1, max: 2, note: "" }), "1–2", "a range");
is(formatHeadcount({ min: 2, max: 2, note: "4 at close" }), "2 · 4 at close", "a number and its condition");
is(formatHeadcount({ min: 0, max: 1, note: "if needed" }), "0–1 · if needed", "an optional post shows 0 as its floor");

// ── The Manual's tables, read as confirmed ──
{
  const parsed = parseJobPosts(readFileSync("context/the-manual.md", "utf8"));
  is(parsed.ok, true, "the job tables parse");
  const read = parsed.ok ? Object.fromEntries(parsed.posts.map((post) => [`${post.appliesTo}:${post.name}`, [post.brothersRequired, post.brothersMax, post.brothersNote]])) : {};
  const confirmed: Record<string, [number, number, string]> = {
    "PARTY:Front door": [1, 1, ""],
    "PARTY:Ticket check": [2, 2, ""],
    "PARTY:Line control": [1, 1, ""],
    "PARTY:Coat check": [2, 2, "4 at close"],
    "PARTY:Hallway guard": [1, 1, ""],
    "PARTY:Main bar": [2, 2, ""],
    "PARTY:Basement bar": [2, 2, ""],
    "PARTY:Floor security": [2, 2, ""],
    "PARTY:DJ guard": [1, 2, ""],
    "PARTY:Back door": [0, 1, "if needed"],
    "PARTY:Washroom line": [1, 1, ""],
    "PARTY:Relief runner": [1, 2, ""],
    "PARTY:Photographer": [1, 1, ""],
    "PARTY:Punch maker": [0, 1, "can be incorporated into the relief runner if there are not enough brothers"],
    "DARTY:DJ guard": [2, 2, ""],
    "DARTY:Bar": [2, 2, ""],
    "DARTY:Hallway guard": [1, 1, ""],
  };
  for (const [post, expected] of Object.entries(confirmed)) is(read[post], expected, `${post} reads as confirmed`);
  is(Object.keys(read).length, Object.keys(confirmed).length, "no post beyond the confirmed ones");
}

// ── The warning, at both edges of a range ──
const range = { min: 1, max: 2 };
is(headcountStatus(0, range), "under", "one below the minimum: warned");
is(headcountStatus(1, range), "within", "at the minimum: fine");
is(headcountStatus(2, range), "within", "at the maximum: fine");
is(headcountStatus(3, range), "over", "one above the maximum: warned");
is(headcountStatus(0, { min: 0, max: 1 }), "within", "an optional post left empty: fine");
is(headcountStatus(2, { min: 0, max: 1 }), "over", "an optional post over its maximum: warned");

// ── Filled: every post has at least its minimum, in every shift ──
is(rosterFill([{ min: 1, assigned: [1, 1] }, { min: 2, assigned: [2, 2] }]).complete, true, "every post at its minimum: filled");
is(rosterFill([{ min: 1, assigned: [1, 0] }]).complete, false, "one shift short: not filled");
is(rosterFill([{ min: 1, assigned: [3, 0] }]), { required: 2, filled: 1, complete: false }, "extras in one shift never cover a gap in another");
is(rosterFill([{ min: 0, assigned: [0, 0] }, { min: 1, assigned: [1, 1] }]).complete, true, "an optional post left empty does not hold the roster back");
is(rosterFill([{ min: 1, assigned: [2, 2] }]), { required: 2, filled: 2, complete: true }, "above the minimum counts only to the minimum");

// ── The Change Log names a count change as one ──
is(countChange({ brothersRequired: 1, brothersMax: 1, brothersNote: "" }, { brothersRequired: 1, brothersMax: 2, brothersNote: "" }), "Brothers 1 → 1–2", "a range");
is(countChange({ brothersRequired: 1, brothersMax: 1, brothersNote: "" }, { brothersRequired: 0, brothersMax: 1, brothersNote: "if needed" }), "Brothers 1 → 0–1 · if needed", "a condition that makes a post optional");
is(countChange({ brothersRequired: 2, brothersMax: 2 }, { brothersRequired: 2, brothersMax: 2, brothersNote: "" }), null, "a missing note and an empty one are the same count");

if (failures) {
  console.log(`\nroster: ${failures} of ${checks} checks failed`);
  process.exit(1);
}
console.log(`roster: all checks passed (${checks} assertions)`);
