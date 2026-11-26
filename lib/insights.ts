import { arrivalCurve, median, WINDOW, type ArrivalRow } from "@/lib/arrival";
import { houseDaysBefore, houseTime } from "@/lib/timeline";

/*
 * What the arrival history supports, computed. Each figure carries its sample
 * size and the events it covers, and every sentence says what it is inferred
 * from. Pure; `npm run check:insights` checks it against a real past event by
 * hand.
 *
 * **When guests submitted is not what made them submit.** Nothing here is
 * measured from post performance; the post log (`lib/posts.ts`) is how that
 * starts to be known.
 */

export type InsightEvent = { id: string; name: string; date: string; approvalReliable: boolean; rows: ArrivalRow[] };

type Covered = { n: number; events: string[] };

/** A day counts as the start of the steep rise once it brings a tenth of the final total. */
export const STEEP_SHARE = 0.1;
/** The peak window's width, in hours. */
export const PEAK_HOURS = 4;

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function hourLabel(hour: number) {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return "midnight";
  if (h === 12) return "noon";
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

export type Timing = Covered & {
  byT7: number;
  byT3: number;
  byT1: number;
  /** Share arriving on T−1 and T−0. */
  final48: number;
  peakDay: { daysBefore: number; share: number };
  /** The first day that brings at least STEEP_SHARE of the final total, by the median event. */
  steepFrom: number | null;
  /** Median daily share, T−14 first. */
  dailyShare: number[];
};

export function timing(events: InsightEvent[]): Timing | null {
  const curves = events.map((event) => ({ name: event.name, curve: arrivalCurve(event.rows, event.date) })).filter((entry) => entry.curve.finalInvites > 0);
  if (curves.length === 0) return null;
  const shareBy = (day: number) => median(curves.map(({ curve }) => curve.points.find((p) => p.daysBefore === day)!.cumulative / curve.finalInvites))!;
  const dailyShare = Array.from({ length: WINDOW + 1 }, (_, i) => median(curves.map(({ curve }) => curve.points[i].invites / curve.finalInvites))!);
  let peak = 0;
  dailyShare.forEach((share, i) => {
    if (share > dailyShare[peak]) peak = i;
  });
  const steep = dailyShare.findIndex((share) => share >= STEEP_SHARE);
  return {
    n: curves.length,
    events: curves.map((entry) => entry.name),
    byT7: shareBy(7),
    byT3: shareBy(3),
    byT1: shareBy(1),
    final48: 1 - shareBy(2),
    peakDay: { daysBefore: WINDOW - peak, share: dailyShare[peak] },
    steepFrom: steep === -1 ? null : WINDOW - steep,
    dailyShare,
  };
}

export type Clock = Covered & {
  submissions: number;
  /** Share of submissions by hour of day, 0 to 23, house time. */
  byHour: number[];
  /** Monday first. */
  byWeekday: { day: string; share: number }[];
  peakWindow: { from: number; to: number; share: number };
};

export function clock(events: InsightEvent[]): Clock | null {
  const byHour = Array(24).fill(0);
  const byWeekday = Array(7).fill(0);
  let submissions = 0;
  const covered: string[] = [];
  for (const event of events) {
    const timed = event.rows.filter((row) => row.submittedAt);
    if (timed.length === 0) continue;
    covered.push(event.name);
    for (const row of timed) {
      byHour[Number(houseTime(row.submittedAt!, "H"))]++;
      byWeekday[Number(houseTime(row.submittedAt!, "i")) - 1]++;
      submissions++;
    }
  }
  if (submissions === 0) return null;
  let best = { from: 0, share: -1 };
  for (let from = 0; from < 24; from++) {
    let count = 0;
    for (let k = 0; k < PEAK_HOURS; k++) count += byHour[(from + k) % 24];
    if (count > best.share) best = { from, share: count };
  }
  return {
    n: covered.length,
    events: covered,
    submissions,
    byHour: byHour.map((count) => count / submissions),
    byWeekday: byWeekday.map((count, i) => ({ day: WEEKDAYS[i], share: count / submissions })),
    peakWindow: { from: best.from, to: (best.from + PEAK_HOURS) % 24, share: best.share / submissions },
  };
}

export const CONVERSION_BUCKETS = [
  { label: "T−7 or earlier", from: Infinity, to: 7 },
  { label: "T−6 to T−4", from: 6, to: 4 },
  { label: "T−3 to T−2", from: 3, to: 2 },
  { label: "T−1", from: 1, to: 1 },
  { label: "T−0", from: 0, to: 0 },
] as const;

export type Conversion = Covered & {
  buckets: { label: string; submitted: number; approved: number; rate: number | null }[];
  /** Approval of guests who submitted in the final 48 hours, against everyone earlier. */
  late: { rate: number | null; earlier: number | null };
  /** A sentence when last-minute submitters convert worse by at least five points. */
  finding: string | null;
};

/** Approval rate by when guests submitted, over headcount. Reliable approval data only. */
export function conversion(events: InsightEvent[]): Conversion | null {
  const reliable = events.filter((event) => event.approvalReliable && event.rows.some((row) => row.submittedAt));
  if (reliable.length === 0) return null;
  const buckets = CONVERSION_BUCKETS.map((bucket) => ({ label: bucket.label, submitted: 0, approved: 0, rate: null as number | null }));
  let late = { submitted: 0, approved: 0 };
  let early = { submitted: 0, approved: 0 };
  for (const event of reliable) {
    for (const row of event.rows) {
      if (!row.submittedAt) continue;
      const day = Math.max(0, houseDaysBefore(event.date, row.submittedAt));
      const index = CONVERSION_BUCKETS.findIndex((bucket) => day <= bucket.from && day >= bucket.to);
      const n = row.guys + row.girls;
      const yes = row.status === "APPROVED" ? n : 0;
      buckets[index].submitted += n;
      buckets[index].approved += yes;
      if (day <= 1) late = { submitted: late.submitted + n, approved: late.approved + yes };
      else early = { submitted: early.submitted + n, approved: early.approved + yes };
    }
  }
  for (const bucket of buckets) bucket.rate = bucket.submitted ? bucket.approved / bucket.submitted : null;
  const lateRate = late.submitted ? late.approved / late.submitted : null;
  const earlyRate = early.submitted ? early.approved / early.submitted : null;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const finding =
    lateRate !== null && earlyRate !== null && earlyRate - lateRate >= 0.05
      ? `Guests who submit in the final 48 hours are approved at ${pct(lateRate)}, against ${pct(earlyRate)} for everyone earlier: payment reminders matter most in the last two days.`
      : lateRate !== null && earlyRate !== null
        ? `Last-minute submitters are approved at ${pct(lateRate)}, against ${pct(earlyRate)} earlier: no meaningful gap.`
        : null;
  return { n: reliable.length, events: reliable.map((event) => event.name), buckets, late: { rate: lateRate, earlier: earlyRate }, finding };
}

/** The one recommendation, phrased as what it is. */
export function recommendation(t: Timing | null, c: Clock | null) {
  if (!t || t.steepFrom === null || !c) return null;
  const postDay = Math.min(WINDOW, t.steepFrom + 1);
  return `Invites start rising steeply at T−${t.steepFrom} and peak between ${hourLabel(c.peakWindow.from)} and ${hourLabel(c.peakWindow.to)}, so a promotion posted on the evening of T−${postDay} lands just before the rise. This is inferred from when guests submitted, not measured from post performance.`;
}
