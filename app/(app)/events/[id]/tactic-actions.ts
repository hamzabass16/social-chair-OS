"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { events, tactics } from "@/lib/db/schema";
import { writableEvent } from "@/lib/event-guard";
import { requireAdmin } from "@/lib/session";
import {
  BASELINE_MAX,
  TACTIC_TYPE_KEYS,
  TARGET_KEYS,
  TARGET_KIND_KEYS,
  TARGET_METRIC_KEYS,
  VERDICT_KEYS,
  tacticLocked,
} from "@/lib/tactics";

/*
 * Tactics on an event: added, edited and removed before doors open; after
 * doors, the hypothesis and baseline are locked and only the verdict is
 * written. Every action checks the role and the term, validates with Zod, and
 * returns a result its caller reads (SPEC §10b).
 */

export type TacticResult = { ok: true } | { ok: false; error: string };

const Bet = z.object({
  eventId: z.string().min(1).max(64),
  type: z.enum(TACTIC_TYPE_KEYS),
  description: z.string().trim().min(3, "Say what the tactic is, in a few words.").max(200),
  target: z.enum(TARGET_KEYS),
  cap: z.number({ error: "The cap is a whole number of people, or blank." }).int("The cap is a whole number of people.").min(1).max(5000).nullable(),
  windowEndsAt: z.coerce.date().nullable(),
  announcedOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "The announcement date is a date.")
    .refine((value) => new Date(`${value}T12:00:00Z`).toISOString().startsWith(value), "The announcement date is not a real date.")
    .nullable(),
  announcedVia: z.string().trim().max(60).transform((value) => value || null),
  costPerUse: z.number({ error: "The cost per use is a dollar figure, or blank." }).min(0).max(1000).nullable(),
  hypothesis: z.string().trim().min(3, "Write the hypothesis in one sentence.").max(300),
  targetMetric: z.enum(TARGET_METRIC_KEYS),
  targetKind: z.enum(TARGET_KIND_KEYS),
  targetValue: z.number({ error: "Give the target a figure." }).min(0).max(1_000_000),
  baselineEventIds: z
    .array(z.string().min(1).max(64))
    .max(BASELINE_MAX)
    .refine((ids) => new Set(ids).size === ids.length, "A baseline event is listed twice."),
});

export type BetInput = z.input<typeof Bet>;

const VerdictInput = z.object({
  verdict: z.enum(VERDICT_KEYS),
  reason: z.string().trim().min(3, "Give the reason in one line.").max(200),
  resultNotes: z.string().trim().max(1000).transform((value) => value || null),
});

function refresh(eventId: string) {
  revalidatePath(`/events/${eventId}`);
  revalidatePath("/analytics");
  revalidatePath("/analytics/tactics");
}

const operator = (admin: { id: string }) => (admin.id === "preview" ? null : admin.id);

/** The baseline must be completed events other than this one. */
async function checkBaseline(eventId: string, ids: string[]): Promise<TacticResult> {
  if (ids.includes(eventId)) return { ok: false, error: "An event cannot be its own baseline." };
  if (ids.length === 0) return { ok: true };
  const found = await db.query.events.findMany({ where: and(inArray(events.id, ids), eq(events.status, "COMPLETE")), columns: { id: true } });
  if (found.length !== new Set(ids).size) return { ok: false, error: "A baseline event is not a completed event." };
  return { ok: true };
}

function columns(data: z.output<typeof Bet>) {
  return {
    type: data.type,
    description: data.description,
    target: data.target,
    cap: data.cap,
    windowEndsAt: data.windowEndsAt,
    announcedOn: data.announcedOn,
    announcedVia: data.announcedVia,
    costPerUse: data.costPerUse === null ? null : String(data.costPerUse),
    hypothesis: data.hypothesis,
    targetMetric: data.targetMetric,
    targetKind: data.targetKind,
    targetValue: String(data.targetValue),
    baselineEventIds: data.baselineEventIds,
  };
}

/** Records the bet. Allowed after doors too, so a forgotten promo still reaches the log, marked as recorded after the party. */
export async function createTactic(input: BetInput): Promise<TacticResult> {
  const admin = await requireAdmin();
  const parsed = Bet.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const guard = await writableEvent(parsed.data.eventId);
  if (!guard.ok) return guard;
  const baseline = await checkBaseline(parsed.data.eventId, parsed.data.baselineEventIds);
  if (!baseline.ok) return baseline;
  await db.insert(tactics).values({ eventId: parsed.data.eventId, ...columns(parsed.data), createdByUserId: operator(admin) });
  refresh(parsed.data.eventId);
  return { ok: true };
}

/**
 * Edits the bet. Once doors have opened the type, who it is for, the
 * hypothesis, the target, the baseline and the cost per use are locked: the
 * description, cap, window and announcement can still be corrected, since
 * they describe what happened.
 */
export async function updateTactic(id: string, input: BetInput): Promise<TacticResult> {
  await requireAdmin();
  if (!z.string().min(1).max(64).safeParse(id).success) return { ok: false, error: "No such tactic." };
  const parsed = Bet.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const existing = await db.query.tactics.findFirst({ where: eq(tactics.id, id) });
  if (!existing || existing.eventId !== parsed.data.eventId) return { ok: false, error: "No such tactic on this event." };
  const guard = await writableEvent(existing.eventId);
  if (!guard.ok) return guard;
  const next = columns(parsed.data);
  if (tacticLocked(guard.event)) {
    const same =
      existing.type === next.type &&
      existing.target === next.target &&
      existing.hypothesis === next.hypothesis &&
      existing.targetMetric === next.targetMetric &&
      existing.targetKind === next.targetKind &&
      Number(existing.targetValue) === parsed.data.targetValue &&
      JSON.stringify(existing.baselineEventIds) === JSON.stringify(next.baselineEventIds) &&
      (existing.costPerUse === null ? null : Number(existing.costPerUse)) === parsed.data.costPerUse;
    if (!same) return { ok: false, error: "Doors have opened: the type, who it is for, the hypothesis, target, baseline and cost per use are locked. The description, cap, window and announcement can still be corrected." };
  } else {
    const baseline = await checkBaseline(existing.eventId, parsed.data.baselineEventIds);
    if (!baseline.ok) return baseline;
  }
  await db.update(tactics).set({ ...next, updatedAt: new Date() }).where(eq(tactics.id, id));
  refresh(existing.eventId);
  return { ok: true };
}

/** Removes a tactic before doors. After doors it stays: the log is the point. */
export async function removeTactic(id: string): Promise<TacticResult> {
  await requireAdmin();
  if (!z.string().min(1).max(64).safeParse(id).success) return { ok: false, error: "No such tactic." };
  const existing = await db.query.tactics.findFirst({ where: eq(tactics.id, id) });
  if (!existing) return { ok: false, error: "No such tactic." };
  const guard = await writableEvent(existing.eventId);
  if (!guard.ok) return guard;
  if (tacticLocked(guard.event)) return { ok: false, error: "Doors have opened: a tactic stays in the log. Record its verdict instead." };
  await db.delete(tactics).where(eq(tactics.id, id));
  refresh(existing.eventId);
  return { ok: true };
}

/** The judgement, after the party: worked, didn't work or unclear, with its reason, by whom and when. */
export async function recordVerdict(id: string, input: z.input<typeof VerdictInput>): Promise<TacticResult> {
  const admin = await requireAdmin();
  if (!z.string().min(1).max(64).safeParse(id).success) return { ok: false, error: "No such tactic." };
  const parsed = VerdictInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const existing = await db.query.tactics.findFirst({ where: eq(tactics.id, id) });
  if (!existing) return { ok: false, error: "No such tactic." };
  const guard = await writableEvent(existing.eventId);
  if (!guard.ok) return guard;
  if (!tacticLocked(guard.event)) return { ok: false, error: "The party has not happened yet. Record the verdict after doors close." };
  await db
    .update(tactics)
    .set({
      verdict: parsed.data.verdict,
      verdictReason: parsed.data.reason,
      resultNotes: parsed.data.resultNotes,
      decidedByUserId: operator(admin),
      decidedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(tactics.id, id));
  refresh(existing.eventId);
  return { ok: true };
}
