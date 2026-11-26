"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { assignments, eventJobPosts, shifts } from "@/lib/db/schema";
import { writableEvent } from "@/lib/event-guard";
import { requireAdmin } from "@/lib/session";

export type RosterResult = { ok: true } | { ok: false; error: string };

export async function assignBrother(
  eventJobPostId: string,
  shiftId: string,
  brotherId: string,
): Promise<RosterResult> {
  await requireAdmin();

  const parsed = z
    .object({
      eventJobPostId: z.string().min(1),
      shiftId: z.string().min(1),
      brotherId: z.string().min(1),
    })
    .safeParse({ eventJobPostId, shiftId, brotherId });
  if (!parsed.success) return { ok: false, error: "Invalid assignment." };

  const post = await db.query.eventJobPosts.findFirst({
    where: eq(eventJobPosts.id, parsed.data.eventJobPostId),
  });
  const shift = await db.query.shifts.findFirst({
    where: eq(shifts.id, parsed.data.shiftId),
  });
  if (!post || !shift || post.eventId !== shift.eventId) {
    return { ok: false, error: "That post and shift are not on the same event." };
  }
  const guard = await writableEvent(post.eventId);
  if (!guard.ok) return guard;

  // The unique index makes a repeat a no-op rather than an error, which matters
  // because a drag can land twice.
  await db
    .insert(assignments)
    .values({
      eventId: post.eventId,
      eventJobPostId: parsed.data.eventJobPostId,
      shiftId: parsed.data.shiftId,
      brotherId: parsed.data.brotherId,
    })
    .onConflictDoNothing();

  revalidatePath("/roster");
  revalidatePath("/");
  return { ok: true };
}

export async function unassignBrother(
  assignmentId: string,
): Promise<RosterResult> {
  await requireAdmin();
  const existing = await db.query.assignments.findFirst({ where: eq(assignments.id, assignmentId), columns: { eventId: true } });
  if (!existing) return { ok: true };
  const guard = await writableEvent(existing.eventId);
  if (!guard.ok) return guard;

  await db.delete(assignments).where(eq(assignments.id, assignmentId));

  revalidatePath("/roster");
  revalidatePath("/");
  return { ok: true };
}

/** Moving a brother between cells, as one operation, for drag and drop. */
export async function moveAssignment(
  assignmentId: string,
  toPostId: string,
  toShiftId: string,
): Promise<RosterResult> {
  await requireAdmin();

  const existing = await db.query.assignments.findFirst({
    where: eq(assignments.id, assignmentId),
  });
  if (!existing) return { ok: false, error: "That assignment is gone." };
  const guard = await writableEvent(existing.eventId);
  if (!guard.ok) return guard;
  const target = await db.query.eventJobPosts.findFirst({ where: eq(eventJobPosts.id, toPostId), columns: { eventId: true } });
  if (!target || target.eventId !== existing.eventId) return { ok: false, error: "That post is not on this event." };
  const targetShift = await db.query.shifts.findFirst({ where: eq(shifts.id, toShiftId), columns: { eventId: true } });
  if (!targetShift || targetShift.eventId !== existing.eventId) return { ok: false, error: "That shift is not on this event." };

  const already = await db.query.assignments.findFirst({
    where: and(
      eq(assignments.eventJobPostId, toPostId),
      eq(assignments.shiftId, toShiftId),
      eq(assignments.brotherId, existing.brotherId),
    ),
  });

  if (already) {
    // Dropping onto a cell they are already in is a move to nowhere; drop the
    // source rather than failing on the unique index.
    await db.delete(assignments).where(eq(assignments.id, assignmentId));
  } else {
    await db
      .update(assignments)
      .set({ eventJobPostId: toPostId, shiftId: toShiftId })
      .where(eq(assignments.id, assignmentId));
  }

  revalidatePath("/roster");
  revalidatePath("/");
  return { ok: true };
}

/* ── Editing this event's own posts ──────────────────────────────────────── */

const PostInput = z
  .object({
    area: z.string().trim().min(1, "Name the area.").max(60),
    name: z.string().trim().min(1, "Name the post.").max(100),
    brothersRequired: z.number().int().min(0).max(20),
    brothersMax: z.number().int().min(0).max(20),
    brothersNote: z.string().trim().max(200),
    description: z.string().trim().max(1000).transform((value) => value || null),
  })
  .refine((post) => post.brothersMax >= post.brothersRequired, { message: "At most can't be below at least.", path: ["brothersMax"] });
export type JobPostInput = z.input<typeof PostInput>;

const editedBy = (admin: { id: string }) => ({ editedAt: new Date(), editedByUserId: admin.id === "preview" ? null : admin.id });

async function writablePost(postId: string) {
  if (!z.string().min(1).max(64).safeParse(postId).success) return { ok: false as const, error: "No such post." };
  const post = await db.query.eventJobPosts.findFirst({ where: eq(eventJobPosts.id, postId) });
  if (!post) return { ok: false as const, error: "No such post." };
  const guard = await writableEvent(post.eventId);
  if (!guard.ok) return guard;
  return { ok: true as const, post };
}

/** A post for this event only; the Manual's standard and other events are untouched. */
export async function addEventJobPost(eventId: string, input: JobPostInput): Promise<RosterResult> {
  const admin = await requireAdmin();
  const parsed = PostInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const guard = await writableEvent(eventId);
  if (!guard.ok) return guard;
  const existing = await db.query.eventJobPosts.findMany({ where: eq(eventJobPosts.eventId, eventId), columns: { sortOrder: true } });
  await db.insert(eventJobPosts).values({ eventId, ...parsed.data, sortOrder: Math.max(-1, ...existing.map((row) => row.sortOrder)) + 1, ...editedBy(admin) });
  revalidatePath("/roster");
  return { ok: true };
}

export async function editEventJobPost(postId: string, input: JobPostInput): Promise<RosterResult> {
  const admin = await requireAdmin();
  const parsed = PostInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const found = await writablePost(postId);
  if (!found.ok) return found;
  await db.update(eventJobPosts).set({ ...parsed.data, ...editedBy(admin) }).where(eq(eventJobPosts.id, found.post.id));
  revalidatePath("/roster");
  return { ok: true };
}

export type RemovePostResult = RosterResult;

/** Who is on a post, so removing it can name them before anything goes. */
export async function postAssignees(postId: string): Promise<{ ok: true; names: string[]; count: number } | { ok: false; error: string }> {
  await requireAdmin();
  const found = await writablePost(postId);
  if (!found.ok) return found;
  const onIt = await db.query.assignments.findMany({ where: eq(assignments.eventJobPostId, found.post.id), with: { brother: { columns: { name: true } } } });
  return { ok: true, names: [...new Set(onIt.map((row) => row.brother.name))], count: onIt.length };
}

/**
 * Removes a post from this event. A post with brothers on it names them first:
 * the call must acknowledge exactly that many, or nothing is removed.
 */
export async function removeEventJobPost(postId: string, acknowledged: number): Promise<RemovePostResult> {
  await requireAdmin();
  const found = await writablePost(postId);
  if (!found.ok) return found;
  const onIt = await db.query.assignments.findMany({
    where: eq(assignments.eventJobPostId, found.post.id),
    with: { brother: { columns: { name: true } } },
  });
  if (onIt.length > 0 && acknowledged !== onIt.length) {
    const names = [...new Set(onIt.map((row) => row.brother.name))];
    return { ok: false, error: `${found.post.name} now has ${onIt.length} ${onIt.length === 1 ? "assignment" : "assignments"} (${names.join(", ")}). Nothing was removed; try again.` };
  }
  // Assignments go with the post (on delete cascade).
  await db.delete(eventJobPosts).where(eq(eventJobPosts.id, found.post.id));
  revalidatePath("/roster");
  return { ok: true };
}
