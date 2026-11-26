"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import {
  eventMetricOverrides,
  eventMetrics,
  events,
  guestSource,
  OVERRIDABLE_METRICS,
} from "@/lib/db/schema";
import { clearGuests, importGuests } from "@/lib/guests";
import { parseGuestCsv } from "@/lib/ingest/csv-adapter";
import { computeMetrics } from "@/lib/ingest/metrics";
import { fetchSheetCsv, SheetsFetchError } from "@/lib/ingest/sheets-adapter";
import { autoApproveClean } from "@/lib/triage";
import { writableEvent } from "@/lib/event-guard";
import { requireAdmin } from "@/lib/session";

export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : { data: T }))
  | { ok: false; error: string };

/**
 * ADMIN, and the event's own term active. The term in the header says nothing
 * about an event reached by its id: last year's party, opened from the
 * calendar or a bookmark while this year is selected, is history.
 */
async function assertWritable(eventId: string) {
  await requireAdmin();
  const guard = await writableEvent(eventId);
  return guard.ok ? null : guard.error;
}

/** Two megabytes is roughly ten times the largest historical export. */
const MAX_TEXT = 2_000_000;

/**
 * Fetches a Google Sheet so the browser can preview it.
 *
 * The text comes back rather than the parsed rows: the commit below re-parses
 * server-side, so what is written is never something the client computed.
 */
export async function fetchSheet(
  url: string,
): Promise<ActionResult<{ text: string }>> {
  await requireAdmin();

  const parsed = z.string().url().safeParse(url.trim());
  if (!parsed.success) return { ok: false, error: "That is not a URL." };

  try {
    return { ok: true, data: { text: await fetchSheetCsv(parsed.data) } };
  } catch (error) {
    if (error instanceof SheetsFetchError) {
      return { ok: false, error: error.message };
    }
    return {
      ok: false,
      error: "Could not reach Google. Check the link and try again.",
    };
  }
}

/**
 * Writes an import and the metrics computed from it.
 *
 * Re-parses the text here rather than trusting rows from the browser. The
 * preview and this share one parser, so what the chair approved is what lands.
 */
export async function importResults(
  eventId: string,
  source: (typeof guestSource.enumValues)[number],
  label: string,
  text: string,
): Promise<
  ActionResult<{
    written: number;
    matchedInviters: number;
    /** Set when the import succeeded but something about it needs saying. */
    warning: string | null;
  }>
> {
  const problem = await assertWritable(eventId);
  if (problem) return { ok: false, error: problem };

  const input = z
    .object({
      eventId: z.string().min(1),
      source: z.enum(guestSource.enumValues),
      label: z.string().min(1).max(400),
      text: z.string().min(1).max(MAX_TEXT),
    })
    .safeParse({ eventId, source, label, text });
  if (!input.success) return { ok: false, error: "That import is not readable." };

  const event = await db.query.events.findFirst({
    where: eq(events.id, input.data.eventId),
  });
  if (!event) return { ok: false, error: "That event no longer exists." };

  const parsed = parseGuestCsv(input.data.label, input.data.text);

  /*
   * An error-level issue blocks the write, not just an empty file.
   *
   * Blocking only on `guests.length === 0` meant a file that parsed 812 rows
   * with a renamed headcount column sailed through, because the rows were
   * there — they were simply wrong. The preview said "Cannot import" and the
   * import happened anyway.
   *
   * Checked here rather than only on the button because the button is an
   * affordance and this is the boundary: the action re-parses from the raw
   * text and must reach its own verdict.
   */
  const blocking = parsed.issues.filter((issue) => issue.level === "error");
  if (blocking.length > 0) {
    return { ok: false, error: blocking[0].message };
  }

  if (parsed.guests.length === 0) {
    return {
      ok: false,
      error: "Nothing in that file could be read as a guest list.",
    };
  }

  const result = await importGuests(
    input.data.eventId,
    input.data.source,
    parsed.guests,
  );

  // Rows with nothing wrong and money confirmed never reach the queue — unless
  // there is no tariff to check them against, in which case nothing is
  // approved and the chair is told why rather than left to assume it worked.
  const auto = await autoApproveClean(input.data.eventId);

  const metrics = computeMetrics(parsed.guests);
  await db
    .insert(eventMetrics)
    .values({
      eventId: input.data.eventId,
      totalInvites: metrics.totalInvites,
      approvedGuests: metrics.approvedGuests,
      approvedRevenue: String(metrics.approvedRevenue),
      submittedRevenue: String(metrics.submittedRevenue),
      girls: metrics.girls,
      guys: metrics.guys,
      computedFrom: input.data.source,
      computedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: eventMetrics.eventId,
      set: {
        totalInvites: metrics.totalInvites,
        approvedGuests: metrics.approvedGuests,
        approvedRevenue: String(metrics.approvedRevenue),
        submittedRevenue: String(metrics.submittedRevenue),
        girls: metrics.girls,
        guys: metrics.guys,
        computedFrom: input.data.source,
        computedAt: new Date(),
      },
    });

  revalidatePath(`/events/${input.data.eventId}`);
  revalidatePath("/events");
  revalidatePath("/");
  return {
    ok: true,
    data: {
      ...result,
      warning:
        auto.refused === "NO_PRICING_RULES"
          ? "This event has no pricing rules, so nothing was auto-approved — without a tariff the price check cannot run, and approving on that basis would be a rubber stamp. Every paid row is waiting in the queue."
          : null,
    },
  };
}

/**
 * Figures typed in by hand, for an event whose sheet is gone.
 *
 * Kept deliberately: the four historical events have exports, but nothing
 * guarantees the next chair's do, and a dashboard that only works with a file is
 * a dashboard that stops working.
 */
export async function saveMetricsByHand(
  eventId: string,
  form: {
    totalInvites: number | null;
    approvedGuests: number | null;
    approvedRevenue: number | null;
    walkInRevenue: number | null;
    girls: number | null;
    guys: number | null;
    notes: string | null;
  },
): Promise<ActionResult> {
  const problem = await assertWritable(eventId);
  if (problem) return { ok: false, error: problem };

  const count = z.number().int().min(0).max(100_000).nullable();
  const money = z.number().min(0).max(1_000_000).nullable();

  const input = z
    .object({
      totalInvites: count,
      approvedGuests: count,
      approvedRevenue: money,
      walkInRevenue: money,
      girls: count,
      guys: count,
      notes: z.string().max(2000).nullable(),
    })
    .safeParse(form);
  if (!input.success) return { ok: false, error: "Check those figures." };
  const user = await requireAdmin();

  // Written as overrides, not onto eventMetrics, so there is exactly one manual
  // mechanism and a later import cannot quietly overwrite any of it.
  const entered = (
    [
      ["totalInvites", input.data.totalInvites],
      ["approvedGuests", input.data.approvedGuests],
      ["approvedRevenue", input.data.approvedRevenue],
      ["walkInRevenue", input.data.walkInRevenue],
      ["girls", input.data.girls],
      ["guys", input.data.guys],
    ] as const
  ).filter(([, value]) => value !== null);

  for (const [metric, value] of entered) {
    const values = {
      value: String(value),
      reason: "Entered by hand",
      setByUserId: user.id,
      setAt: new Date(),
    };
    await db
      .insert(eventMetricOverrides)
      .values({ eventId, metric, ...values })
      .onConflictDoUpdate({
        target: [eventMetricOverrides.eventId, eventMetricOverrides.metric],
        set: values,
      });
  }

  // Notes are commentary rather than a figure, so they stay on the record.
  if (input.data.notes !== null) {
    await db
      .insert(eventMetrics)
      .values({ eventId, notes: input.data.notes })
      .onConflictDoUpdate({
        target: eventMetrics.eventId,
        set: { notes: input.data.notes },
      });
  }

  revalidatePath(`/events/${eventId}`);
  revalidatePath("/events");
  return { ok: true };
}

/**
 * Asserts one figure, overriding whatever the import computed.
 *
 * Written to its own table rather than onto `eventMetrics`, so a later import
 * rewrites the computed record without touching this. The two can then disagree
 * visibly instead of one silently winning.
 */
export async function setMetricOverride(
  eventId: string,
  metric: string,
  value: number,
  reason: string | null,
): Promise<ActionResult> {
  const problem = await assertWritable(eventId);
  if (problem) return { ok: false, error: problem };
  const user = await requireAdmin();

  const input = z
    .object({
      eventId: z.string().min(1),
      metric: z.enum(OVERRIDABLE_METRICS),
      value: z.number().min(0).max(10_000_000),
      reason: z.string().max(500).nullable(),
    })
    .safeParse({ eventId, metric, value, reason });
  if (!input.success) {
    return { ok: false, error: "That figure cannot be set by hand." };
  }

  const values = {
    value: String(input.data.value),
    reason: input.data.reason,
    setByUserId: user.id,
    setAt: new Date(),
  };

  await db
    .insert(eventMetricOverrides)
    .values({
      eventId: input.data.eventId,
      metric: input.data.metric,
      ...values,
    })
    .onConflictDoUpdate({
      target: [eventMetricOverrides.eventId, eventMetricOverrides.metric],
      set: values,
    });

  revalidatePath(`/events/${input.data.eventId}`);
  revalidatePath("/events");
  revalidatePath("/");
  return { ok: true };
}

/** Drops an assertion and lets the computed figure stand again. */
export async function clearMetricOverride(
  eventId: string,
  metric: string,
): Promise<ActionResult> {
  const problem = await assertWritable(eventId);
  if (problem) return { ok: false, error: problem };

  await db
    .delete(eventMetricOverrides)
    .where(
      and(
        eq(eventMetricOverrides.eventId, eventId),
        eq(eventMetricOverrides.metric, metric),
      ),
    );

  revalidatePath(`/events/${eventId}`);
  revalidatePath("/events");
  return { ok: true };
}

/** Undoes an import wholesale, so a wrong file is not a permanent mistake. */
export async function discardImport(eventId: string): Promise<ActionResult> {
  const problem = await assertWritable(eventId);
  if (problem) return { ok: false, error: problem };

  /*
   * Batched: a failure between these leaves the event showing metrics sourced
   * from an import whose rows no longer exist — a figure with nothing behind
   * it and no way to tell from the screen.
   */
  await clearGuests(eventId, [
    db
      .update(eventMetrics)
      .set({ computedFrom: null, computedAt: null })
      .where(eq(eventMetrics.eventId, eventId)),
  ]);

  revalidatePath(`/events/${eventId}`);
  revalidatePath("/events");
  return { ok: true };
}
