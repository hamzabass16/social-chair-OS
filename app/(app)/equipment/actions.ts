"use server";

import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { equipmentChanges, equipmentItems, rentalRequirements } from "@/lib/db/schema";
import { applyChange, CONDITION_LABEL, COUNT_CHANGES } from "@/lib/equipment";
import { writableEvent } from "@/lib/event-guard";
import { requireAdmin } from "@/lib/session";

export type EquipmentResult = { ok: true } | { ok: false; error: string };

const by = (admin: { id: string }) => (admin.id !== "preview" ? admin.id : null);

function done(): EquipmentResult {
  revalidatePath("/equipment");
  revalidatePath("/stock");
  return { ok: true };
}

const text = (max: number) => z.string().trim().max(max);
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);
const count = z.number().int().min(0).max(100_000);
const condition = z.enum(["GOOD", "WORN", "BROKEN", "LOST"]);

const itemInput = z.object({
  id: z.string().min(1).nullable(),
  name: text(80).min(1, "Name the item."),
  theme: text(60).transform((value) => value || "General"),
  location: optional(80),
  condition,
  /** Only when adding: how many there are, or null for not yet counted. */
  quantity: count.nullable(),
});

/**
 * Add an item, or edit its name, theme, location or condition. Every edit is
 * a row in its history saying what moved. The count is never edited here: it
 * moves only through `recordEquipmentChange`, so every figure has a reason.
 */
export async function saveEquipmentItem(input: z.input<typeof itemInput>): Promise<EquipmentResult> {
  const admin = await requireAdmin();
  const parsed = itemInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { id, name, theme, location, condition: state, quantity } = parsed.data;

  const clash = await db.query.equipmentItems.findFirst({
    where: id
      ? and(eq(equipmentItems.name, name), eq(equipmentItems.theme, theme), ne(equipmentItems.id, id))
      : and(eq(equipmentItems.name, name), eq(equipmentItems.theme, theme)),
  });
  if (clash) return { ok: false, error: `${theme} already has an item called ${name}.` };

  if (!id) {
    const [row] = await db.insert(equipmentItems).values({ name, theme, location, condition: state, quantity }).returning({ id: equipmentItems.id });
    await db.insert(equipmentChanges).values({ itemId: row.id, kind: "ADDED", quantity, quantityAfter: quantity, condition: state, recordedByUserId: by(admin) });
    return done();
  }

  const current = await db.query.equipmentItems.findFirst({ where: eq(equipmentItems.id, id) });
  if (!current) return { ok: false, error: "Item not found." };
  const moved = [
    current.name !== name && `Name ${current.name} → ${name}`,
    current.theme !== theme && `Theme ${current.theme} → ${theme}`,
    current.location !== location && `Location ${current.location ?? "not recorded"} → ${location ?? "not recorded"}`,
    current.condition !== state && `Condition ${CONDITION_LABEL[current.condition]} → ${CONDITION_LABEL[state]}`,
  ].filter(Boolean);
  if (!moved.length) return { ok: false, error: "Nothing changed." };
  await db.update(equipmentItems).set({ name, theme, location, condition: state }).where(eq(equipmentItems.id, id));
  await db.insert(equipmentChanges).values({ itemId: id, kind: "EDITED", quantityAfter: current.quantity, condition: state, note: moved.join(" · "), recordedByUserId: by(admin) });
  return done();
}

const changeInput = z.object({
  itemId: z.string().min(1),
  kind: z.enum(COUNT_CHANGES),
  quantity: count,
  eventId: z.string().min(1).nullable(),
  note: optional(200),
});

/**
 * Added, used up, broken, lost, or recounted. The history row is written
 * first; the count then moves only if nobody moved it since it was read, and
 * the row is taken back if it did — two phones at teardown never lose one.
 */
export async function recordEquipmentChange(input: z.input<typeof changeInput>): Promise<EquipmentResult> {
  const admin = await requireAdmin();
  const parsed = changeInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { itemId, kind, quantity, eventId, note } = parsed.data;

  const item = await db.query.equipmentItems.findFirst({ where: eq(equipmentItems.id, itemId) });
  if (!item) return { ok: false, error: "Item not found." };
  if (item.retiredAt) return { ok: false, error: "This item is retired. Restore it first." };
  if (eventId) {
    const guard = await writableEvent(eventId);
    if (!guard.ok) return guard;
  }
  const next = applyChange(item, { kind, quantity });
  if (!next.ok) return next;

  const [entry] = await db
    .insert(equipmentChanges)
    .values({ itemId, eventId, kind, quantity, quantityAfter: next.state.quantity, condition: next.state.condition, note, recordedByUserId: by(admin) })
    .returning({ id: equipmentChanges.id });
  const moved = await db
    .update(equipmentItems)
    .set(next.state)
    .where(and(eq(equipmentItems.id, itemId), sql`${equipmentItems.quantity} is not distinct from ${item.quantity}`, eq(equipmentItems.condition, item.condition)))
    .returning({ id: equipmentItems.id });
  if (!moved.length) {
    await db.delete(equipmentChanges).where(eq(equipmentChanges.id, entry.id));
    return { ok: false, error: "Someone recorded a change to this item just now. Check the count and try again." };
  }
  return done();
}

const retireInput = z.object({ id: z.string().min(1), retire: z.boolean(), note: optional(200) });

/** Retired, never deleted: its history stays, and restoring brings it back as it was. */
export async function retireEquipmentItem(input: z.input<typeof retireInput>): Promise<EquipmentResult> {
  const admin = await requireAdmin();
  const parsed = retireInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { id, retire, note } = parsed.data;
  const item = await db.query.equipmentItems.findFirst({ where: eq(equipmentItems.id, id) });
  if (!item) return { ok: false, error: "Item not found." };
  if (Boolean(item.retiredAt) === retire) return { ok: false, error: retire ? "Already retired." : "Not retired." };
  await db.update(equipmentItems).set({ retiredAt: retire ? new Date() : null }).where(eq(equipmentItems.id, id));
  await db.insert(equipmentChanges).values({ itemId: id, kind: retire ? "RETIRED" : "RESTORED", quantityAfter: item.quantity, condition: item.condition, note, recordedByUserId: by(admin) });
  return done();
}

const rentalInput = z.object({
  id: z.string().min(1).nullable(),
  name: text(80).min(1, "Name the item."),
  qtyOneFloor: count.nullable(),
  qtyTwoFloor: count.nullable(),
  retire: z.boolean(),
});

/** A line of the rental shop list. Retired, never deleted. */
export async function saveRental(input: z.input<typeof rentalInput>): Promise<EquipmentResult> {
  const admin = await requireAdmin();
  const parsed = rentalInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { id, name, qtyOneFloor, qtyTwoFloor, retire } = parsed.data;
  const clash = await db.query.rentalRequirements.findFirst({
    where: id ? and(eq(rentalRequirements.name, name), ne(rentalRequirements.id, id)) : eq(rentalRequirements.name, name),
  });
  if (clash) return { ok: false, error: `The list already has ${name}.` };
  const values = { name, qtyOneFloor, qtyTwoFloor, retiredAt: retire ? new Date() : null, updatedAt: new Date(), updatedByUserId: by(admin) };
  if (id) {
    const current = await db.query.rentalRequirements.findFirst({ where: eq(rentalRequirements.id, id) });
    if (!current) return { ok: false, error: "Line not found." };
    // Keep the day it was retired, not the day it was last saved.
    await db.update(rentalRequirements).set({ ...values, retiredAt: retire ? (current.retiredAt ?? new Date()) : null }).where(eq(rentalRequirements.id, id));
  } else {
    const lines = await db.query.rentalRequirements.findMany({ columns: { id: true } });
    await db.insert(rentalRequirements).values({ ...values, sortOrder: lines.length });
  }
  return done();
}
