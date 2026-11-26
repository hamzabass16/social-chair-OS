import "server-only";

import { and, asc, count, eq, inArray } from "drizzle-orm";
import { cache } from "react";

import { phaseFor } from "@/lib/dashboard-phase";
import { db } from "@/lib/db";
import { events, guests, stockMovements, tasks } from "@/lib/db/schema";
import { loadTermContext } from "@/lib/terms";
import { houseDay, houseDaysUntil } from "@/lib/timeline";

/*
 * The Dashboard answers one question: what do I need to know about the next
 * party right now? Every card reads from here, and each card streams in its own
 * Suspense boundary — so the shared loaders are wrapped in `cache()`, and five
 * cards asking for the same context cost one query, not five.
 *
 * Always the **active** term. The sidebar may be looking at last year; "right
 * now" is never last year.
 */

export const loadDashboard = cache(async () => {
  const { activeTerm } = await loadTermContext();
  const today = houseDay();
  const termEvents = activeTerm
    ? await db.query.events.findMany({
        where: eq(events.termId, activeTerm.id),
        orderBy: [asc(events.date)],
        with: { metrics: true },
      })
    : [];

  const next = termEvents.find((event) => event.date >= today) ?? null;
  const past = termEvents.filter((event) => event.date < today);
  const daysUntil = next ? houseDaysUntil(next.date) : null;

  return {
    term: activeTerm,
    today,
    next,
    /** The event just gone, for the after-event card. */
    recent: past.at(-1) ?? null,
    past,
    daysUntil,
    phase: phaseFor(daysUntil),
  };
});

/**
 * Tasks on the runway: every event from yesterday (its T+1) to fourteen days
 * out, since two parties' runways can overlap. Older events' leftovers are the
 * after-event card's business, not an overdue list that never empties.
 */
export const loadRunwayTasks = cache(async () => {
  const { term, today } = await loadDashboard();
  if (!term) return [];
  const termEvents = await db.query.events.findMany({
    where: eq(events.termId, term.id),
    columns: { id: true, name: true, date: true },
  });
  const onRunway = termEvents.filter((event) => {
    const days = houseDaysUntil(event.date);
    return days >= -1 && days <= 14;
  });
  if (onRunway.length === 0) return [];

  const rows = await db.query.tasks.findMany({
    where: inArray(tasks.eventId, onRunway.map((event) => event.id)),
    orderBy: [asc(tasks.dayOffset), asc(tasks.sortOrder)],
    with: { owner: { columns: { name: true } } },
  });
  return rows.map((task) => {
    const event = onRunway.find((candidate) => candidate.id === task.eventId)!;
    const todayOffset = -houseDaysUntil(event.date);
    return {
      ...task,
      event,
      todayOffset,
      due: !task.done && task.dayOffset === todayOffset,
      overdue: !task.done && task.dayOffset < todayOffset,
      today,
    };
  });
});

export type RunwayTask = Awaited<ReturnType<typeof loadRunwayTasks>>[number];

/**
 * Past events of this term whose results never came in: no guest rows and no
 * figures recorded from the sheet.
 */
export const loadUnimported = cache(async () => {
  const { past } = await loadDashboard();
  if (past.length === 0) return [];
  const withGuests = await db
    .select({ eventId: guests.eventId, rows: count() })
    .from(guests)
    .where(inArray(guests.eventId, past.map((event) => event.id)))
    .groupBy(guests.eventId);
  const has = new Set(withGuests.filter((row) => row.rows > 0).map((row) => row.eventId));
  return past.filter((event) => !has.has(event.id) && !event.metrics);
});

/** One event's tasks, for whether its rentals are reserved. */
export const loadEventTasks = cache((eventId: string) =>
  db.query.tasks.findMany({
    where: eq(tasks.eventId, eventId),
    columns: { dayOffset: true, done: true, isHardDeadline: true, link: true },
  }),
);

/** Whether the leftover count after an event has been recorded. */
export async function leftoverCounted(eventId: string) {
  const row = await db.query.stockMovements.findFirst({
    where: and(eq(stockMovements.eventId, eventId), eq(stockMovements.kind, "COUNT")),
    columns: { id: true },
  });
  return Boolean(row);
}
