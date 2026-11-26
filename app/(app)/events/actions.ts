"use server";

import { asc, eq, inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";

import { db } from "@/lib/db";
import { events, shifts, tasks } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/session";
import { loadTermContext } from "@/lib/terms";
import { loadEventClock } from "@/lib/owned-standards";
import { houseTime, resolveDueAt } from "@/lib/timeline";

const eventEdit = z.object({
  name: z.string().trim().min(1, "Name is required.").max(120),
  theme: z
    .string()
    .trim()
    .max(120)
    .transform((value) => (value === "" ? null : value))
    .nullable(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date."),
  floors: z.enum(["ONE", "TWO"]),
  status: z.enum(["PLANNED", "LIVE", "COMPLETE"]),
});

export type EventEdit = z.input<typeof eventEdit>;
export type EventActionResult = { ok: true } | { ok: false; error: string };

/** Editing is only ever allowed in the active term, by an admin. */
async function assertEditable(eventId: string) {
  await requireAdmin();

  const { viewed, readOnly } = await loadTermContext();
  if (!viewed || readOnly) {
    return "Past terms are read-only. Switch to the active term.";
  }

  const event = await db.query.events.findFirst({
    where: eq(events.id, eventId),
  });
  if (!event) return "That event no longer exists.";
  if (event.termId !== viewed.id) return "That event belongs to another term.";

  return null;
}

/**
 * Changing the date moves every derived instant with it. Task completion,
 * owners, and everything else are preserved — only `dueAt` shifts.
 *
 * Recomputed in JS rather than with a SQL interval: adding N days to a
 * timestamptz adds exact 24-hour multiples, which silently moves a 5:00 PM
 * hard deadline by an hour across a daylight-saving boundary.
 */
export async function updateEvent(
  eventId: string,
  input: EventEdit,
): Promise<EventActionResult> {
  const problem = await assertEditable(eventId);
  if (problem) return { ok: false, error: problem };

  const parsed = eventEdit.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message };
  }

  const event = await db.query.events.findFirst({
    where: eq(events.id, eventId),
  });
  if (!event) return { ok: false, error: "That event no longer exists." };

  const dateChanged = event.date !== parsed.data.date;
  // The event's own doors times, snapshotted at creation; the standard is only the fallback.
  const clock = await loadEventClock(event.type);
  const own = (at: Date | null, fallback: string) => (at ? houseTime(at, "HH:mm") : fallback);

  const writes: BatchItem<"pg">[] = [
    db
      .update(events)
      .set({
        name: parsed.data.name,
        theme: parsed.data.theme,
        date: parsed.data.date,
        floors: parsed.data.floors,
        status: parsed.data.status,
        ...(dateChanged || !event.doorsOpen || !event.doorsClose
          ? {
              doorsOpen: resolveDueAt(parsed.data.date, 0, own(event.doorsOpen, clock.doorsOpen)),
              doorsClose: resolveDueAt(parsed.data.date, 0, own(event.doorsClose, clock.doorsClose)),
            }
          : {}),
      })
      .where(eq(events.id, eventId)),
  ];

  if (dateChanged) {
    const eventTasks = await db.query.tasks.findMany({
      where: eq(tasks.eventId, eventId),
      orderBy: [asc(tasks.sortOrder)],
    });

    // Tasks sharing a day offset and time of day share a dueAt, so one update
    // covers each distinct instant rather than one per task.
    const byInstant = new Map<string, string[]>();
    for (const task of eventTasks) {
      const due = resolveDueAt(parsed.data.date, task.dayOffset, task.timeOfDay);
      const key = due ? due.toISOString() : "";
      const ids = byInstant.get(key) ?? [];
      ids.push(task.id);
      byInstant.set(key, ids);
    }

    for (const [key, ids] of byInstant) {
      writes.push(
        db
          .update(tasks)
          .set({ dueAt: key === "" ? null : new Date(key) })
          .where(inArray(tasks.id, ids)),
      );
    }

    // The event's own shifts move with it, at the times they had: the standard
    // is not consulted, so a shift-times change since creation never reaches a
    // past snapshot through a date change.
    const eventShifts = await db.query.shifts.findMany({
      where: eq(shifts.eventId, eventId),
      orderBy: [asc(shifts.sortOrder)],
    });
    for (const shift of eventShifts) {
      writes.push(
        db
          .update(shifts)
          .set({
            startsAt: resolveDueAt(parsed.data.date, 0, houseTime(shift.startsAt, "HH:mm"))!,
            endsAt: resolveDueAt(parsed.data.date, 0, houseTime(shift.endsAt, "HH:mm"))!,
          })
          .where(eq(shifts.id, shift.id)),
      );
    }
  }

  await db.batch(writes as [BatchItem<"pg">, ...BatchItem<"pg">[]]);

  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * One statement. Every child table declares `onDelete: cascade`, so Postgres
 * removes the timeline, shifts, and both snapshots atomically — a batch would
 * add nothing a single cascading delete does not already guarantee.
 */
export async function deleteEvent(
  eventId: string,
): Promise<EventActionResult> {
  const problem = await assertEditable(eventId);
  if (problem) return { ok: false, error: problem };

  await db.delete(events).where(eq(events.id, eventId));

  // Do not leave the selector pointing at something that no longer exists.
  const store = await cookies();
  if (store.get("viewed_event")?.value === eventId) {
    store.delete("viewed_event");
  }

  revalidatePath("/", "layout");
  return { ok: true };
}
