"use server";

import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  drawPassword,
  loadGreensPool,
  loadPasswordPool,
} from "@/lib/ap-password";
import { db } from "@/lib/db";
import { events } from "@/lib/db/schema";
import { writableEvent } from "@/lib/event-guard";
import { requireAdmin } from "@/lib/session";

export type ApPasswordResult =
  | {
      ok: true;
      password: string;
      availableCount: number;
      usedCount: number;
    }
  | { ok: false; error: string; exhausted?: boolean };

/**
 * Setting the password is ADMIN only; reading it is not. It admits people to an
 * after-party, not to anything outside the door, and past chairs and exec have
 * a legitimate reason to look it up.
 */
async function assertWritable(eventId: string) {
  await requireAdmin();
  // The event's own term, never the one selected in the header.
  const guard = await writableEvent(eventId);
  return guard.ok ? null : guard.error;
}

/**
 * Draws a password and stores it.
 *
 * The draw and the write are one action rather than two, so what the chair sees
 * is what the event has. A re-roll is simply this again: the previous value is
 * overwritten and was never counted as used, because "used" means stored on a
 * *prior* event.
 */
export async function pickApPassword(
  eventId: string,
  options?: { allowReuse?: boolean },
): Promise<ApPasswordResult> {
  const problem = await assertWritable(eventId);
  if (problem) return { ok: false, error: problem };

  const parsed = z.string().min(1).safeParse(eventId);
  if (!parsed.success) return { ok: false, error: "Unknown event." };

  const event = await db.query.events.findFirst({
    where: eq(events.id, parsed.data),
  });
  if (!event) return { ok: false, error: "That event no longer exists." };

  const { available, used, pool } = await loadPasswordPool(
    event.termId,
    event.id,
  );

  // Reuse draws from the whole pool minus whatever this event currently holds,
  // so a re-roll under reuse still changes the answer.
  const candidates = options?.allowReuse
    ? pool.filter((name) => name !== event.apPassword)
    : available.filter((name) => name !== event.apPassword);

  const password = drawPassword(
    candidates.length > 0 ? candidates : available,
  );

  if (!password) {
    return {
      ok: false,
      exhausted: true,
      error: `Every one of the ${pool.length} names has been used this term.`,
    };
  }

  const user = await requireAdmin();
  await db
    .update(events)
    .set({
      apPassword: password,
      apPasswordSetAt: new Date(),
      apPasswordSetBy: user.id,
    })
    .where(eq(events.id, event.id));

  revalidateEverywhere(event.id);
  return {
    ok: true,
    password,
    availableCount: available.length,
    usedCount: used.length,
  };
}

/** Removes the password without touching any other event's history. */
/*
 * A union rather than `{ ok: boolean; error?: string }`.
 *
 * The loose shape lets a failure carry no reason, which is how a caller ends up
 * with nothing to display and shows nothing. Making `error` mandatory on the
 * failure branch means the compiler asks the question instead of the reviewer.
 */
export async function clearApPassword(
  eventId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const problem = await assertWritable(eventId);
  if (problem) return { ok: false, error: problem };

  await db
    .update(events)
    .set({ apPassword: null, apPasswordSetAt: null, apPasswordSetBy: null })
    .where(eq(events.id, eventId));

  revalidateEverywhere(eventId);
  return { ok: true };
}

/**
 * Frees the whole term's history, for the exhausted case.
 *
 * Destructive and named as such in the UI: it forgets which passwords went out
 * this year, which is exactly what a chair wants when the pool has run dry and
 * exactly what they do not want by accident. Other events keep their password —
 * only this event's is redrawn — so the record of what each event used stays
 * intact; what resets is the exclusion.
 */
export async function resetTermPasswordHistory(
  eventId: string,
): Promise<ApPasswordResult> {
  const problem = await assertWritable(eventId);
  if (problem) return { ok: false, error: problem };

  const event = await db.query.events.findFirst({
    where: eq(events.id, eventId),
  });
  if (!event) return { ok: false, error: "That event no longer exists." };

  await db
    .update(events)
    .set({ apPassword: null, apPasswordSetAt: null, apPasswordSetBy: null })
    .where(and(eq(events.termId, event.termId), ne(events.id, event.id)));

  revalidateEverywhere(eventId);
  return pickApPassword(eventId);
}

function revalidateEverywhere(eventId: string) {
  revalidatePath("/timeline/0");
  revalidatePath("/timeline");
  revalidatePath(`/events/${eventId}`);
  revalidatePath("/events");
  revalidatePath("/");
}

/** Pool size, for copy that should not hardcode a number. */
export async function greensPoolSize() {
  return (await loadGreensPool()).length;
}
