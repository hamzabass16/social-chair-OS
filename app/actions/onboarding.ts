"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { requireOperator } from "@/lib/session";
import { TOUR_VERSION } from "@/lib/tour";

/**
 * Finishing and skipping are the same thing: the tour does not run again, and
 * what changed before it is not news to someone who has just taken it.
 */
export async function completeOnboarding() {
  const user = await requireOperator();
  if (user.id === "preview") return { ok: true as const };

  const now = new Date();
  await db.update(users).set({ onboardedAt: now, changesSeenAt: now, tourVersion: TOUR_VERSION }).where(eq(users.id, user.id));

  revalidatePath("/", "layout");
  return { ok: true as const };
}

/** A returning operator has read what changed: the next visit starts from here. */
export async function markChangesSeen() {
  const user = await requireOperator();
  if (user.id === "preview") return { ok: true as const };

  await db.update(users).set({ changesSeenAt: new Date() }).where(eq(users.id, user.id));

  revalidatePath("/", "layout");
  return { ok: true as const };
}
