"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { brothers, eventPreDoorsItems, events, preDoorsChecks } from "@/lib/db/schema";
import { writableEvent } from "@/lib/event-guard";
import { ensureOwnPreDoors, preDoorsItemsFor, ROSTER_ITEM } from "@/lib/pre-doors-items";
import { requireAdmin } from "@/lib/session";

export type PreDoorsResult = { ok: true } | { ok: false; error: string };

const input = z.object({
  eventId: z.string().min(1),
  itemKey: z.string().min(1).max(80),
  /** Null clears the check. */
  brotherId: z.string().min(1).nullable(),
});

/**
 * Tick a pre-doors check against a brother, or clear it.
 *
 * Guarded on the *event's own* term rather than the term being viewed: a
 * checklist from a past event is a record of what was done that night, and an
 * id from another term must not be able to rewrite it.
 */
export async function setPreDoorsCheck(
  eventId: string,
  itemKey: string,
  brotherId: string | null,
): Promise<PreDoorsResult> {
  const admin = await requireAdmin();

  const parsed = input.safeParse({ eventId, itemKey, brotherId });
  if (!parsed.success) return { ok: false, error: "Unknown check." };

  const event = await db.query.events.findFirst({
    where: eq(events.id, parsed.data.eventId),
    with: { term: true },
  });
  if (!event) return { ok: false, error: "Event not found." };
  if (!event.term.isActive) {
    return { ok: false, error: "Past terms are read-only. Switch to the active term." };
  }
  // This event's own checklist decides what can be ticked.
  if (!(await preDoorsItemsFor(event.id)).items.some((item) => item.key === parsed.data.itemKey)) {
    return { ok: false, error: "Unknown check." };
  }

  if (parsed.data.brotherId === null) {
    await db
      .delete(preDoorsChecks)
      .where(
        and(
          eq(preDoorsChecks.eventId, event.id),
          eq(preDoorsChecks.itemKey, parsed.data.itemKey),
        ),
      );
  } else {
    const brother = await db.query.brothers.findFirst({
      where: and(eq(brothers.id, parsed.data.brotherId), eq(brothers.active, true)),
    });
    if (!brother) return { ok: false, error: "That brother is not on the active roster." };

    const values = {
      brotherId: brother.id,
      checkedAt: new Date(),
      checkedByUserId: admin.id !== "preview" ? admin.id : null,
    };
    await db
      .insert(preDoorsChecks)
      .values({ eventId: event.id, itemKey: parsed.data.itemKey, ...values })
      .onConflictDoUpdate({
        target: [preDoorsChecks.eventId, preDoorsChecks.itemKey],
        set: values,
      });
  }

  revalidatePath("/doors");
  revalidatePath("/");
  return { ok: true };
}

/* ── Editing this event's checklist ──────────────────────────────────────── */

const Item = z.object({
  title: z.string().trim().min(1, "Give the check a title.").max(120),
  detail: z.string().trim().max(400),
  time: z.string().trim().max(20).transform((value) => value || null),
  owner: z.string().trim().max(60).transform((value) => value || null),
});
export type PreDoorsItemInput = z.input<typeof Item>;

const by = (admin: { id: string }) => ({ editedAt: new Date(), editedByUserId: admin.id === "preview" ? null : admin.id });
const Ids = z.object({ eventId: z.string().min(1).max(64), key: z.string().min(1).max(80) });
const idsOk = (eventId: string, key = "k") => Ids.safeParse({ eventId, key }).success;

function done() {
  revalidatePath("/doors");
  revalidatePath("/");
  return { ok: true as const };
}

/** Adds a check to this event only. The standard and every other event are untouched. */
export async function addPreDoorsItem(eventId: string, input: PreDoorsItemInput): Promise<PreDoorsResult> {
  const admin = await requireAdmin();
  const parsed = Item.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  if (!idsOk(eventId)) return { ok: false, error: "No such event." };
  const guard = await writableEvent(eventId);
  if (!guard.ok) return guard;
  await ensureOwnPreDoors(eventId);
  const rows = await db.query.eventPreDoorsItems.findMany({ where: eq(eventPreDoorsItems.eventId, eventId), columns: { sortOrder: true, computed: true } });
  const last = Math.max(-1, ...rows.filter((row) => !row.computed).map((row) => row.sortOrder));
  await db.insert(eventPreDoorsItems).values({ eventId, key: `added-${Date.now().toString(36)}`, ...parsed.data, sortOrder: last + 1, ...by(admin) });
  return done();
}

export async function editPreDoorsItem(eventId: string, key: string, input: PreDoorsItemInput): Promise<PreDoorsResult> {
  const admin = await requireAdmin();
  const parsed = Item.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  if (!idsOk(eventId, key)) return { ok: false, error: "No such check." };
  if (key === ROSTER_ITEM.key) return { ok: false, error: "The roster check is computed from the roster; it can be hidden, not edited." };
  const guard = await writableEvent(eventId);
  if (!guard.ok) return guard;
  await ensureOwnPreDoors(eventId);
  const updated = await db
    .update(eventPreDoorsItems)
    .set({ ...parsed.data, ...by(admin) })
    .where(and(eq(eventPreDoorsItems.eventId, eventId), eq(eventPreDoorsItems.key, key), eq(eventPreDoorsItems.computed, false)))
    .returning({ id: eventPreDoorsItems.id });
  if (updated.length === 0) return { ok: false, error: "No such check on this event." };
  return done();
}

/** Removes a check from this event, and any tick against it. */
export async function removePreDoorsItem(eventId: string, key: string): Promise<PreDoorsResult> {
  await requireAdmin();
  if (!idsOk(eventId, key)) return { ok: false, error: "No such check." };
  if (key === ROSTER_ITEM.key) return { ok: false, error: "The roster check is computed; hide it instead." };
  const guard = await writableEvent(eventId);
  if (!guard.ok) return guard;
  await ensureOwnPreDoors(eventId);
  await db.batch([
    db.delete(preDoorsChecks).where(and(eq(preDoorsChecks.eventId, eventId), eq(preDoorsChecks.itemKey, key))),
    db.delete(eventPreDoorsItems).where(and(eq(eventPreDoorsItems.eventId, eventId), eq(eventPreDoorsItems.key, key), eq(eventPreDoorsItems.computed, false))),
  ]);
  return done();
}

/** Hides or shows the computed roster check for this event. */
export async function setRosterCheckHidden(eventId: string, hidden: boolean): Promise<PreDoorsResult> {
  const admin = await requireAdmin();
  if (typeof hidden !== "boolean" || !idsOk(eventId)) return { ok: false, error: "Hide or show." };
  const guard = await writableEvent(eventId);
  if (!guard.ok) return guard;
  await ensureOwnPreDoors(eventId);
  await db
    .update(eventPreDoorsItems)
    .set({ hidden, ...by(admin) })
    .where(and(eq(eventPreDoorsItems.eventId, eventId), eq(eventPreDoorsItems.key, ROSTER_ITEM.key)));
  return done();
}
