import "server-only";

import { asc, eq } from "drizzle-orm";

import { loadAnalytics } from "@/lib/analytics";
import { db } from "@/lib/db";
import { events, ideas, termPlans, type Idea } from "@/lib/db/schema";
import { singular, type ParsedSlot } from "@/lib/annual-calendar";
import { loadAnnualCalendar } from "@/lib/calendar-data";
import { loadSummerItems } from "@/lib/owned-standards";

export type CalendarRow = (typeof termPlans.$inferSelect)["calendar"][number];
export type TargetRow = (typeof termPlans.$inferSelect)["targets"][number];

/**
 * A new plan's calendar: every dated slot of the Manual's Annual Party
 * Calendar, a slot that comes several to a year as that many rows ("2-3" is
 * two; the editor offers the third). Two floors by default, per the Manual.
 * Every theme starts as rotating — the Manual says themes rotate year to year —
 * and the chair marks the ones kept.
 */
export function defaultCalendar(slots: ParsedSlot[]): CalendarRow[] {
  return slots
    .filter((slot) => !slot.recurring)
    .flatMap((slot) => {
      const row = (name: string): CalendarRow => ({
        slot: name,
        date: null,
        theme: slot.theme,
        themeFixed: false,
        floors: "TWO",
        type: slot.type,
        eventId: null,
      });
      return slot.count > 1
        ? Array.from({ length: slot.count }, (_, index) => row(`${singular(slot.name)} ${index + 1}`))
        : [row(slot.name)];
    });
}

/** The default calendar as the Manual has it now. */
export async function loadDefaultCalendar() {
  return defaultCalendar((await loadAnnualCalendar()).slots);
}

/** Revenue and conversion first: the Manual names conversion as the biggest lever. */
export const DEFAULT_TARGETS: TargetRow[] = [
  { metric: "Approved revenue per party", target: "", custom: false },
  { metric: "Conversion, submitted to paid", target: "", custom: false },
];

/**
 * A term's headline figures for the default targets, from Analytics: revenue
 * averaged over the parties whose figures are clean, conversion pooled. The
 * previous term's are the baseline; a past term's own are its result.
 */
async function termFigures(termId: string | null) {
  if (!termId) return null;
  const analytics = await loadAnalytics({ kind: "TERM", termId });
  const { funnel } = analytics;
  const events = funnel.events.length;
  if (events === 0) return null;
  return {
    basis: `${events} clean event${events === 1 ? "" : "s"}`,
    "Approved revenue per party": `$${Math.round(funnel.revenue / events).toLocaleString("en-US")}`,
    "Conversion, submitted to paid":
      funnel.submitted > 0 ? `${Math.round((funnel.paid / funnel.submitted) * 100)}%` : null,
  } as Record<string, string | null>;
}

/**
 * Everything the plan page shows for a term. A term with no plan yet gets the
 * defaults, unsaved — the first edit creates the row.
 */
export async function loadPlan(termId: string, previousTermId: string | null, isPast: boolean) {
  const [row, termEvents, planned, notes, base, actual, operators, summerItems] = await Promise.all([
    db.query.termPlans.findFirst({ where: eq(termPlans.termId, termId) }),
    db.query.events.findMany({
      where: eq(events.termId, termId),
      columns: { id: true, name: true, date: true, floors: true },
      orderBy: [asc(events.date)],
    }),
    db.query.ideas.findMany({ where: eq(ideas.plannedTermId, termId), orderBy: [asc(ideas.title)] }),
    db.query.meetingNotes.findMany({
      where: (note, { eq: equals }) => equals(note.termId, termId),
      orderBy: (note, { asc: up }) => [up(note.metOn)],
      with: { brother: true },
    }),
    termFigures(previousTermId),
    // A past plan is read beside what happened: its own term's results.
    isPast ? termFigures(termId) : null,
    db.query.users.findMany({ columns: { id: true, name: true, email: true } }),
    loadSummerItems(),
  ]);

  const calendar = (row?.calendar.length ? row.calendar : await loadDefaultCalendar()).map((slot) => {
    // Linked, not stored: the event created on the slot's date, or named for it.
    const event =
      termEvents.find((ev) => slot.date && ev.date === slot.date) ??
      termEvents.find((ev) => ev.name.toLowerCase().includes(slot.slot.toLowerCase().split(" ")[0]));
    return { ...slot, event: event ? { id: event.id, name: event.name, date: event.date } : null };
  });

  const bySection = new Map<string, typeof notes>();
  for (const note of notes) {
    const section = summerItems.find((item) => item.key === note.itemKey)?.meeting?.section;
    if (!section) continue;
    bySection.set(section, [...(bySection.get(section) ?? []), note]);
  }
  const editor = operators.find((user) => user.id === row?.updatedByUserId);

  return {
    exists: Boolean(row),
    sections: row?.sections ?? {},
    calendar,
    targets: (row?.targets.length ? row.targets : DEFAULT_TARGETS).map((target) => ({
      ...target,
      baseline: base?.[target.metric] ?? null,
      actual: actual?.[target.metric] ?? null,
    })),
    baselineBasis: base?.basis ?? null,
    innovations: planned.map((idea: Idea) => ({
      key: idea.key,
      title: idea.title,
      kind: idea.kind,
      status: idea.status,
      ownerBrotherId: idea.ownerBrotherId,
      targetEventId: idea.targetEventId,
    })),
    notes: Object.fromEntries(
      [...bySection.entries()].map(([section, list]) => [
        section,
        list.map((note) => ({
          id: note.id,
          metOn: note.metOn,
          notes: note.notes,
          brotherName: note.brother?.name ?? null,
          role: summerItems.find((item) => item.key === note.itemKey)?.meeting?.role ?? null,
        })),
      ]),
    ),
    events: termEvents,
    updatedAt: row?.updatedAt?.toISOString() ?? null,
    updatedBy: editor ? (editor.name ?? editor.email) : null,
  };
}

export type PlanData = Awaited<ReturnType<typeof loadPlan>>;

/**
 * Everything the brainstorm export needs, for the active term. Names are
 * carried only so `brainstormPrompt` can strip them; no guest table is read.
 */
export async function loadBrainstormContext(termId: string, termLabel: string, previousTermId: string | null) {
  const [plan, allIdeas, brothersList, analytics, areaRows] = await Promise.all([
    loadPlan(termId, previousTermId, false),
    db.query.ideas.findMany({ columns: { key: true, title: true, description: true, kind: true, areas: true, status: true, mergedIntoKey: true } }),
    db.query.brothers.findMany({ columns: { name: true } }),
    previousTermId ? loadAnalytics({ kind: "TERM", termId: previousTermId }) : null,
    db.query.ideaAreas.findMany({ columns: { name: true }, orderBy: (area, { asc: byAsc }) => [byAsc(area.sortOrder), byAsc(area.name)] }),
  ]);
  const funnel = analytics?.funnel;
  const clean = funnel?.events.length ?? 0;
  return {
    termLabel,
    calendar: plan.calendar.map(({ slot, date, theme }) => ({ slot, date, theme })),
    figures:
      funnel && clean > 0
        ? {
            basis: `${clean} clean event${clean === 1 ? "" : "s"}`,
            revenue: `$${Math.round(funnel.revenue / clean).toLocaleString("en-US")}`,
            conversion: funnel.submitted > 0 ? `${Math.round((funnel.paid / funnel.submitted) * 100)}%` : null,
            approval: funnel.submitted > 0 ? `${Math.round((funnel.approved / funnel.submitted) * 100)}%` : null,
          }
        : null,
    ideas: allIdeas
      .filter((idea) => !idea.mergedIntoKey)
      .map((idea) => ({ key: idea.key, title: idea.title, description: idea.description, kind: idea.kind, areas: idea.areas, status: idea.status })),
    adopted: plan.innovations.map((idea) => ({ title: idea.title, kind: idea.kind })),
    vision: plan.sections.vision ?? "",
    notes: Object.entries(plan.notes).flatMap(([section, list]) =>
      list.map((note) => ({ role: note.role ?? "A brother", section, text: note.notes })),
    ),
    names: brothersList.map((brother) => brother.name),
    /** The chair's list of areas: data, not a list fixed in code. */
    areas: areaRows.map((area) => area.name),
  };
}

export type BrainstormContext = Awaited<ReturnType<typeof loadBrainstormContext>>;
