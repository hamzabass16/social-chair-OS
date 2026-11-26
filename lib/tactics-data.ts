import "server-only";

import { and, asc, desc, eq, inArray, lt } from "drizzle-orm";

import type { TacticView } from "@/components/app/tactics-section";
import { loadEventFigures, type EventFigures } from "@/lib/analytics";
import { seriesOf } from "@/lib/arrival";
import { attendanceNeedsAttention } from "@/lib/attendance";
import { loadPastArrivals } from "@/lib/arrival-data";
import { db } from "@/lib/db";
import { events, tactics } from "@/lib/db/schema";
import {
  describeTarget,
  readout,
  recordedAfterDoors,
  type Readout,
  type TacticBet,
  type TacticFigures,
  type TacticType,
  type Target,
  type TargetKind,
  type TargetMetric,
  type Verdict,
} from "@/lib/tactics";
import { fromHouseWallClock, houseDay, houseDaysBefore, houseTime } from "@/lib/timeline";

/**
 * The data behind a tactic's readout and the log. Every figure comes out of
 * `loadEventFigures`, the path the event page and Analytics use, so a tactic
 * can never read an event differently from the page beside it.
 */

/**
 * An event's figures as the readout needs them. Null stays null: revenue is
 * confirmed revenue, plus walk-in only where it is recorded, and says so; a
 * half-entered hand count or a disputed scanner figure is no attendance figure
 * at all here. Each figure keeps its own data-quality flag.
 */
export function figuresOf(f: EventFigures): TacticFigures {
  const revenue = f.revenue.value === null ? null : f.revenue.value + (f.walkInRevenue.value ?? 0);
  return {
    id: f.id,
    name: f.name,
    date: f.date,
    invites: f.invited.value,
    approved: f.approved.value,
    girls: f.girls.value,
    guys: f.guys.value,
    ratio: f.approvedRatio.value,
    revenue,
    revenuePartial: revenue !== null && f.walkInRevenue.value === null,
    attended: attendanceNeedsAttention(f.attendance) ? null : f.attended,
    freeEntries: f.freeEntries.value,
    flagged: {
      invites: f.invited.flagged,
      approved: f.approved.flagged,
      girls: f.girls.flagged,
      guys: f.guys.flagged,
      ratio: f.approvedRatio.flagged,
      revenue: f.revenue.flagged || f.walkInRevenue.flagged,
      freeEntries: f.freeEntries.flagged,
    },
  };
}

export function loadTacticsFor(eventId: string) {
  return db.query.tactics.findMany({
    where: eq(tactics.eventId, eventId),
    orderBy: [asc(tactics.createdAt)],
    with: {
      createdBy: { columns: { name: true, email: true } },
      decidedBy: { columns: { name: true, email: true } },
    },
  });
}

export type TacticRow = Awaited<ReturnType<typeof loadTacticsFor>>[number];

/**
 * What a tactic can be compared with: the completed events of the same type
 * before this one, newest first, plus any event an existing tactic already
 * compares with, so its baseline is always shown in full.
 */
export async function baselineCandidates(event: { id: string; date: string; type: "PARTY" | "DARTY" }, existingIds: string[] = []) {
  const columns = { id: true, name: true, date: true, type: true, status: true } as const;
  const sameType = await db.query.events.findMany({
    where: and(eq(events.status, "COMPLETE"), eq(events.type, event.type), lt(events.date, event.date)),
    orderBy: [desc(events.date)],
    columns,
    limit: 12,
  });
  const missing = [...new Set(existingIds)].filter((id) => !sameType.some((row) => row.id === id));
  const extra = missing.length > 0 ? await db.query.events.findMany({ where: inArray(events.id, missing), columns }) : [];
  return [...sameType, ...extra].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Figures for a set of events, each resolved as its page resolves them. */
export async function figuresFor(ids: string[]) {
  const out = new Map<string, TacticFigures>();
  const unique = [...new Set(ids)];
  if (unique.length === 0) return out;
  const rows = await db.query.events.findMany({ where: inArray(events.id, unique), with: { metrics: true } });
  for (const row of rows) out.set(row.id, figuresOf(await loadEventFigures(row)));
  return out;
}

export const betOf = (row: {
  type: TacticType;
  target: Target;
  cap: number | null;
  costPerUse: string | null;
  targetMetric: string;
  targetKind: string;
  targetValue: string;
}): TacticBet => ({
  type: row.type,
  target: row.target,
  cap: row.cap,
  costPerUse: row.costPerUse === null ? null : Number(row.costPerUse),
  targetMetric: row.targetMetric as TargetMetric,
  targetKind: row.targetKind as TargetKind,
  targetValue: Number(row.targetValue),
});

type EventForTactics = { id: string; name: string; date: string; type: "PARTY" | "DARTY"; doorsOpen: Date | null };

/**
 * The arrival curve of this event against its baseline events, with the
 * announcement marked, for the readout. Null before the party, or when this
 * event's import carries no submission times.
 */
async function chartFor(event: EventForTactics, baselineIds: string[], announcedOn: string | null) {
  const history = await loadPastArrivals();
  const own = history.find((entry) => entry.id === event.id);
  if (!own) return null;
  const series = (entry: (typeof history)[number]) => ({ id: entry.id, name: entry.name, date: entry.date, ...seriesOf(entry.curve, "invites") });
  const markers: { daysBefore: number; label: string }[] = [];
  if (announcedOn) {
    const [y, m, d] = announcedOn.split("-").map(Number);
    const daysBefore = houseDaysBefore(event.date, fromHouseWallClock(y, m, d, 12, 0));
    if (daysBefore >= 0 && daysBefore <= 14) markers.push({ daysBefore, label: "Announced" });
  }
  return { current: series(own), past: history.filter((entry) => baselineIds.includes(entry.id)).map(series), markers };
}

const who = (user: { name: string | null; email: string } | null) => user?.name ?? user?.email ?? null;

/** The event page's tactics, each with its readout once the party is over. */
export async function loadTacticViews(event: EventForTactics, rows: TacticRow[]): Promise<TacticView[]> {
  if (rows.length === 0) return [];
  const over = event.date < houseDay();
  const figures = over ? await figuresFor([event.id, ...rows.flatMap((row) => row.baselineEventIds)]) : new Map<string, TacticFigures>();
  const names = new Map((await db.query.events.findMany({ where: inArray(events.id, [...new Set(rows.flatMap((row) => row.baselineEventIds))].concat(event.id)), columns: { id: true, name: true } })).map((row) => [row.id, row.name]));
  const views: TacticView[] = [];
  for (const row of rows) {
    const own = figures.get(event.id);
    const baseline = row.baselineEventIds.map((id) => figures.get(id)).filter((entry): entry is TacticFigures => Boolean(entry));
    const result: Readout | null = over && own ? readout(betOf(row), own, baseline) : null;
    views.push({
      id: row.id,
      type: row.type,
      description: row.description,
      target: row.target,
      cap: row.cap,
      windowEndsAt: row.windowEndsAt ? row.windowEndsAt.toISOString() : null,
      announcedOn: row.announcedOn,
      announcedVia: row.announcedVia,
      costPerUse: row.costPerUse === null ? null : Number(row.costPerUse),
      hypothesis: row.hypothesis,
      targetMetric: row.targetMetric as TargetMetric,
      targetKind: row.targetKind as TargetKind,
      targetValue: Number(row.targetValue),
      targetSentence: describeTarget(betOf(row)),
      baselineEventIds: row.baselineEventIds,
      baselineNames: row.baselineEventIds.map((id) => names.get(id) ?? "an event since removed"),
      // A baseline event that no longer exists shrinks the mean; the readout says by how many.
      baselineUnreadable: over ? row.baselineEventIds.filter((id) => !figures.has(id)).length : 0,
      resultNotes: row.resultNotes,
      verdict: row.verdict as Verdict | null,
      verdictReason: row.verdictReason,
      decidedBy: who(row.decidedBy),
      decidedAt: row.decidedAt ? houseTime(row.decidedAt, "d MMM yyyy") : null,
      createdBy: who(row.createdBy),
      createdAt: houseTime(row.createdAt, "d MMM yyyy"),
      recordedAfterDoors: recordedAfterDoors(row.createdAt, event),
      readout: result,
      chart: over ? await chartFor(event, row.baselineEventIds, row.announcedOn) : null,
    });
  }
  return views;
}

export type LogRow = {
  id: string;
  eventId: string;
  eventName: string;
  eventDate: string;
  type: TacticType;
  description: string;
  hypothesis: string;
  targetMetric: TargetMetric;
  targetSentence: string;
  verdict: Verdict | null;
  verdictReason: string | null;
  recordedAfterDoors: boolean;
  /** Null before the party, or when the event's figures are not in yet. */
  readout: Readout | null;
  /** The lift on the tactic's own target metric, for the running record. */
  lift: number | null;
};

/** Every tactic ever run, newest event first, each read out against its baseline. */
export async function loadTacticsLog(): Promise<LogRow[]> {
  const rows = await db.query.tactics.findMany({
    with: { event: { columns: { id: true, name: true, date: true, type: true, doorsOpen: true } } },
    orderBy: [desc(tactics.createdAt)],
  });
  if (rows.length === 0) return [];
  const today = houseDay();
  const over = rows.filter((row) => row.event.date < today);
  const figures = await figuresFor(over.flatMap((row) => [row.eventId, ...row.baselineEventIds]));
  return rows
    .map((row) => {
      const own = figures.get(row.eventId);
      const result = row.event.date < today && own ? readout(betOf(row), own, row.baselineEventIds.map((id) => figures.get(id)).filter((entry): entry is TacticFigures => Boolean(entry))) : null;
      const bet = betOf(row);
      const targeted = result?.comparisons.find((comparison) => comparison.key === bet.targetMetric) ?? null;
      return {
        id: row.id,
        eventId: row.eventId,
        eventName: row.event.name,
        eventDate: row.event.date,
        type: row.type,
        description: row.description,
        hypothesis: row.hypothesis,
        targetMetric: bet.targetMetric,
        targetSentence: describeTarget(bet),
        verdict: row.verdict as Verdict | null,
        verdictReason: row.verdictReason,
        recordedAfterDoors: recordedAfterDoors(row.createdAt, row.event),
        readout: result,
        lift: targeted?.lift ?? null,
      };
    })
    .sort((a, b) => (a.eventDate < b.eventDate ? 1 : a.eventDate > b.eventDate ? -1 : 0));
}
