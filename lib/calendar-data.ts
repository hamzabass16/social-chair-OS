import "server-only";

import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { cache } from "react";

import { calendarFrom, toSlot } from "@/lib/annual-calendar";
import { loadEventFigures } from "@/lib/analytics";
import {
  bandOf,
  holidayOrderNote,
  monthGrid,
  resolveExpected,
  runwayStart,
  type Expected,
} from "@/lib/calendar";
import { db } from "@/lib/db";
import { brothers, events, taskTemplates, tasks, termPlans, terms } from "@/lib/db/schema";
import { bulkSpiritWindowClosed } from "@/lib/event-planning";
import { standardFor } from "@/lib/sync";
import { houseDay } from "@/lib/timeline";

/*
 * The calendar's data. `loadExpected` is the one resolver call the calendar,
 * the Next party card and the alerts share — cached, so every card on the
 * page reads the same answer from one query. `loadCalendarMonth` then fetches
 * only what the visible weeks need: their tasks, and past events' figures from
 * the loader Analytics uses.
 */

/**
 * The Annual Party Calendar the app applies: its standard, kept in sync with
 * the Manual's table by the sync engine. The seed stands in only while the
 * standard is empty and the Manual cannot be read.
 */
export const loadAnnualCalendar = cache(async () => {
  const items = await standardFor("calendar");
  const slots = items.flatMap((item) => {
    const slot = toSlot(String(item.fields.when ?? ""), String(item.fields.event ?? ""), String(item.fields.theme ?? ""), String(item.fields.purpose ?? ""));
    return slot ? [slot] : [];
  });
  return slots.length ? { slots, fromManual: true } : calendarFrom(null);
});

export const loadExpected = cache(async () => {
  const [allTerms, allEvents, calendar] = await Promise.all([
    db.query.terms.findMany({ orderBy: [desc(terms.startsOn)] }),
    db.query.events.findMany({ orderBy: [asc(events.date)] }),
    loadAnnualCalendar(),
  ]);
  const active = allTerms.find((term) => term.isActive) ?? allTerms[0] ?? null;
  const previous = active ? (allTerms.find((term) => term.startsOn < active.startsOn) ?? null) : null;
  const plan = active ? await db.query.termPlans.findFirst({ where: eq(termPlans.termId, active.id) }) : undefined;
  const today = houseDay();

  const { items, undated } = resolveExpected({
    events: allEvents.map((event) => ({
      id: event.id,
      name: event.name,
      theme: event.theme,
      date: event.date,
      type: event.type,
      floors: event.floors,
      status: event.status,
      termId: event.termId,
    })),
    previousTermId: previous?.id ?? null,
    plan: (plan?.calendar ?? []).map((row) => ({
      slot: row.slot,
      theme: row.theme || null,
      date: row.date,
      type: row.type,
      floors: row.floors,
      eventId: row.eventId,
    })),
    today,
    slots: calendar.slots,
  });
  const termOf = new Map(allEvents.map((event) => [event.id, event.termId]));
  return { items, undated, today, activeTermId: active?.id ?? null, termOf };
});

/** What a not-yet-created party needs to say: when to start, and whether the case is still an option. */
export function planningFor(item: Expected) {
  return {
    planningStarts: bandOf(item).start,
    windowClosed: bulkSpiritWindowClosed(item.date, item.type),
    holidayOrder: holidayOrderNote(item),
  };
}

/** "/events/new" filled in from a slot or a ghost. */
export function createHref(item: Pick<Expected, "name" | "theme" | "date" | "floors" | "type">) {
  const query = new URLSearchParams({ name: item.name, date: item.date, floors: item.floors, type: item.type });
  if (item.theme) query.set("theme", item.theme);
  return `/events/new?${query}`;
}

/** Template tasks per offset, for the reference runway of an event imported without tasks. */
async function templateDays(type: "PARTY" | "DARTY") {
  const days = new Map<number, { count: number; hard: number }>();
  const rows = await db.query.taskTemplates.findMany({ where: and(eq(taskTemplates.appliesTo, type), isNull(taskTemplates.retiredAt)) });
  for (const row of rows) {
    const day = days.get(row.dayOffset) ?? { count: 0, hard: 0 };
    day.count++;
    if (row.isHardDeadline) day.hard++;
    days.set(row.dayOffset, day);
  }
  return Object.fromEntries(days);
}

export async function loadCalendarMonth(month: string) {
  const { items, today, activeTermId, termOf } = await loadExpected();
  const weeks = monthGrid(month);
  const from = weeks[0][0];
  const to = weeks.at(-1)![6];

  const visible = items.filter((item) => {
    const band = bandOf(item);
    return band.start <= to && band.end >= from;
  });
  const eventIds = visible.flatMap((item) => (item.eventId ? [item.eventId] : []));
  // Figures for past events on screen, and for the events the ghosts repeat.
  const figureIds = [
    ...visible.flatMap((item) => (item.kind === "past" && item.eventId ? [item.eventId] : [])),
    ...visible.flatMap((item) => (item.lastYear ? [item.lastYear.id] : [])),
  ];

  const [taskRows, figureEvents, roster, partyDays, dartyDays] = await Promise.all([
    eventIds.length
      ? db.query.tasks.findMany({
          where: inArray(tasks.eventId, eventIds),
          orderBy: [asc(tasks.dayOffset), asc(tasks.sortOrder)],
          with: { owner: { columns: { name: true } } },
        })
      : Promise.resolve([]),
    figureIds.length
      ? db.query.events.findMany({ where: inArray(events.id, figureIds), with: { metrics: true } })
      : Promise.resolve([]),
    // For assigning an owner from the day popup's task editor.
    db.query.brothers.findMany({ where: eq(brothers.active, true), columns: { id: true, name: true }, orderBy: [asc(brothers.name)] }),
    templateDays("PARTY"),
    templateDays("DARTY"),
  ]);
  const figures = new Map(
    await Promise.all(
      figureEvents.map(async (event) => {
        const f = await loadEventFigures(event);
        const cell = (m: { value: number | null; flagged: boolean }) => ({ value: m.value, flagged: m.flagged });
        return [
          event.id,
          { invited: cell(f.invited), approved: cell(f.approved), revenue: cell(f.revenue), note: event.metrics?.dataQualityNote ?? null },
        ] as const;
      }),
    ),
  );

  return {
    month,
    today,
    weeks,
    roster,
    items: visible.map((item) => {
      const own = item.eventId ? taskRows.filter((task) => task.eventId === item.eventId) : [];
      return {
        ...item,
        band: bandOf(item),
        runwayFrom: runwayStart(item.type),
        editable: item.eventId !== null && termOf.get(item.eventId) === activeTermId,
        tasks: own.map((task) => ({
          id: task.id,
          dayOffset: task.dayOffset,
          title: task.title,
          detail: task.detail,
          timeOfDay: task.timeOfDay,
          dueAt: task.dueAt?.toISOString() ?? null,
          done: task.done,
          isHardDeadline: task.isHardDeadline,
          isPost: task.isPost,
          link: task.link,
          owner: task.owner?.name ?? null,
          ownerId: task.ownerBrotherId,
        })),
        // Imported history has no tasks: the template's runway, labelled as such.
        reference: item.eventId !== null && own.length === 0 ? (item.type === "DARTY" ? dartyDays : partyDays) : null,
        figures: item.eventId ? (figures.get(item.eventId) ?? null) : null,
        lastYearFigures: item.lastYear ? (figures.get(item.lastYear.id) ?? null) : null,
        planning: item.kind === "ghost" || item.kind === "planned" ? planningFor(item) : null,
        createHref: item.kind === "ghost" || item.kind === "planned" ? createHref(item) : null,
      };
    }),
  };
}

export type CalendarMonth = Awaited<ReturnType<typeof loadCalendarMonth>>;
export type CalendarItem = CalendarMonth["items"][number];
