/**
 * The arrival curve every chart and the forecast share, against rows whose
 * answers are worked out by hand.
 *
 *   npm run check:arrival
 */
import assert from "node:assert/strict";

import { arrivalCurve, fractions, invitesOpenOn, medianFractions, project, type ArrivalRow, settledSoFar } from "../lib/arrival";

process.env.TZ = "America/New_York";
let checks = 0;
const is = (actual: unknown, expected: unknown, what: string) => {
  checks++;
  assert.deepStrictEqual(actual, expected, what);
};

const EVENT = "2031-10-17"; // a Friday
/** A row submitted at 9 PM house time, n days before the event. */
const row = (daysBefore: number, guys: number, girls: number, extra: Partial<ArrivalRow> = {}): ArrivalRow => {
  const day = new Date(`${EVENT}T21:00:00-04:00`);
  day.setUTCDate(day.getUTCDate() - daysBefore);
  return { guys, girls, submittedAt: day, status: "PENDING", decidedAt: null, paymentConfirmedAt: null, ...extra };
};

// ── One event, by hand ──
{
  const rows = [
    row(20, 1, 0), // before the window: part of where T−14 starts
    row(7, 1, 2),
    row(3, 2, 2, { status: "APPROVED" }),
    row(3, 0, 1, { status: "APPROVED", decidedAt: new Date(`${EVENT}T12:00:00-04:00`) }),
    row(0, 1, 1),
    row(-1, 1, 0), // after doors: counted at T−0
    { ...row(1, 5, 5), submittedAt: null }, // no time: not on the curve
  ];
  const curve = arrivalCurve(rows, EVENT);
  is(curve.points.length, 15, "T−14 to T−0, one point a day");
  is(curve.points[0], { daysBefore: 14, invites: 0, cumulative: 1, approved: 0, approvedCumulative: 0, paid: 0, paidCumulative: 0 }, "an early submission starts the window, not a day in it");
  is(curve.points.find((p) => p.daysBefore === 7)?.invites, 3, "T−7: one group of three");
  is(curve.points.find((p) => p.daysBefore === 3)?.cumulative, 9, "T−3: 1 + 3 + 4 + 1");
  is(curve.points.at(-1)?.cumulative, 12, "T−0 includes the after-doors row: 1 + 3 + 4 + 1 + 2 + 1");
  is(curve.finalInvites, 12, "the final total counts every timed row");
  is(curve.timed, 6, "the untimed row is not on the curve");
  is(curve.approvalBasis, "mixed", "one approval timed by submission, one by decision");
  is(curve.points.find((p) => p.daysBefore === 0)?.approved, 1, "the in-app decision lands on its decision day");
  is(curve.paidKnown, false, "no payment times yet");
  is(fractions(curve).get(3), 9 / 12, "share of final at T−3");

  const live = arrivalCurve(rows.filter((r) => r.submittedAt && r.submittedAt < new Date(`${EVENT}T00:00:00-04:00`)), EVENT, 3);
  is(live.points.at(-1)?.daysBefore, 3, "a live curve stops at today");
}

// ── The forecast: every event with guest data, and a partial import ──
{
  // Three past events. The second's approval figures are flagged; its
  // submission times are not, so it stays on the invite curve.
  const shape = (n: number) => [row(10, n, 0), row(4, n, n), row(1, 3 * n, 3 * n)]; // 1/9, 3/9, 9/9 of the final
  const past = [arrivalCurve(shape(1), EVENT), arrivalCurve(shape(2), EVENT), arrivalCurve(shape(5), EVENT)];
  const bands = medianFractions(past);
  is(bands.find((b) => b.daysBefore === 4)?.median, 3 / 9, "the median share at T−4 is a third");

  // Mid-week: a CSV imported at T−4 carries what has arrived so far.
  const partial = arrivalCurve([row(10, 5, 5), row(4, 10, 10)], EVENT, 4);
  is(partial.finalInvites, 30, "the partial import's total");
  is(project(past, partial.finalInvites, 4)?.projected, 90, "30 at T−4, a third of the final: 90");
  // The next import, a day later, moves the projection with it.
  const later = arrivalCurve([row(10, 5, 5), row(4, 10, 10), row(3, 5, 5)], EVENT, 3);
  is(project(past, later.finalInvites, 3)?.projected, 120, "40 at T−3, still a third of the final: 120");
  is(project(past, 0, 4), null, "nothing in yet: no projection");
  is(project(past, 30, null), null, "outside the window: no projection");
}

// ── So far counts every guest: an import without timestamps is not zero ──
{
  const untimed = arrivalCurve([row(5, 4, 6), row(3, 2, 2, { submittedAt: null })], EVENT);
  is(untimed.finalInvites, 10, "the curve is drawn from timed rows only");
  is(untimed.total, 14, "…but the count so far includes the untimed guests");
}

// ── The projection starts from the start of today: a mid-day count never projects low ──
{
  const live = arrivalCurve([row(5, 5, 5), row(4, 10, 10), row(3, 4, 4), row(3, 1, 1, { submittedAt: null })], EVENT, 3);
  is(settledSoFar(live, 3), 32, "through T−4, plus the untimed guests: today's arrivals wait for the day to end");
  is(settledSoFar(arrivalCurve([row(14, 2, 2)], EVENT, 14), 14), null, "the window's first day: no full day yet, no projection");
}

// ── When invites open ──
is(invitesOpenOn({ date: EVENT, type: "PARTY" }, -7), "2031-10-10", "the runway's own task day");
is(invitesOpenOn({ date: EVENT, type: "DARTY" }, null), "2031-10-12", "no task: the type's default, T−5");

console.log(`arrival: all checks passed (${checks} assertions)`);
