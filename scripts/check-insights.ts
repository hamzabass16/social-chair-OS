/**
 * The insights, against the example past event computed by hand.
 *
 * Halloween Night (T−0 on 24 October 2025), from `context/guestlists/halloween.csv`,
 * counted directly from the file with a spreadsheet's arithmetic: 418 invites
 * over 176 submissions; by house day T−5 55, T−4 33, T−3 30, T−2 110, T−1
 * 123, T−0 67; by hour, 52 submissions between 8 PM and midnight; approved
 * (A or M) 14 of 190 in the final 48 hours, 172 of 228 earlier.
 *
 *   npm run check:insights
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import type { ArrivalRow } from "../lib/arrival";
import { parseGuestCsv } from "../lib/ingest/csv-adapter";
import { clock, conversion, recommendation, timing, type InsightEvent } from "../lib/insights";
import { postEffects, type PostEvent } from "../lib/posts";

let checks = 0;
const is = (actual: unknown, expected: unknown, what: string) => {
  checks++;
  assert.deepStrictEqual(actual, expected, what);
};
const near = (actual: number | null | undefined, expected: number, what: string) => {
  checks++;
  assert.ok(actual !== null && actual !== undefined && Math.abs(actual - expected) < 1e-9, `${what}: expected ${expected}, got ${actual}`);
};

const parsed = parseGuestCsv("halloween.csv", readFileSync("context/guestlists/halloween.csv", "utf8"));
const rows: ArrivalRow[] = parsed.guests.map((guest) => ({
  guys: guest.guys,
  girls: guest.girls,
  submittedAt: guest.submittedAt,
  status: guest.status,
  decidedAt: null,
  paymentConfirmedAt: null,
}));
const halloween: InsightEvent = { id: "halloween", name: "Halloween Night", date: "2025-10-24", approvalReliable: true, rows };

// ── Timing ──
const t = timing([halloween])!;
is(t.n, 1, "one event");
near(t.byT7, 0, "nothing had arrived by T−7: the form opened at T−5");
near(t.byT3, 118 / 418, "by T−3: 55 + 33 + 30 of 418");
near(t.byT1, 351 / 418, "by T−1");
near(t.final48, 190 / 418, "the final 48 hours: 123 + 67");
is(t.peakDay.daysBefore, 1, "the busiest day is T−1");
near(t.peakDay.share, 123 / 418, "…with 123");
is(t.steepFrom, 5, "the first day bringing a tenth of the total: T−5, with 55");

// ── Hour and weekday ──
const c = clock([halloween])!;
is(c.submissions, 176, "every timed submission");
is(c.peakWindow.from, 20, "the peak window opens at 8 PM");
near(c.peakWindow.share, 52 / 176, "…and holds 52 of 176");
near(c.byHour.reduce((a, b) => a + b, 0), 1, "hours sum to the whole");
near(c.byWeekday.reduce((a, b) => a + b.share, 0), 1, "weekdays sum to the whole");

// ── Conversion ──
const v = conversion([halloween])!;
near(v.late.rate, 14 / 190, "the final 48 hours: 14 of 190 approved");
near(v.late.earlier, 172 / 228, "earlier: 172 of 228");
is(v.finding?.startsWith("Guests who submit in the final 48 hours are approved at 7%, against 75%"), true, "last-minute submitters convert worse, and it says so");
is(conversion([{ ...halloween, approvalReliable: false }]), null, "flagged approval data is left out");

// ── The recommendation ──
is(
  recommendation(t, c),
  "Invites start rising steeply at T−5 and peak between 8 PM and midnight, so a promotion posted on the evening of T−6 lands just before the rise. This is inferred from when guests submitted, not measured from post performance.",
  "the recommendation, phrased as what it is",
);

// ── The post log ──
{
  const at = (iso: string) => new Date(iso);
  // Three events. A Friday each; noon on the day is the anchor.
  const events: PostEvent[] = [
    { id: "a", date: "2031-10-17", submissions: [{ at: at("2031-10-14T22:00:00-04:00"), n: 40 }, { at: at("2031-10-15T10:00:00-04:00"), n: 10 }] },
    { id: "b", date: "2031-11-14", submissions: [{ at: at("2031-11-11T22:00:00-05:00"), n: 12 }] },
    { id: "c", date: "2031-12-05", submissions: [{ at: at("2031-12-02T22:00:00-05:00"), n: 8 }] },
  ];
  const reel = (eventId: string, iso: string) => ({ eventId, channel: "INSTAGRAM_REEL" as const, postedAt: at(iso) });
  const one = postEffects([reel("a", "2031-10-14T20:00:00-04:00")], events);
  is(one.ready, false, "one event with posts: say so, no number");
  // Event a: 50 invites in the 24 hours after its reel. b and c, the same window: 12 and 8, median 10.
  // Event b: its reel at the same distance; b 12, against a 50 and c 8: median 29.
  const two = postEffects([reel("a", "2031-10-14T20:00:00-04:00"), reel("b", "2031-11-11T20:00:00-05:00")], events);
  is(two.ready, true, "two events with posts: measured");
  if (two.ready) {
    is(two.channels[0].posts, 2, "both reels count");
    near(two.channels[0].lift, ((50 - 10) + (12 - 29)) / 2, "the lift is the mean over the posts: (40 − 17) / 2");
    is(two.channels[0].sentence, "Reels: +12 invites in the next 24 hours on average, across 2 posts.", "the sentence");
  }
}

console.log(`insights: all checks passed (${checks} assertions against Halloween Night by hand)`);
