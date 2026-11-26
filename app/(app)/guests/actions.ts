"use server";

import { and, eq, inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { guests, triageDecisions } from "@/lib/db/schema";
import { writableEvent } from "@/lib/event-guard";
import { requireAdmin } from "@/lib/session";
import { FLAGS } from "@/lib/triage/flags";

export type TriageResult =
  { ok: true; decided: number } | { ok: false; error: string };

async function assertWritable(eventId: string) {
  await requireAdmin();
  // The event's own term, never the one selected in the header.
  const guard = await writableEvent(eventId);
  return guard.ok ? null : guard.error;
}

/**
 * Anything longer than this between two decisions means the chair walked away,
 * so it is not a decision time. A median poisoned by lunch breaks measures
 * nothing, and this exists to measure something.
 */
const SITTING_GAP_MS = 5 * 60 * 1000;

const decisionInput = z.object({
  eventId: z.string().min(1),
  guestIds: z.array(z.string().min(1)).min(1).max(500),
  flag: z.enum(FLAGS).nullable(),
  elapsedMs: z.number().int().min(0).max(SITTING_GAP_MS).nullable(),
});

/**
 * Approve or reject a selection.
 *
 * Bulk is a selection inside one flag batch, never across the queue: twenty rows
 * that are all "paid $40, expected $45, group of six" are one decision, but an
 * approve-everything is how a banned guest gets in at 1 AM. The route to bulk is
 * always through a batch a person opened and looked at.
 *
 * There is no auto-reject anywhere in the system. Every REJECT here came from a
 * person pressing a key.
 */
export async function decideGuests(
  eventId: string,
  guestIds: string[],
  decision: "APPROVE" | "REJECT",
  options?: {
    flag?: string | null;
    manualReason?: string | null;
    elapsedMs?: number | null;
  },
): Promise<TriageResult> {
  const problem = await assertWritable(eventId);
  if (problem) return { ok: false, error: problem };
  const user = await requireAdmin();

  const input = decisionInput.safeParse({
    eventId,
    guestIds,
    flag: options?.flag ?? null,
    elapsedMs: options?.elapsedMs ?? null,
  });
  if (!input.success)
    return { ok: false, error: "That selection is not valid." };

  const reason = z
    .string()
    .max(200)
    .nullable()
    .safeParse(options?.manualReason ?? null);
  if (!reason.success) return { ok: false, error: "That reason is too long." };

  const now = new Date();
  const rows = await db.query.guests.findMany({
    where: inArray(guests.id, input.data.guestIds),
    columns: { id: true, eventId: true },
  });
  // Never let a selection reach across events, whatever the client sent.
  const ids = rows
    .filter((row) => row.eventId === input.data.eventId)
    .map((row) => row.id);
  if (ids.length === 0) return { ok: false, error: "Nothing to decide." };

  /*
   * Batched: a decision without its log row silently under-reports triage
   * throughput forever, and the log is the only record of who decided what.
   */
  await db.batch([
    db
      .update(guests)
      .set({
        status: decision === "APPROVE" ? "APPROVED" : "REJECTED",
        // Every decision here is a person's, so it is MANUAL by definition. That
        // is what makes automation rate the honest measure it is meant to be.
        approvalMethod: decision === "APPROVE" ? "MANUAL" : null,
        manualReason: decision === "APPROVE" ? reason.data : null,
        decidedAt: now,
        decidedByUserId: user.id,
        skippedAt: null,
      })
      .where(inArray(guests.id, ids)),
    db.insert(triageDecisions).values(
      ids.map((guestId, index) => ({
        eventId: input.data.eventId,
        guestId,
        action:
          decision === "APPROVE" ? ("APPROVE" as const) : ("REJECT" as const),
        flag: input.data.flag,
        bulk: ids.length > 1,
        // Only the first row of a bulk carries the elapsed time; the other
        // nineteen took no thought and would drag the median to zero.
        elapsedMs: index === 0 ? input.data.elapsedMs : null,
        userId: user.id,
      })),
    ),
  ]);

  revalidate(input.data.eventId);
  return { ok: true, decided: ids.length };
}

/**
 * Pass over a row.
 *
 * Forcing a call on an ambiguous row is where people stall, and stalling is
 * where the session ends. A skip is deferral: the row goes to the back of its
 * own batch and stays PENDING.
 */
export async function skipGuest(
  eventId: string,
  guestId: string,
  flag?: string | null,
): Promise<TriageResult> {
  const problem = await assertWritable(eventId);
  if (problem) return { ok: false, error: problem };
  const user = await requireAdmin();

  /*
   * Scoped to the event, and confirmed to have matched.
   *
   * `decideGuests` guards this explicitly — "never let a selection reach across
   * events, whatever the client sent" — and this did not. A guestId from
   * another event was skipped anyway, with a `triageDecisions` row filed
   * against whichever eventId the client passed, and `{ ok: true, decided: 1 }`
   * returned whether or not a row existed. A write crossing an event boundary
   * is data corruption rather than a UX defect, and it is silent by
   * construction: the only trace is a decision log pointing at the wrong event.
   */
  const row = await db.query.guests.findFirst({
    where: and(eq(guests.id, guestId), eq(guests.eventId, eventId)),
    columns: { id: true },
  });
  if (!row) return { ok: false, error: "That row is not on this event." };

  /*
   * Batched, so a skip cannot land without its decision row. The HTTP driver
   * has no interactive transactions, and `db.batch` is the closest thing —
   * the same shape `lib/events.ts` uses to keep an event's tasks, posts and
   * pricing from applying by halves.
   */
  await db.batch([
    db
      .update(guests)
      .set({ skippedAt: new Date() })
      .where(eq(guests.id, row.id)),
    db.insert(triageDecisions).values({
      eventId,
      guestId,
      action: "SKIP",
      flag: flag ?? null,
      userId: user.id,
    }),
  ]);

  revalidate(eventId);
  return { ok: true, decided: 1 };
}

/**
 * Puts rows back the way they were.
 *
 * Fast decisions produce mistakes, and knowing a mistake is permanent makes
 * people slow down — which defeats the point. The caller holds the stack and
 * sends back exactly what each row was before, so an undo restores a state
 * rather than guessing at one.
 */
export async function undoDecisions(
  eventId: string,
  entries: {
    guestId: string;
    status: "PENDING" | "APPROVED" | "REJECTED" | "FLAGGED";
    approvalMethod: "AUTO" | "MANUAL" | null;
    manualReason: string | null;
    skipped: boolean;
  }[],
): Promise<TriageResult> {
  const problem = await assertWritable(eventId);
  if (problem) return { ok: false, error: problem };
  const user = await requireAdmin();

  const input = z
    .array(
      z.object({
        guestId: z.string().min(1),
        status: z.enum(["PENDING", "APPROVED", "REJECTED", "FLAGGED"]),
        approvalMethod: z.enum(["AUTO", "MANUAL"]).nullable(),
        manualReason: z.string().max(200).nullable(),
        skipped: z.boolean(),
      }),
    )
    .min(1)
    .max(500)
    .safeParse(entries);
  if (!input.success) return { ok: false, error: "Nothing to undo." };

  /*
   * Scoped to the event, like every other write in this file. The undo stack
   * comes from the browser, so the ids are as trustworthy as anything else a
   * client sends — which is to say not.
   */
  const onThisEvent = new Set(
    (
      await db.query.guests.findMany({
        where: and(
          inArray(
            guests.id,
            input.data.map((entry) => entry.guestId),
          ),
          eq(guests.eventId, eventId),
        ),
        columns: { id: true },
      })
    ).map((row) => row.id),
  );

  const restoring = input.data.filter((entry) =>
    onThisEvent.has(entry.guestId),
  );
  if (restoring.length === 0) {
    return { ok: false, error: "Those rows are not on this event." };
  }

  /*
   * One batch, not a loop.
   *
   * Twenty sequential updates could fail at the seventh, leaving six rows
   * restored, fourteen not, and no UNDO rows at all — while the caller reported
   * a clean undo and discarded the stack. The caller now waits for a confirmed
   * result, and this makes the result mean all or nothing.
   */
  const writes: BatchItem<"pg">[] = restoring.map((entry) =>
    db
      .update(guests)
      .set({
        status: entry.status,
        approvalMethod: entry.approvalMethod,
        manualReason: entry.manualReason,
        decidedAt: entry.status === "PENDING" ? null : undefined,
        decidedByUserId: entry.status === "PENDING" ? null : undefined,
        skippedAt: entry.skipped ? new Date() : null,
      })
      .where(eq(guests.id, entry.guestId)),
  );

  writes.push(
    db.insert(triageDecisions).values(
      restoring.map((entry) => ({
        eventId,
        guestId: entry.guestId,
        action: "UNDO" as const,
        userId: user.id,
      })),
    ),
  );

  await db.batch(writes as [BatchItem<"pg">, ...BatchItem<"pg">[]]);

  revalidate(eventId);
  return { ok: true, decided: restoring.length };
}

function revalidate(eventId: string) {
  revalidatePath("/guests");
  revalidatePath(`/events/${eventId}`);
  revalidatePath("/events");
  revalidatePath("/");
}
