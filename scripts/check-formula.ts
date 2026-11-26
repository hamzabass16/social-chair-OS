/**
 * Custom metric formulas: parsed, never eval'd; rejected with a reason;
 * a dash where an input is missing or a division is by zero; flags carried;
 * term totals on summed inputs.
 *
 *   npm run check:formula
 */
import assert from "node:assert/strict";

import { attendance, attendanceNeedsAttention, describeAttendance } from "../lib/attendance";
import { compile, evaluate, formatResult, termTotal, type Input, type Variable } from "../lib/formula";

let checks = 0;
const is = (actual: unknown, expected: unknown, what: string) => {
  checks++;
  assert.deepStrictEqual(actual, expected, what);
};
const run = (formula: string, inputs: Partial<Record<Variable, Input>>) => {
  const compiled = compile(formula);
  if (!compiled.ok) throw new Error(`${formula}: ${compiled.reason}`);
  return evaluate(compiled.tree, inputs);
};
const v = (value: number | null, flagged = false, reason?: string): Input => ({ value, flagged, reason });

// ── Parsing ──
is(run("1 + 2 * 3", {}).value, 7, "× before +");
is(run("(1 + 2) * 3", {}).value, 9, "brackets first");
is(run("10 - 4 - 3", {}).value, 3, "left to right");
is(run("-2 * -3", {}).value, 6, "unary minus");
is(run("approved / invites", { approved: v(60), invites: v(120) }).value, 0.5, "variables");
is(run("Revenue ÷ approved", { revenue: v(300), approved: v(60) }).value, 5, "÷ and case-insensitive names");
is(compile("approved / invites").ok && compile("approved / invites"), compile("approved / invites"), "compiles deterministically");
{
  const compiled = compile("(revenue - expenses) / attended");
  is(compiled.ok && [...compiled.variables].sort(), ["attended", "expenses", "revenue"], "the variables a formula uses");
}

// ── Rejection, with the reason ──
const rejects = (formula: string, reason: RegExp, what: string) => {
  const compiled = compile(formula);
  checks++;
  assert.ok(!compiled.ok && reason.test(compiled.reason), `${what}: ${JSON.stringify(compiled)}`);
};
rejects("approved / guests_total", /not a variable/, "an unknown variable");
rejects("process.exit(1)", /not allowed|not a variable|not a number/, "code is not a formula");
rejects("constructor", /not a variable/, "no prototype names");
rejects("approved; invites", /not allowed/, "no statements");
rejects("approved +", /ends too soon/, "a dangling operator");
rejects("(approved", /not closed/, "an unclosed bracket");
rejects("approved invites", /Unexpected/, "two terms with no operator");
rejects("2 ** 3", /out of place/, "no exponent operator");
rejects("", /Write a formula/, "empty");

// ── A dash, with the reason ──
{
  const noScanner = run("attended / approved", { attended: v(null, false, "No scanner data yet."), approved: v(60) });
  is([noScanner.value, noScanner.reason], [null, "No scanner data yet."], "a missing input names why");
  const zero = run("revenue / attended", { revenue: v(100), attended: v(0) });
  is([zero.value, zero.reason], [null, "Division by zero."], "division by zero is a dash, never a number");
  is(formatResult(zero, "CURRENCY"), "—", "and renders as a dash");
}

// ── The door figures: four variables, and the attendance they build ──
{
  is(run("free_entries * 5", { free_entries: v(40) }).value, 200, "a promo's cost: free entries × the girls' price");
  const notRecorded = run("free_entries * 5", { free_entries: v(null, false, "Not recorded.") });
  is([notRecorded.value, notRecorded.reason], [null, "Not recorded."], "a door figure not entered is a dash with its reason");
  const compiled = compile("door_girls + door_guys + sorority_girls");
  is(compiled.ok && [...compiled.variables].sort(), ["door_girls", "door_guys", "sorority_girls"], "the door variables parse");
  is(run("attended / approved", { attended: v(260), approved: v(300) }).value, 260 / 300, "show-up rate: attended of approved");

  const none = { doorGirls: null, doorGuys: null, sororityGirls: null };
  is(attendance(null, none), { value: null, source: null }, "nothing from the scanner and nothing entered: no figure, not zero");
  is(attendance(120, none), { value: 120, source: "SCANNER", missing: [], disagreement: null }, "scanner check-ins are attendance");
  is(attendance(null, { doorGirls: 150, doorGuys: 90, sororityGirls: 20 }), { value: 260, source: "DOOR", missing: [], disagreement: null }, "no scanner: the hand count, sorority girls included");
  is(attendance(null, { doorGirls: 150, doorGuys: 90, sororityGirls: 0 }), { value: 240, source: "DOOR", missing: [], disagreement: null }, "no sorority girls is a 0, and a full count");
  is(attendance(null, { doorGirls: 150, doorGuys: 90, sororityGirls: null }), { value: 240, source: "DOOR", missing: ["sororityGirls"], disagreement: null }, "a blank sorority count is not yet counted, never a silent zero");
  is(attendance(null, { doorGirls: 150, doorGuys: null, sororityGirls: null }), { value: 150, source: "DOOR", missing: ["doorGuys", "sororityGirls"], disagreement: null }, "one door count in: shown, the others named as missing");
  is(attendance(null, { doorGirls: null, doorGuys: null, sororityGirls: 20 }), { value: null, source: null }, "sorority girls alone are not a door count");
  is(attendance(120, { doorGirls: 100, doorGuys: 50, sororityGirls: null }), { value: 120, source: "SCANNER", missing: [], disagreement: 150 }, "both: the scanner's figure, and the hand count it disagrees with");
  is(attendance(150, { doorGirls: 100, doorGuys: 50, sororityGirls: 0 }), { value: 150, source: "SCANNER", missing: [], disagreement: null }, "both agreeing: nothing to flag");
  is(describeAttendance(attendance(null, { doorGirls: 150, doorGuys: null, sororityGirls: null })), "Counted by hand at the door. Door guys and sorority girls not yet entered.", "the sentence names what is missing");
  is(describeAttendance(attendance(null, { doorGirls: 150, doorGuys: 90, sororityGirls: null })), "Counted by hand at the door. Sorority girls not yet entered.", "one missing count, named");
  is(describeAttendance(attendance(120, { doorGirls: 100, doorGuys: 50, sororityGirls: null })), "Scanner check-ins. The hand count at the door says 150: the two disagree.", "the sentence names the disagreement");
  is(attendanceNeedsAttention(attendance(null, { doorGirls: 150, doorGuys: 90, sororityGirls: 0 })), false, "a full hand count needs no attention");
  is(attendanceNeedsAttention(attendance(null, { doorGirls: 150, doorGuys: null, sororityGirls: null })), true, "a half count does");
  is(attendanceNeedsAttention(attendance(120, { doorGirls: 100, doorGuys: 50, sororityGirls: 0 })), true, "so does a scanner figure the hand count disputes");
}

// ── Flags carry through ──
is(run("approved / invites", { approved: v(272, true), invites: v(313) }).flagged, true, "a flagged input flags the metric");
is(run("invites / floors", { invites: v(313), floors: v(1) }).flagged, false, "clean inputs, clean metric");

// ── Formats ──
is(formatResult({ value: 0.8333, flagged: false, reason: null }, "PERCENT"), "83.3%", "percent");
is(formatResult({ value: 2975, flagged: false, reason: null }, "CURRENCY"), "$2,975.00", "currency");
is(formatResult({ value: 12.345, flagged: false, reason: null }, "NUMBER"), "12.35", "number");

// ── Term totals: the formula on summed inputs ──
{
  const compiled = compile("approved / invites");
  if (!compiled.ok) throw new Error("compile");
  const events = [
    { name: "Big", inputs: { approved: v(50), invites: v(100) } },
    { name: "Small", inputs: { approved: v(10), invites: v(10) } },
    { name: "Flagged", inputs: { approved: v(272, true), invites: v(313) } },
  ];
  const total = termTotal(compiled.tree, compiled.variables, events);
  is(total.result.value, 60 / 110, "60 of 110, not the 75% an average of 50% and 100% would give");
  is(total.events, ["Big", "Small"], "the flagged event is left out of both sides, and the basis says so");
}

console.log(`formula: all checks passed (${checks} assertions)`);
