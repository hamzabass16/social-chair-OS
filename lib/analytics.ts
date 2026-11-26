import "server-only";

import { asc, eq } from "drizzle-orm";

import { attendance, attendanceNeedsAttention, checkedInHeadcount } from "@/lib/attendance";
import { db } from "@/lib/db";
import { events, externalAccounts } from "@/lib/db/schema";
import type { MetricKey } from "@/lib/db/schema";
import { loadMetricOverrides, resolveMetrics } from "@/lib/event-metrics";
import { loadGuests, toMetricsRow } from "@/lib/guests";
import { computeMetrics, inviterKey } from "@/lib/ingest/metrics";
import { loadTriageThroughput, loadUnpaid } from "@/lib/triage";

/**
 * SPEC module 8. Every figure comes out of the same path the event page uses —
 * `loadGuests` → `computeMetrics` → `resolveMetrics` — so the two can never
 * disagree about an event, and a manual correction or a data-quality flag
 * reaches analytics without a second implementation.
 *
 * **Flagged figures are never summed, and every aggregate names its basis.**
 * Masquerade's approval column is a copy of Halloween Night's (SPEC section 12). Anything
 * derived from an approval decision — approved, paid, revenue, pending, the
 * approved ratio, automation — is unreliable for Masquerade, and a term figure
 * that blended it in would present a duplicated export as a result.
 */

/**
 * The chapter's own account invites like a brother and is not one. Its handle
 * is the Instagram account's profile link in Settings → Accounts, so a change
 * of handle is a settings change; with no profile link, nothing is left out.
 */
export function chapterHandle(url: string | null | undefined) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (!/(^|\.)instagram\.com$/.test(parsed.hostname)) return null;
    const handle = parsed.pathname.split("/").filter(Boolean)[0]?.toLowerCase() ?? null;
    return handle && handle !== "accounts" ? handle : null;
  } catch {
    return null;
  }
}

export type AnalyticsScope = { kind: "TERM"; termId: string | null } | { kind: "ALL" };

export type EventRow = typeof events.$inferSelect & {
  metrics: Parameters<typeof resolveMetrics>[0]["stored"];
};

/**
 * One event's figures, resolved exactly as the event page resolves them. The
 * shared core: Analytics adds the operational extras on top, and the Beverage
 * page's guest default reads approved figures and their flags from here, so
 * neither can drift from the event page.
 */
export async function resolveEvent(event: EventRow) {
  const guests = await loadGuests(event.id);
  const rows = guests.map(toMetricsRow);
  const computed = rows.length > 0 ? computeMetrics(rows) : null;
  const resolved = resolveMetrics({
    computed,
    stored: event.metrics,
    overrides: await loadMetricOverrides(event.id),
  });
  const metric = (key: MetricKey) => {
    const at = resolved.byKey[key];
    return { value: at?.value ?? null, flagged: at?.flagged ?? false };
  };
  return { guests, rows, computed, metric };
}

/** Completed events, oldest first, with their stored metrics. */
export function loadCompleteEvents() {
  return db.query.events.findMany({
    where: eq(events.status, "COMPLETE"),
    orderBy: [asc(events.date)],
    with: { metrics: true },
  });
}

export async function loadEventFigures(event: EventRow) {
  const { guests, rows, computed, metric } = await resolveEvent(event);

  const approved = metric("approvedGuests");
  const people = (row: (typeof guests)[number]) => row.guys + row.girls;

  /*
   * Paid. The historical exports carry one code for approval and payment
   * together, so before this app "approved" and "paid" cannot be told apart —
   * and paid inherits the approval column's flag wherever that is corrupted.
   */
  const paid = {
    value: guests.filter((g) => g.paymentConfirmed).reduce((n, g) => n + people(g), 0),
    flagged: approved.flagged,
  };

  // Attendance: the scanner's check-ins where any row has one, else the door
  // clicker's counts a chair entered. Until either exists there is no figure at
  // all, which is different from a figure of zero. `lib/attendance.ts` is the
  // one rule, shared with the event page.
  const attendanceOf = attendance(checkedInHeadcount(guests), {
    doorGirls: metric("doorGirls").value,
    doorGuys: metric("doorGuys").value,
    sororityGirls: metric("sororityGirls").value,
  });
  const attended = attendanceOf.value;

  const [unpaid, throughput] = await Promise.all([
    rows.length > 0 ? loadUnpaid(event.id) : null,
    loadTriageThroughput(event.id, event.date),
  ]);

  // Who each inviter string belongs to, so an inactive brother can be marked
  // and the term view can leave him out, per the cohort rule.
  const brotherOf = new Map<string, string>();
  for (const g of guests) {
    if (g.invitedBy && g.inviterBrotherId) brotherOf.set(inviterKey(g.invitedBy), g.inviterBrotherId);
  }

  return {
    id: event.id,
    termId: event.termId,
    name: event.name,
    date: event.date,
    submissions: rows.length,
    invited: metric("totalInvites"),
    approved,
    paid,
    attended,
    attendance: attendanceOf,
    doorGirls: metric("doorGirls"),
    doorGuys: metric("doorGuys"),
    sororityGirls: metric("sororityGirls"),
    freeEntries: metric("freeEntries"),
    revenue: metric("approvedRevenue"),
    approvalRate: metric("approvalRate"),
    /** Over every submission — reliable for all four, since it is not a decision. */
    submittedRatio: computed?.submittedRatio ?? null,
    approvedRatio: metric("ratio"),
    automationRate: metric("automationRate"),
    decisionCoverage: computed?.decisionCoverage ?? null,
    owed: unpaid ? { value: unpaid.owed, flagged: approved.flagged } : null,
    unpaidGuests: unpaid ? { value: unpaid.guests, flagged: approved.flagged } : null,
    submittedRevenue: metric("submittedRevenue"),
    walkInRevenue: metric("walkInRevenue"),
    girls: metric("girls"),
    guys: metric("guys"),
    expenses: metric("totalExpenses"),
    floors: event.floors,
    throughput,
    inviters: computed?.inviters ?? [],
    brotherOf,
  };
}

export type EventFigures = Awaited<ReturnType<typeof loadEventFigures>>;

export async function loadAnalytics(scope: AnalyticsScope) {
  const [complete, roster, instagram] = await Promise.all([
    loadCompleteEvents(),
    db.query.brothers.findMany({ columns: { id: true, active: true } }),
    db.query.externalAccounts.findFirst({ where: eq(externalAccounts.seedKey, "instagram"), columns: { url: true } }),
  ]);
  const chapter = chapterHandle(instagram?.url);

  const inScope = complete.filter(
    (event) => scope.kind === "ALL" || event.termId === scope.termId,
  );
  const figures = await Promise.all(inScope.map(loadEventFigures));

  /*
   * The funnel is taken over one set of events at every stage — those whose
   * approval figures are clean. Mixing bases would draw a drop between stages
   * that is really just fewer events.
   */
  const clean = figures.filter((e) => !e.approved.flagged && e.invited.value !== null);
  const sum = (pick: (e: EventFigures) => number | null) =>
    clean.reduce((n, e) => n + (pick(e) ?? 0), 0);
  /*
   * Attendance, over the clean events that have a whole figure: a hand count
   * still missing one of its counts, or a scanner figure the hand count
   * disputes, is left out and counted so the page can say so — the same rule
   * as a flagged figure, never summed. No whole figure means no total, so a
   * flagged event's count can never make the funnel read "0 attended". A hand
   * count and the scanner's figure are both attendance, but the page says how
   * many events were counted by hand rather than letting them blend.
   */
  const withAttendance = clean.filter((e) => e.attended !== null);
  const attendedBasis = withAttendance.filter((e) => !attendanceNeedsAttention(e.attendance));

  const funnel = {
    events: clean,
    submitted: sum((e) => e.invited.value),
    approved: sum((e) => e.approved.value),
    paid: sum((e) => e.paid.value),
    attended: attendedBasis.length > 0 ? attendedBasis.reduce((n, e) => n + (e.attended ?? 0), 0) : null,
    /** The events behind the attended total, by name, and how many were counted by hand. */
    attendedEvents: attendedBasis.map((e) => e.name),
    attendedByHand: attendedBasis.filter((e) => e.attendance.source === "DOOR").length,
    /** Clean events with an attendance figure the total leaves out: a count still missing, or a disputed scanner figure. */
    attendedIncomplete: withAttendance.length - attendedBasis.length,
    revenue: sum((e) => e.revenue.value),
    owed: sum((e) => e.owed?.value ?? 0),
  };

  // Pooled, not a mean of rates: a small darty must not weigh like a big party.
  const approvalRate = funnel.submitted > 0 ? funnel.approved / funnel.submitted : null;

  /*
   * The leaderboard. Invites count from every event — the flag leaves
   * submissions alone — but revenue only from events whose revenue is clean.
   * Cohort rule as for scores: the term view leaves inactive brothers out; All
   * Time keeps them, marked.
   */
  const active = new Map(roster.map((b) => [b.id, b.active]));
  const board = new Map<
    string,
    { spellings: Map<string, number>; invites: number; revenue: number; brotherId: string | null }
  >();
  for (const event of figures) {
    for (const row of event.inviters) {
      const key = inviterKey(row.name);
      const entry = board.get(key) ?? {
        spellings: new Map<string, number>(),
        invites: 0,
        revenue: 0,
        brotherId: null,
      };
      entry.spellings.set(row.name, (entry.spellings.get(row.name) ?? 0) + row.invites);
      entry.invites += row.invites;
      if (!event.revenue.flagged) entry.revenue += row.revenue;
      entry.brotherId ??= event.brotherOf.get(key) ?? null;
      board.set(key, entry);
    }
  }
  const leaderboard = [...board.entries()]
    .map(([key, entry]) => ({
      name: [...entry.spellings.entries()].sort((a, b) => b[1] - a[1])[0][0],
      invites: entry.invites,
      revenue: entry.revenue,
      chapterAccount: chapter !== null && key.includes(chapter),
      inactive: entry.brotherId !== null && active.get(entry.brotherId) === false,
    }))
    .filter((row) => scope.kind === "ALL" || !row.inactive)
    .sort((a, b) => b.invites - a.invites || b.revenue - a.revenue);

  return {
    events: figures,
    flagged: figures.filter((e) => e.approved.flagged).map((e) => e.name),
    funnel,
    approvalRate,
    leaderboard,
    revenueEvents: figures.filter((e) => !e.revenue.flagged).length,
    // False when the Instagram link in Settings → Accounts is not a profile: the leaderboard then says so.
    chapterSeparated: chapter !== null,
  };
}

export type Analytics = Awaited<ReturnType<typeof loadAnalytics>>;
