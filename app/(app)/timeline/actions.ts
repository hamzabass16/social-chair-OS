"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { bannedPeople, brothers, events, tasks } from "@/lib/db/schema";
import { writableEvent } from "@/lib/event-guard";
import { TASK_LINKS } from "@/lib/seed-data/task-templates";
import { requireAdmin } from "@/lib/session";
import { resolveDueAt } from "@/lib/timeline";

export type TaskResult = { ok: true } | { ok: false; error: string };

/** The task, if its event's term is still being written. */
async function writableTask(taskId: string) {
  const parsed = z.string().min(1).max(64).safeParse(taskId);
  if (!parsed.success) return { ok: false as const, error: "No such task." };
  const task = await db.query.tasks.findFirst({ where: eq(tasks.id, parsed.data) });
  if (!task) return { ok: false as const, error: "No such task." };
  const guard = await writableEvent(task.eventId);
  if (!guard.ok) return guard;
  return { ok: true as const, task, event: guard.event };
}

export async function setTaskDone(
  taskId: string,
  done: boolean,
): Promise<TaskResult> {
  await requireAdmin();
  const found = await writableTask(taskId);
  if (!found.ok) return found;
  const id = found.task.id;

  await db
    .update(tasks)
    .set({ done, doneAt: done ? new Date() : null })
    .where(eq(tasks.id, id));

  revalidatePath("/timeline", "layout");
  revalidatePath("/");
  return { ok: true };
}

export async function setTaskOwner(
  taskId: string,
  brotherId: string | null,
): Promise<TaskResult> {
  await requireAdmin();
  const found = await writableTask(taskId);
  if (!found.ok) return found;
  const id = found.task.id;

  await db
    .update(tasks)
    .set({ ownerBrotherId: brotherId })
    .where(eq(tasks.id, id));

  revalidatePath("/timeline", "layout");
  return { ok: true };
}

const banInput = z.object({
  eventId: z.string().min(1),
  people: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        email: z.string().trim().email().max(200).nullable(),
      }),
    )
    .min(1, "Name at least one person.")
    .max(20),
  reason: z.string().trim().min(1, "Give the reason.").max(300),
});

/**
 * After a Code Red, the people removed go on the banned list, so "not
 * readmitted" outlives tonight: triage flags them at the next event. Guarded on
 * the event's own term, like every write tied to an event. A shortcut into the
 * banned list, not the only way in: Settings → Banned list has the rest.
 */
export async function banAfterFight(
  input: z.input<typeof banInput>,
): Promise<TaskResult> {
  const admin = await requireAdmin();
  const parsed = banInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const event = await db.query.events.findFirst({
    where: eq(events.id, parsed.data.eventId),
    with: { term: true },
  });
  if (!event) return { ok: false, error: "Event not found." };
  if (!event.term.isActive) {
    return { ok: false, error: "Past terms are read-only. Switch to the active term." };
  }

  await db.insert(bannedPeople).values(
    parsed.data.people.map((person) => ({
      name: person.name,
      email: person.email?.toLowerCase() ?? null,
      reason: parsed.data.reason,
      incidentOn: event.date,
      eventId: event.id,
      addedByUserId: admin.id !== "preview" ? admin.id : null,
    })),
  );
  revalidatePath("/timeline", "layout");
  revalidatePath("/guests");
  revalidatePath("/more/banned");
  return { ok: true };
}

/* ── Editing this event's own tasks ──────────────────────────────────────── */

const TaskInput = z.object({
  title: z.string().trim().min(1, "Give the task a title.").max(200),
  detail: z.string().trim().max(1000).transform((value) => value || null),
  // The runway runs from T−14; a task may sit a little earlier, or after doors.
  dayOffset: z.number().int().min(-30).max(3),
  timeOfDay: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 19:30.")
    .nullable(),
  ownerBrotherId: z.string().min(1).max(64).nullable(),
  isHardDeadline: z.boolean(),
  isPost: z.boolean(),
  link: z.enum(TASK_LINKS).nullable(),
});
export type TaskInputValue = z.input<typeof TaskInput>;

const editedBy = (admin: { id: string }) => ({ editedAt: new Date(), editedByUserId: admin.id === "preview" ? null : admin.id });

async function validOwner(id: string | null) {
  if (!id) return true;
  return Boolean(await db.query.brothers.findFirst({ where: and(eq(brothers.id, id), eq(brothers.active, true)), columns: { id: true } }));
}

function refreshTimeline() {
  revalidatePath("/timeline", "layout");
  revalidatePath("/");
}

/** A task for this event only: the runway standard and other events are untouched. */
export async function addTask(eventId: string, input: TaskInputValue): Promise<TaskResult> {
  const admin = await requireAdmin();
  const parsed = TaskInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const guard = await writableEvent(eventId);
  if (!guard.ok) return guard;
  if (!(await validOwner(parsed.data.ownerBrotherId))) return { ok: false, error: "That brother is not on the active roster." };
  await db.insert(tasks).values({
    eventId,
    ...parsed.data,
    dueAt: resolveDueAt(guard.event.date, parsed.data.dayOffset, parsed.data.timeOfDay),
    sortOrder: 2_000,
    ...editedBy(admin),
  });
  refreshTimeline();
  return { ok: true };
}

/** Edits or moves one of this event's tasks. Its done state is kept. */
export async function editTask(taskId: string, input: TaskInputValue): Promise<TaskResult> {
  const admin = await requireAdmin();
  const parsed = TaskInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const found = await writableTask(taskId);
  if (!found.ok) return found;
  if (!(await validOwner(parsed.data.ownerBrotherId))) return { ok: false, error: "That brother is not on the active roster." };
  await db
    .update(tasks)
    .set({ ...parsed.data, dueAt: resolveDueAt(found.event.date, parsed.data.dayOffset, parsed.data.timeOfDay), ...editedBy(admin) })
    .where(eq(tasks.id, found.task.id));
  refreshTimeline();
  return { ok: true };
}

export async function deleteTask(taskId: string): Promise<TaskResult> {
  await requireAdmin();
  const found = await writableTask(taskId);
  if (!found.ok) return found;
  await db.delete(tasks).where(eq(tasks.id, found.task.id));
  refreshTimeline();
  return { ok: true };
}
