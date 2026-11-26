/**
 * House time must not depend on where the code runs.
 *
 * Every time bug fixed on 2026-09-21 had the same shape: an instant formatted
 * or compared in the zone of whatever machine held it — UTC on Vercel, Athens
 * on the outgoing chair's laptop, a Mac next week. So every assertion here runs
 * under several process time zones and must give the same answer in each.
 *
 *   npm run check:time
 */
import assert from "node:assert/strict";

import {
  fromHouseWallClock,
  houseDay,
  houseDaysBefore,
  houseDaysUntil,
  houseTime,
  offsetHeading,
  offsetSlug,
  parseOffsetSlug,
  resolveDueAt,
} from "../lib/timeline";
import { phaseFor } from "../lib/dashboard-phase";
import { buildDigest, type DigestEvent, type DigestTask } from "../lib/digest";

const ZONES = ["UTC", "Europe/Athens", "America/New_York", "America/Los_Angeles"];
let checks = 0;

for (const zone of ZONES) {
  // Node re-reads TZ on assignment, so each pass really runs in that zone.
  process.env.TZ = zone;
  const is = (actual: unknown, expected: unknown, what: string) => {
    checks++;
    assert.deepStrictEqual(actual, expected, `[TZ=${zone}] ${what}`);
  };

  /* A Google Form's zone-less stamp is house wall-clock time. */
  is(
    fromHouseWallClock(2025, 10, 13, 13, 25, 0).toISOString(),
    "2025-10-13T17:25:00.000Z",
    "13:25 in October is 17:25 UTC (EDT)",
  );
  is(
    fromHouseWallClock(2026, 1, 2, 21, 30, 0).toISOString(),
    "2026-01-03T02:30:00.000Z",
    "21:30 in January is 02:30 UTC the next day (EST)",
  );

  /* The triage "before doors" cutoff: end of the event's own date, at the house. */
  is(
    fromHouseWallClock(2026, 9, 25, 23, 59, 59).toISOString(),
    "2026-09-26T03:59:59.000Z",
    "end of 25 Sep at the house is 03:59:59 UTC — not 23:59:59 UTC, which is 7:59 PM",
  );

  /* Instants read as house time. */
  is(houseTime("2026-09-21T15:15:00Z", "h:mm a"), "11:15 AM", "an 11:15 AM check reads 11:15 AM");
  is(houseTime(new Date("2026-09-26T00:30:00Z"), "d MMM h:mm a"), "25 Sep 8:30 PM", "egress at 8:30 PM, 25 Sep");

  /* The working night runs to 06:00. */
  is(houseDay(new Date("2026-09-26T02:00:00Z")), "2026-09-25", "10:00 PM Friday is Friday");
  is(houseDay(new Date("2026-09-26T04:45:00Z")), "2026-09-25", "12:45 AM last call is still Friday");
  is(houseDay(new Date("2026-09-26T10:30:00Z")), "2026-09-26", "6:30 AM is Saturday");

  /* Day arithmetic counts house days — the bugs UTC produced after 8:00 PM. */
  is(
    houseDaysBefore("2026-09-26", new Date("2026-09-26T01:00:00Z")),
    1,
    "an invite at 9:00 PM the night before is one day out, not zero",
  );
  is(
    houseDaysUntil("2026-09-25", new Date("2026-09-26T00:30:00Z")),
    0,
    "at 8:30 PM on event night the event is today, not yesterday",
  );

  /* A T-date's weekday comes from the event's date, never from the label. */
  is(offsetHeading("2026-10-02", -2), "T−2 · Wednesday 30 September", "a Friday event's T−2 is Wednesday");
  is(offsetHeading("2026-10-03", -2), "T−2 · Thursday 1 October", "a Saturday event's T−2 is Thursday");
  is(offsetHeading("2026-10-02", 1), "T+1 · Saturday 3 October", "the day after reads T+1");
  is([offsetSlug(-14), offsetSlug(0), offsetSlug(1)], ["14", "0", "p1"], "T-date URL slugs");
  is([parseOffsetSlug("14"), parseOffsetSlug("0"), parseOffsetSlug("p1"), parseOffsetSlug("-1")], [-14, 0, 1, null], "slugs parse back");

  /* The dashboard: cards by phase, and the runway calendar. */
  const at = (d: number | null) => phaseFor(d);
  is([at(20).stock, at(14).stock, at(8).guests, at(7).guests, at(3).roster, at(2).roster, at(1).night, at(0).night],
    [false, true, false, true, false, true, false, true], "cards appear at T−14, T−7, T−2 and on the night");
  is([at(6).tLabel, at(0).tLabel, at(-1).tLabel, at(null).tLabel], ["T−6", "T−0", "T+1", null], "where today sits");
  is(at(-1).stock || at(-1).guests, false, "after the event, the runway cards go");

  // The runway calendar is checked in check:calendar, under the same four zones.

  /* The daily digest, at the cron's 12:00 UTC — 8:00 AM at the house. */
  const party = { id: "e1", name: "Fixture", date: "2026-10-02" };
  const task = (title: string, dayOffset: number, timeOfDay: string | null, extra: Partial<DigestTask> = {}): DigestTask => ({
    title,
    dayOffset,
    timeOfDay,
    dueAt: resolveDueAt(party.date, dayOffset, timeOfDay),
    isHardDeadline: false,
    done: false,
    event: party,
    ...extra,
  });
  const runway = [
    task("Check spirit stock", -14, null, { done: true }),
    task("Check equipment against the pull list", -9, null),
    task("Kegs secured and delivery confirmed", -2, "17:00", { isHardDeadline: true }),
    task("Egress check", 0, "20:30"),
    task("Doors open", 0, "22:00"),
    task("Last call", 0, "00:45"),
  ];
  const digest = (at: string, tasks = runway, unimported: DigestEvent[] = []) => buildDigest({ tasks, unimported }, new Date(at));

  is(digest("2026-09-10T12:00:00Z", [task("Order spirit", -14, null)]), null, "T−22 with nothing due: no notification");
  const t2 = digest("2026-09-30T12:00:00Z")!;
  is(t2.title, "Fixture · T−2 today", "T−2 names the event and the day");
  is(t2.body.split("\n"), [
    "1 overdue: Check equipment against the pull list",
    "Today: Kegs secured and delivery confirmed, 5:00 PM, hard deadline",
  ], "overdue first, then today's tasks with their times");
  is(t2.url, "/timeline/9?event=e1", "a tap opens the oldest overdue T-date");

  const night = digest("2026-10-02T12:00:00Z", runway.map((t) => (t.dayOffset < 0 ? { ...t, done: true } : t)))!;
  is(night.title, "Fixture tonight", "event day");
  is(night.body, "Run sheet: 8:30 PM Egress check; 10:00 PM Doors open; 12:45 AM Last call", "the run sheet in order, last call after midnight");
  is(night.url, "/timeline/0?event=e1", "a tap opens T−0");
  is(digest("2026-10-03T04:30:00Z", runway.map((t) => (t.dayOffset < 0 ? { ...t, done: true } : t)))?.title, "Fixture tonight", "at 12:30 AM it is still the night");

  const soon = digest("2026-09-29T12:00:00Z", [task("Kegs secured and delivery confirmed", -2, "17:00", { isHardDeadline: true })])!;
  is(soon.body, "Next hard deadline: Kegs secured and delivery confirmed, Wed 5:00 PM", "a hard deadline inside 48 hours is worth a notification");
  is(digest("2026-09-28T12:00:00Z", [task("Kegs secured and delivery confirmed", -2, "17:00", { isHardDeadline: true })]), null, "57 hours out, it is not yet");

  const after = digest("2026-10-04T12:00:00Z", runway.map((t) => ({ ...t, done: true })), [{ id: "t1", name: "Tropics", date: "2026-09-10" }])!;
  is([after.title, after.body, after.url], ["Results to import", "Import results: Tropics", "/events/t1"], "after the event: the results import");

  // The two nights the clocks change: a run-sheet time is the instant the house means, and the working day still ends at 6 AM.
  is(resolveDueAt("2026-10-31", 0, "01:00")!.toISOString(), "2026-11-01T05:00:00.000Z", "fall-back night: 1:00 AM is the first 1:00 AM, still EDT");
  is(resolveDueAt("2026-10-31", 0, "03:00")!.toISOString(), "2026-11-01T08:00:00.000Z", "fall-back night: 3:00 AM is after the change, EST");
  is(resolveDueAt("2027-03-13", 0, "01:00")!.toISOString(), "2027-03-14T06:00:00.000Z", "spring-forward night: 1:00 AM, still EST");
  is(resolveDueAt("2027-03-13", 0, "03:00")!.toISOString(), "2027-03-14T07:00:00.000Z", "spring-forward night: 3:00 AM, EDT");
  is(houseTime(resolveDueAt("2026-11-06", -2, "17:00")!, "EEE h:mm a"), "Wed 5:00 PM", "a T−2 5 PM hard deadline across the fall-back reads 5 PM");
  is(houseTime(resolveDueAt("2027-03-19", -2, "17:00")!, "EEE h:mm a"), "Wed 5:00 PM", "and across the spring-forward");
  is(houseDay(new Date("2026-11-01T10:59:00Z")), "2026-10-31", "5:59 AM EST the morning after the fall-back is still the party's day");
  is(houseDay(new Date("2026-11-01T11:00:00Z")), "2026-11-01", "6:00 AM is the next day");
}

console.log(`time: all checks passed (${checks} assertions across ${ZONES.length} zones)`);
