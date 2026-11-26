"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { eventPosts, tasks } from "@/lib/db/schema";
import { writableEvent } from "@/lib/event-guard";
import { CHANNELS } from "@/lib/posts";
import { requireAdmin } from "@/lib/session";

export type PostResult = { ok: true } | { ok: false; error: string };

const Post = z.object({
  eventId: z.string().min(1).max(64),
  channel: z.enum(Object.keys(CHANNELS) as [keyof typeof CHANNELS, ...(keyof typeof CHANNELS)[]]),
  postedAt: z.coerce.date().refine((at) => at.getTime() <= Date.now() + 5 * 60_000, "A post cannot be logged in the future."),
  link: z
    .string()
    .trim()
    .max(500)
    .refine((value) => value === "" || /^https?:\/\/\S+$/i.test(value), "A link starts with https://.")
    .transform((value) => value || null),
  taskId: z.string().min(1).max(64).nullable(),
});

function refresh(eventId: string) {
  revalidatePath(`/events/${eventId}`);
  revalidatePath("/timeline", "layout");
  revalidatePath("/analytics");
  revalidatePath("/");
}

/** Records when a promotion went out, so its effect on invites can be measured. */
export async function logPost(input: z.input<typeof Post>): Promise<PostResult> {
  const admin = await requireAdmin();
  const parsed = Post.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const guard = await writableEvent(parsed.data.eventId);
  if (!guard.ok) return guard;
  if (parsed.data.taskId) {
    const task = await db.query.tasks.findFirst({ where: and(eq(tasks.id, parsed.data.taskId), eq(tasks.eventId, parsed.data.eventId)), columns: { id: true } });
    if (!task) return { ok: false, error: "That task is not on this event." };
  }
  await db.insert(eventPosts).values({ ...parsed.data, createdByUserId: admin.id === "preview" ? null : admin.id });
  refresh(parsed.data.eventId);
  return { ok: true };
}

export async function deletePost(postId: string): Promise<PostResult> {
  await requireAdmin();
  if (!z.string().min(1).max(64).safeParse(postId).success) return { ok: false, error: "No such post." };
  const post = await db.query.eventPosts.findFirst({ where: eq(eventPosts.id, postId) });
  if (!post) return { ok: false, error: "No such post." };
  const guard = await writableEvent(post.eventId);
  if (!guard.ok) return guard;
  await db.delete(eventPosts).where(eq(eventPosts.id, postId));
  refresh(post.eventId);
  return { ok: true };
}
