/**
 * The expected-events resolver: what the calendar, the Next party card and the
 * alerts all read. Runs under several process time zones, like check:time,
 * because every date here is a calendar date and must not drift.
 *
 *   npm run check:calendar
 */
import assert from "node:assert/strict";

import {
  addDays,
  bandOf,
  daysBetween,
  ghostAlert,
  holidayOrderNote,
  layoutWeek,
  monthGrid,
  nextExpected,
  resolveExpected,
  shiftMonth,
  type CalEvent,
  type Expected,
} from "../lib/calendar";
import { fallbackCalendar } from "../lib/annual-calendar";
import { nextLabel, nextTermDefaults, nextYear, termAlert } from "../lib/term-rules";

const ZONES = ["UTC", "Europe/Athens", "America/New_York", "America/Los_Angeles"];
let checks = 0;

for (const zone of ZONES) {
  process.env.TZ = zone;
  const is = (actual: unknown, expected: unknown, what: string) => {
    checks++;
    assert.deepStrictEqual(actual, expected, `[TZ=${zone}] ${what}`);
  };

  /* ── Production as of 24 September 2026 ─────────────────────────────── */
  const event = (id: string, name: string, date: string, type: "PARTY" | "DARTY", termId: string): CalEvent => ({
    id, name, theme: null, date, type, floors: "TWO", status: "PLANNED", termId,
  });
  const history = [
    event("halloween", "Halloween Night", "2025-10-17", "PARTY", "2025-26"),
    event("masquerade", "Masquerade", "2025-11-14", "PARTY", "2025-26"),
    event("decades", "Decades Night", "2026-01-09", "PARTY", "2025-26"),
    event("toga", "Toga Party", "2026-03-06", "PARTY", "2025-26"),
  ];
  const thisTerm = [
    event("tailgate", "Tailgate", "2026-08-29", "DARTY", "2026-27"),
    event("tropics", "Tropics", "2026-09-10", "PARTY", "2026-27"),
  ];
  const today = "2026-09-24";
  const resolve = (events: CalEvent[], plan: Parameters<typeof resolveExpected>[0]["plan"] = [], on = today) =>
    resolveExpected({ events, previousTermId: "2025-26", plan, today: on });

  const { items, undated } = resolve([...history, ...thisTerm]);
  const ghosts = items.filter((item) => item.kind === "ghost");
  const row = (g: Expected) => [g.name, g.date, addDays(g.date, -14), addDays(g.date, -28)];
  is(ghosts.map(row), [
    ["Halloween Night", "2026-10-16", "2026-10-02", "2026-09-18"],
    ["Masquerade", "2026-11-13", "2026-10-30", "2026-10-16"],
    ["Decades Night", "2027-01-08", "2026-12-25", "2026-12-11"],
    ["Toga Party", "2027-03-05", "2027-02-19", "2027-02-05"],
  ], "day one: the four ghosts, their T−14 and when each starts alerting");
  is(ghosts.every((g) => new Date(`${g.date}T12:00:00Z`).getUTCDay() === new Date(`${g.lastYear!.date}T12:00:00Z`).getUTCDay()), true, "364 days keeps the weekday");
  is(items.filter((i) => i.kind === "past").map((i) => i.name), ["Halloween Night", "Masquerade", "Decades Night", "Toga Party", "Tailgate", "Tropics"], "every event before today is past, any term");
  is(undated, [], "a term with history needs no Annual Calendar");

  const halloween = ghosts[0];
  is(ghostAlert(halloween, today), { urgent: false, planningStarts: "2026-10-02", alertFrom: "2026-09-18" }, "Halloween Night alerts today: the window opened 18 Sep");
  is(ghosts.slice(1).map((g) => ghostAlert(g, today)), [null, null, null], "the rest of the year does not alert at once");
  is(ghostAlert(halloween, "2026-09-17"), null, "the day before four weeks out: silent");
  is(ghostAlert(halloween, "2026-09-18")?.urgent, false, "four weeks out: it opens");
  is(ghostAlert(halloween, "2026-10-01")?.urgent, false, "T−15: still a warning");
  is(ghostAlert(halloween, "2026-10-02")?.urgent, true, "T−14: it escalates");
  is(nextExpected(items, today)?.name, "Halloween Night", "Next party reads the same resolver: Halloween Night");

  /* ── Covering ───────────────────────────────────────────────────────── */
  const covered = resolve([...history, event("h2", "Halloween", "2026-10-23", "PARTY", "2026-27")]);
  is(covered.items.some((i) => i.kind === "ghost" && i.name === "Halloween Night"), false, "a party a week later covers the Halloween Night ghost");
  const far = resolve([...history, event("h3", "Halloween", "2026-10-31", "PARTY", "2026-27")]);
  is(far.items.some((i) => i.kind === "ghost" && i.name === "Halloween Night"), true, "fifteen days away does not");
  const darty = resolve([...history, event("d", "Yard", "2026-10-17", "DARTY", "2026-27")]);
  is(darty.items.some((i) => i.kind === "ghost" && i.name === "Halloween Night"), true, "a darty never covers a party");

  /* ── The plan ───────────────────────────────────────────────────────── */
  const slot = { slot: "Halloween Night", theme: "Halloween", date: "2026-10-23", type: "PARTY" as const, floors: "TWO" as const, eventId: null };
  const planned = resolve(history, [slot]);
  is(planned.items.filter((i) => i.date >= today).map((i) => [i.kind, i.name, i.date])[0], ["planned", "Halloween Night", "2026-10-23"], "the plan slot replaces the ghost");
  is(planned.items.some((i) => i.kind === "ghost" && i.name === "Halloween Night"), false, "…and suppresses it");
  is(resolve([...history, event("x", "Halloween Night", "2026-10-20", "PARTY", "2026-27")], [slot]).items.some((i) => i.kind === "planned"), false, "an event within two weeks covers the slot");
  is(resolve(history, [{ ...slot, eventId: "linked" }]).items.some((i) => i.kind === "planned"), false, "a slot already linked to an event is the event");

  /* ── Past ghosts, and the last resort ───────────────────────────────── */
  is(resolve(history, [], "2026-10-20").items.some((i) => i.kind === "ghost" && i.name === "Halloween Night"), false, "a ghost date gone by is not shown");
  const slots = fallbackCalendar();
  const bare = resolveExpected({ events: [], previousTermId: null, plan: [], today, slots }).undated;
  is(bare.length > 0, true, "no plan, no history: the Annual Calendar");
  is(bare.length, slots.filter((slot) => !slot.recurring).length, "…without the recurring night, by the table's own words");

  /* ── The holiday order ─────────────────────────────────────────────── */
  is(holidayOrderNote(ghosts[2]), "2026-12-25", "Decades Night's T−14 is Christmas Day");
  is(holidayOrderNote({ date: "2027-01-15", type: "PARTY" }), "2027-01-01", "any T−14 from 20 Dec to 2 Jan");
  is(holidayOrderNote({ date: "2027-01-17", type: "PARTY" }), null, "3 Jan is past the break");
  is(holidayOrderNote(ghosts[0]), null, "Halloween Night is nowhere near it");
  is(holidayOrderNote({ date: "2027-01-02", type: "DARTY" }), null, "darties have no bulk order");

  /* ── The grid and its bands ────────────────────────────────────────── */
  const october = monthGrid("2026-10");
  is([october[0][0], october.at(-1)![6], october.length], ["2026-09-28", "2026-11-01", 5], "October 2026: Monday 28 Sep to Sunday 1 Nov");
  is(october.every((week) => week.length === 7), true, "whole weeks");
  is([shiftMonth("2026-12", 1), shiftMonth("2026-01", -1)], ["2027-01", "2025-12"], "months roll over the year");
  is(daysBetween("2026-03-07", "2026-03-09"), 2, "day counts ignore DST");
  const band = bandOf(halloween);
  is([band.start, band.end], ["2026-10-02", "2026-10-17"], "a party's band runs T−14 to T+1");
  is(bandOf({ ...halloween, type: "DARTY" }).start, "2026-10-09", "a darty's from T−7");
  /* ── A decade and more: nothing in the calendar is bounded by year ─────── */
  const leap = monthGrid("2032-02").flat().filter((d) => d.startsWith("2032-02"));
  is(leap.length, 29, "February 2032 has its 29th");
  is(monthGrid("2046-12").flat().at(-1), "2047-01-06", "December 2046 runs into January 2047");
  is(shiftMonth("2049-12", 1), "2050-01", "and the months keep rolling");
  const later = resolveExpected({
    events: [event("h35", "Halloween Night", "2035-10-19", "PARTY", "2035-36")],
    previousTermId: "2035-36",
    plan: [],
    today: "2036-09-01",
  });
  is(later.items.find((i) => i.kind === "ghost")?.date, "2036-10-17", "a chair ten years on still sees last year's Halloween Night, a Friday");

  const week = october[0]; // 28 Sep – 4 Oct
  const placed = layoutWeek(week, [band, { ...band, key: "other", start: "2026-09-29", end: "2026-10-03" }]);
  is(placed.map((p) => [p.key, p.col, p.span, p.lane, p.opensHere, p.closesHere]), [
    ["other", 1, 5, 0, true, true],
    ["ghost:halloween", 4, 3, 1, true, false],
  ], "overlapping runways stack in lanes");
}

// Term rollover: the next term is a year on, whatever year it is.
{
  const is = (actual: unknown, expected: unknown, what: string) => {
    checks++;
    assert.deepStrictEqual(actual, expected, what);
  };
  is(nextTermDefaults({ label: "2026-27", startsOn: "2026-09-01", endsOn: "2027-08-31" }), { label: "2027-28", startsOn: "2027-09-01", endsOn: "2028-08-31" }, "the next term is a year on");
  is(nextLabel("2099-00"), "2100-01", "a label rolls over a century");
  is(nextLabel("2049–2050"), "2050–2051", "a four-digit range with an en dash");
  is(nextLabel("Fall 2031"), "Fall 2032", "one year in a label");
  is(nextLabel("Term"), "Term (next)", "no year: said plainly");
  is(nextYear("2027-02-29".replace("2027", "2028")), "2029-02-28", "29 February a year on is the 28th");
  const term = (label: string, startsOn: string, endsOn: string, isActive = false) => ({ label, startsOn, endsOn, isActive });
  const current = term("2031-32", "2031-09-01", "2032-08-31", true);
  is(termAlert([current], "2032-10-01"), { kind: "uncovered" }, "no term covers today");
  is(termAlert([current], "2032-08-10")?.kind, "ending", "the active term ends within a month and nothing follows");
  is(termAlert([current, term("2032-33", "2032-09-01", "2033-08-31")], "2032-08-10"), null, "…unless the next term exists");
  is(termAlert([current], "2032-03-01"), null, "mid-term: nothing to say");
}

console.log(`calendar: all checks passed (${checks} assertions across ${ZONES.length} zones)`);
