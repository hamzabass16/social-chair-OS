import { addDays, parseISO, format } from "date-fns";

import { houseDaysBefore } from "@/lib/timeline";

/*
 * How invites arrive, day by day from T−14 to T−0 in house time.
 *
 * **One function for every curve.** The forecast's input, the Analytics
 * history and the live overlay on an event all come from `arrivalCurve`, so a
 * live event and the events it is compared with can never be counted two
 * different ways. Pure; `npm run check:arrival` covers it.
 */

export const WINDOW = 14;

export type ArrivalRow = {
  guys: number;
  girls: number;
  submittedAt: Date | null;
  status: string;
  decidedAt: Date | null;
  paymentConfirmedAt: Date | null;
};

export type ArrivalPoint = {
  /** T−n. */
  daysBefore: number;
  /** Headcount submitted that day, and by the end of it. */
  invites: number;
  cumulative: number;
  /** Approved headcount, by the day of `approvalBasis`. */
  approved: number;
  approvedCumulative: number;
  /** Paid headcount, by the day payment was confirmed. */
  paid: number;
  paidCumulative: number;
};

/**
 * What the approved series is timed by. Historically the app knows when
 * approved guests *submitted*, not when they were approved; a guest triaged in
 * the app carries the real decision time.
 */
export type ApprovalBasis = "submitted" | "decided" | "mixed" | null;

export type ArrivalCurve = {
  points: ArrivalPoint[];
  /** Everything submitted by T−0, including before T−14 and after doors. */
  finalInvites: number;
  /** Every guest's headcount, with or without a submission time: the "so far" of a live list. */
  total: number;
  finalApproved: number;
  approvalBasis: ApprovalBasis;
  /** Payment times are known for at least one guest. */
  paidKnown: boolean;
  /** Rows with a submission time; the curve is only as good as these. */
  timed: number;
};

const headcount = (row: ArrivalRow) => row.guys + row.girls;

/** T−n for an instant, clamped: before T−14 counts at T−14's start, after doors at T−0. */
function dayOf(eventDate: string, at: Date) {
  return Math.max(0, houseDaysBefore(eventDate, at));
}

/**
 * The curve for one event. `upTo` stops it at a day (today, for a live event),
 * so a live curve never draws days that have not happened.
 */
export function arrivalCurve(rows: ArrivalRow[], eventDate: string, upTo = 0): ArrivalCurve {
  const days = (at: Date | null) => (at ? dayOf(eventDate, at) : null);
  const bucket = () => new Map<number, number>();
  const invites = bucket();
  const approved = bucket();
  const paid = bucket();
  let decided = 0;
  let submittedOnly = 0;

  const add = (map: Map<number, number>, day: number | null, n: number) => {
    if (day === null) return;
    // Earlier than the window: part of where the window starts, not a day in it.
    const key = Math.min(day, WINDOW + 1);
    map.set(key, (map.get(key) ?? 0) + n);
  };

  let timed = 0;
  for (const row of rows) {
    const n = headcount(row);
    const submitted = days(row.submittedAt);
    if (submitted !== null) timed++;
    add(invites, submitted, n);
    if (row.status === "APPROVED") {
      if (row.decidedAt) {
        decided++;
        add(approved, days(row.decidedAt), n);
      } else {
        submittedOnly++;
        add(approved, submitted, n);
      }
    }
    add(paid, days(row.paymentConfirmedAt), n);
  }

  const points: ArrivalPoint[] = [];
  let c = { invites: invites.get(WINDOW + 1) ?? 0, approved: approved.get(WINDOW + 1) ?? 0, paid: paid.get(WINDOW + 1) ?? 0 };
  for (let day = WINDOW; day >= upTo; day--) {
    const today = { invites: invites.get(day) ?? 0, approved: approved.get(day) ?? 0, paid: paid.get(day) ?? 0 };
    c = { invites: c.invites + today.invites, approved: c.approved + today.approved, paid: c.paid + today.paid };
    points.push({
      daysBefore: day,
      invites: today.invites,
      cumulative: c.invites,
      approved: today.approved,
      approvedCumulative: c.approved,
      paid: today.paid,
      paidCumulative: c.paid,
    });
  }

  const sum = (map: Map<number, number>) => [...map.values()].reduce((a, b) => a + b, 0);
  return {
    points,
    finalInvites: sum(invites),
    total: rows.reduce((all, row) => all + headcount(row), 0),
    finalApproved: sum(approved),
    approvalBasis: decided + submittedOnly === 0 ? null : decided === 0 ? "submitted" : submittedOnly === 0 ? "decided" : "mixed",
    paidKnown: sum(paid) > 0,
    timed,
  };
}

/** Share of the final total by each day: what makes events of different sizes comparable. */
export function fractions(curve: ArrivalCurve): Map<number, number> {
  const out = new Map<number, number>();
  if (curve.finalInvites === 0) return out;
  for (const point of curve.points) out.set(point.daysBefore, point.cumulative / curve.finalInvites);
  return out;
}

export function median(values: number[]) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** The median share of the final total at each day, across past curves. */
export function medianFractions(curves: ArrivalCurve[]) {
  const all = curves.map(fractions).filter((map) => map.size > 0);
  const out: { daysBefore: number; median: number; min: number; max: number }[] = [];
  for (let day = WINDOW; day >= 0; day--) {
    const values = all.map((map) => map.get(day)).filter((v): v is number => v !== undefined);
    if (values.length === 0) continue;
    out.push({ daysBefore: day, median: median(values)!, min: Math.min(...values), max: Math.max(...values) });
  }
  return out;
}

/** The runway's own day for the ticket form going live, else the type's default. */
export const INVITES_OPEN_DEFAULT = { PARTY: 7, DARTY: 5 } as const;

export function invitesOpenOn(event: { date: string; type: "PARTY" | "DARTY" }, formLiveOffset: number | null) {
  const before = formLiveOffset !== null ? -formLiveOffset : INVITES_OPEN_DEFAULT[event.type];
  return format(addDays(parseISO(event.date), -before), "yyyy-MM-dd");
}


/**
 * The projection: what has arrived so far, over the share of the final total
 * past events had by this day. The range is what the sample spans.
 */
export function project(history: ArrivalCurve[], soFar: number, daysOut: number | null) {
  const point = daysOut !== null && daysOut <= WINDOW ? medianFractions(history).find((entry) => entry.daysBefore === daysOut) : undefined;
  if (!point || point.median <= 0 || soFar <= 0) return null;
  return {
    fraction: point.median,
    projected: Math.round(soFar / point.median),
    low: point.max > 0 ? Math.round(soFar / point.max) : null,
    high: point.min > 0 ? Math.round(soFar / point.min) : null,
  };
}

export type Measure = "invites" | "approved" | "paid";

/** One curve as a chart series: cumulative and daily, T−14 first. */
export function seriesOf(curve: ArrivalCurve, measure: Measure) {
  const pick = {
    invites: (p: ArrivalPoint) => [p.cumulative, p.invites],
    approved: (p: ArrivalPoint) => [p.approvedCumulative, p.approved],
    paid: (p: ArrivalPoint) => [p.paidCumulative, p.paid],
  }[measure];
  return {
    cumulative: curve.points.map((p) => pick(p)[0]),
    daily: curve.points.map((p) => pick(p)[1]),
    final: { invites: curve.finalInvites, approved: curve.finalApproved, paid: curve.points.at(-1)?.paidCumulative ?? 0 }[measure],
  };
}

/**
 * The forecast range from today to doors, in headcount. Today it is what has
 * arrived; at T−0 it is the projected range; between, it follows the median
 * share of the final total past events had by each day.
 */
/**
 * What a live list had when today began: the arrivals through yesterday, plus
 * guests with no submission time. The median shares are end-of-day, so a
 * count taken mid-day would always project low; null before a full day has run.
 */
export function settledSoFar(curve: ArrivalCurve, daysOut: number) {
  const yesterday = curve.points.find((point) => point.daysBefore === daysOut + 1);
  return yesterday ? yesterday.cumulative + (curve.total - curve.finalInvites) : null;
}

export function forecastBand(history: ArrivalCurve[], soFar: number, daysOut: number, low: number, high: number) {
  const bands = medianFractions(history);
  const at = (day: number) => bands.find((b) => b.daysBefore === day)?.median;
  // Where the projection stands: the start of today, as the projection is made.
  const today = at(daysOut + 1) ?? 0;
  const out: { daysBefore: number; low: number; high: number }[] = [];
  for (let day = daysOut; day >= 0; day--) {
    const share = today >= 1 ? 1 : Math.max(0, Math.min(1, ((at(day) ?? 1) - today) / (1 - today)));
    out.push({ daysBefore: day, low: soFar + (low - soFar) * share, high: soFar + (high - soFar) * share });
  }
  return out;
}

/** "At T−4, Halloween Night has 120 invites. Past events had a median of 38% of their final total by this point." */
export function liveSentence(name: string, soFar: number, daysOut: number | null, history: ArrivalCurve[]) {
  if (daysOut === null || daysOut > WINDOW) return null;
  const share = medianFractions(history).find((b) => b.daysBefore === daysOut + 1)?.median;
  const lead = `At T−${daysOut}, ${name} has ${soFar.toLocaleString()} ${soFar === 1 ? "invite" : "invites"}.`;
  if (history.length === 0) return `${lead} No past event to compare with yet.`;
  if (share === undefined) return `${lead} The comparison starts tomorrow, once a full day has run.`;
  return `${lead} Past events had a median of ${Math.round(share * 100)}% of their final total by the start of T−${daysOut}.`;
}
