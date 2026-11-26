/**
 * Tactics: the readout against the baseline, the cost and net revenue, the
 * target met or not, the lock at doors, and the log's running record. Pure;
 * nothing here touches the database.
 *
 *   npm run check:tactics
 */
import assert from "node:assert/strict";

import {
  compare,
  defaultCostPerUse,
  describePartial,
  describeTarget,
  doorsOpenAt,
  formatPercent,
  pickBaseline,
  readout,
  recordSentence,
  recordedAfterDoors,
  summariseLog,
  tacticLocked,
  type TacticBet,
  type TacticFigures,
} from "../lib/tactics";

let checks = 0;
const is = (actual: unknown, expected: unknown, what: string) => {
  checks++;
  assert.deepStrictEqual(actual, expected, what);
};

const figures = (over: Partial<TacticFigures> & { id: string }): TacticFigures => ({
  name: over.id,
  date: "2000-01-01",
  invites: null,
  approved: null,
  girls: null,
  guys: null,
  ratio: null,
  revenue: null,
  attended: null,
  freeEntries: null,
  revenuePartial: false,
  flagged: {},
  ...over,
});

const bet = (over: Partial<TacticBet> = {}): TacticBet => ({
  type: "FREE_ENTRY",
  target: "GIRLS",
  cap: 100,
  costPerUse: 5,
  targetMetric: "ratio",
  targetKind: "AT_LEAST",
  targetValue: 1.2,
  ...over,
});

const baseline = [
  figures({ id: "a", invites: 300, girls: 150, guys: 120, ratio: 1.25, revenue: 2500, attended: 240 }),
  figures({ id: "b", invites: 340, girls: 160, guys: 140, ratio: 160 / 140, revenue: 2800, attended: null }),
  figures({ id: "c", invites: 320, girls: 170, guys: 130, ratio: 170 / 130, revenue: 2700, attended: 250, flagged: { approved: true } }),
];

// ── Comparisons: the baseline mean leaves flagged approval figures out, never averages them ──
{
  const invites = compare("invites", figures({ id: "x", invites: 400 }), baseline);
  is([invites.baseline, invites.baselineEvents, invites.lift], [320, 3, 0.25], "sign-ups: all three baseline events count; +25%");
  const girls = compare("girls", figures({ id: "x", girls: 186 }), baseline);
  is([girls.baseline, girls.baselineEvents, girls.lift], [155, 2, 0.2], "approved girls: the flagged event is left out; +20%");
  const attended = compare("attended", figures({ id: "x", attended: 245 }), baseline);
  is([attended.baseline, attended.baselineEvents], [245, 2], "attended: only the events that have the figure");
  is(compare("ratio", figures({ id: "x", ratio: 1.3, flagged: { approved: true } }), baseline).event, null, "a flagged approval column takes the ratio with it");
  is(compare("invites", figures({ id: "x", invites: 400, flagged: { invites: true } }), baseline).event, null, "a figure flagged on its own is not a figure either");
  is(compare("invites", figures({ id: "x", invites: 400 }), [figures({ id: "f", invites: 999, flagged: { invites: true } }), ...baseline]).baseline, 320, "a flagged baseline figure is left out of the mean, never averaged");
  is(compare("revenue", figures({ id: "x", revenue: 100 }), []).lift, null, "no baseline, no lift");
  // Walk-in revenue is a door figure that older events never recorded: the figure says so instead of reading as zero.
  const partial = compare("revenue", figures({ id: "x", revenue: 3000 }), [figures({ id: "p", revenue: 2500, revenuePartial: true }), figures({ id: "q", revenue: 2600 })]);
  is(partial.partial, { event: false, baselineEvents: 1 }, "one baseline event is confirmed only");
  is(describePartial(partial), "Confirmed only for 1 baseline event: walk-in revenue not entered.", "and the row says which");
  is(compare("revenue", figures({ id: "x", revenue: 3000 }), [figures({ id: "q", revenue: 2600 })]).partial, null, "nothing partial, nothing said");
}

// ── The readout: cost, net revenue, the target ──
{
  const event = figures({ id: "x", invites: 400, girls: 186, guys: 140, ratio: 186 / 140, revenue: 3000, attended: 260, freeEntries: 80 });
  const result = readout(bet(), event, baseline);
  is(result.cost, { value: 400, estimated: false, note: "80 free entries × $5" }, "cost: free entries × cost per use");
  is(result.netRevenue, { value: 2600, estimated: false }, "net revenue: revenue less cost");
  is([result.target.met, result.target.actual], [true, 186 / 140], "ratio at least 1.2: met");
  is(result.suggestUnclear, null, "a judged target with its figures in suggests nothing");

  const estimated = readout(bet(), { ...event, freeEntries: null }, baseline);
  is(estimated.cost?.estimated, true, "no free entries entered: the cap stands in, as an estimate");
  is(estimated.cost?.value, 500, "100 × $5");
  is(estimated.netRevenue, { value: 2500, estimated: true }, "and the net revenue built on it is an estimate too");
  is(readout(bet(), { ...event, flagged: { freeEntries: true } }, baseline).cost?.estimated, true, "a flagged free-entries figure is not used for the cost");
  is(estimated.suggestUnclear?.includes("free entries"), true, "and the readout says the door figure is missing");

  const noCost = readout(bet({ costPerUse: null }), event, baseline);
  is([noCost.cost, noCost.netRevenue], [null, null], "no cost per use: no cost, no net");
  is(typeof noCost.costNote, "string", "and it says why");

  const lift = readout(bet({ targetMetric: "invites", targetKind: "LIFT_PERCENT", targetValue: 20 }), event, baseline);
  is(lift.target.met, true, "sign-ups up 25% against 20% wanted: met");
  const missed = readout(bet({ targetMetric: "invites", targetKind: "LIFT_PERCENT", targetValue: 30 }), event, baseline);
  is(missed.target.met, false, "against 30% wanted: missed");

  const unknown = readout(bet({ targetMetric: "attended" }), { ...event, attended: null }, baseline);
  is(unknown.target.met, null, "no attendance figure: the target cannot be judged");
  is(unknown.suggestUnclear?.includes("unclear"), true, "and the readout points at unclear rather than guessing");

  const noBase = readout(bet({ targetMetric: "invites", targetKind: "LIFT_PERCENT", targetValue: 20 }), event, []);
  is(noBase.target.met, null, "a lift with no baseline cannot be judged");
}

// ── Describing the bet ──
is(describeTarget({ targetMetric: "ratio", targetKind: "AT_LEAST", targetValue: 1.2 }), "Girl to guy at least 1.20:1", "a threshold");
is(describeTarget({ targetMetric: "invites", targetKind: "LIFT_PERCENT", targetValue: 20 }), "Sign-ups up on the baseline by 20%", "a lift");
is(formatPercent(-0.05), "−5%", "a drop");

// ── The default baseline: the last three completed events of the same type before this one ──
{
  const candidates = [
    { id: "p1", date: "2000-10-01", type: "PARTY", status: "COMPLETE" },
    { id: "d1", date: "2000-10-15", type: "DARTY", status: "COMPLETE" },
    { id: "p2", date: "2000-11-01", type: "PARTY", status: "COMPLETE" },
    { id: "p3", date: "2001-01-01", type: "PARTY", status: "COMPLETE" },
    { id: "p4", date: "2001-03-01", type: "PARTY", status: "COMPLETE" },
    { id: "p5", date: "2001-09-01", type: "PARTY", status: "PLANNED" },
    { id: "p6", date: "2001-10-01", type: "PARTY", status: "COMPLETE" },
  ];
  const me = { id: "me", date: "2001-05-01", type: "PARTY" };
  is(pickBaseline(me, candidates).map((c) => c.id), ["p4", "p3", "p2"], "the three before it, same type, newest first; a darty and a later event are not");
  is(pickBaseline({ id: "me", date: "2000-10-20", type: "DARTY" }, candidates).map((c) => c.id), ["d1"], "a darty's baseline is darties");
}

// ── The cost per use: the event's own tariff, for a free entry only ──
{
  const rules = [{ appliesToField: "girls", unitPrice: 5 }, { appliesToField: "guys", unitPrice: 15 }];
  is(defaultCostPerUse("FREE_ENTRY", "GIRLS", rules), 5, "free entry for girls: the girls' price");
  is(defaultCostPerUse("FREE_ENTRY", "GUYS", rules), 15, "for guys: the guys' price");
  is(defaultCostPerUse("FREE_ENTRY", "EVERYONE", rules), 5, "for everyone: the girls' price, to be changed by hand");
  is(defaultCostPerUse("DISCOUNT", "GIRLS", rules), null, "a discount has no default cost per use");
}

// ── The lock at doors, and "recorded after the party" ──
{
  const party = { date: "2026-10-09", type: "PARTY" as const, doorsOpen: null };
  const doors = doorsOpenAt(party);
  is(doors.toISOString(), "2026-10-10T02:00:00.000Z", "a party's doors open at 10 PM house time: 2 AM UTC in October");
  is(tacticLocked(party, new Date(doors.getTime() - 60_000)), false, "a minute before doors: open");
  is(tacticLocked(party, doors), true, "at doors: locked");
  is(recordedAfterDoors(new Date(doors.getTime() - 3600_000), party), false, "written an hour before doors: a bet set in advance");
  is(recordedAfterDoors(new Date(doors.getTime() + 3600_000), party), true, "written an hour after: recorded after the party");
  const own = { ...party, doorsOpen: new Date("2026-10-10T01:00:00.000Z") };
  is(doorsOpenAt(own).toISOString(), "2026-10-10T01:00:00.000Z", "an event's own doors time wins over the standard clock");
}

// ── The log's running record ──
{
  const records = summariseLog([
    { type: "FREE_ENTRY", verdict: "WORKED", lift: 0.2 },
    { type: "FREE_ENTRY", verdict: "WORKED", lift: 0.1 },
    { type: "FREE_ENTRY", verdict: "UNCLEAR", lift: null },
    { type: "DISCOUNT", verdict: "DIDNT_WORK", lift: -0.05 },
    { type: "DRINK_DEAL", verdict: null, lift: null },
  ]);
  is(records.map((record) => recordSentence(record)), ["Free entry: 2 worked, 1 unclear", "Discount: 1 didn't", "Drink deal: 1 not yet judged"], "one line per type, failures kept");
  is(records[0].averageLift, 0.15000000000000002, "the average lift over the decided tactics with one");
  is(records.find((record) => record.type === "DRINK_DEAL")?.averageLift, null, "nothing decided, no average");
}

console.log(`tactics: all checks passed (${checks} assertions)`);
