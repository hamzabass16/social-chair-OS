"use server";

import { and, eq, inArray, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { PRODUCTS } from "@/lib/beverage";
import { db } from "@/lib/db";
import { stockItems, stockMovements } from "@/lib/db/schema";
import { writableEvent as eventWritable } from "@/lib/event-guard";
import { DEFAULT_STOCK_ITEMS } from "@/lib/seed-data/stock-items";
import { requireAdmin } from "@/lib/session";
import { onHand } from "@/lib/stock";

export type StockResult = { ok: true } | { ok: false; error: string };

function by(admin: { id: string }) {
  return admin.id !== "preview" ? admin.id : null;
}

function done(): StockResult {
  revalidatePath("/stock");
  revalidatePath("/beverage");
  return { ok: true };
}

/**
 * A movement tied to an event is part of that event's record. Guarded on the
 * event's own term, like the pre-doors checks: a past term's ledger is history.
 */
async function writableEvent(eventId: string | null) {
  if (!eventId) return { ok: true as const };
  const guard = await eventWritable(eventId);
  return guard.ok ? { ok: true as const } : guard;
}

/** The starting list, offered once while the tracker is empty. */
export async function addDefaultStockItems(): Promise<StockResult> {
  await requireAdmin();
  const existing = await db.query.stockItems.findFirst({ columns: { id: true } });
  if (existing) return { ok: false, error: "The tracker already has items." };
  await db.insert(stockItems).values(DEFAULT_STOCK_ITEMS);
  return done();
}

const itemInput = z
  .object({
    id: z.string().min(1).nullable(),
    name: z.string().trim().min(1, "Name the item.").max(80),
    category: z.enum(["SPIRIT", "MIXER", "SUPPLY"]),
    unit: z.enum(["ML", "COUNT"]),
    purchaseUnit: z.string().trim().min(1, "Name the unit it is bought in.").max(30),
    unitSize: z.number().int().min(1).max(100_000),
    product: z
      .string()
      .refine((key) => key in PRODUCTS, "Unknown product.")
      .nullable(),
    active: z.boolean(),
  })
  .refine((item) => item.category !== "SPIRIT" || item.product !== null, {
    message: "A spirit needs its product, so planning knows its strength.",
  });

export type StockItemInput = z.input<typeof itemInput>;

/**
 * Add or edit an item. Never deletes: deactivating hides it from counts and
 * planning while its ledger stays intact.
 */
export async function saveStockItem(input: StockItemInput): Promise<StockResult> {
  await requireAdmin();
  const parsed = itemInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { id, ...values } = parsed.data;
  // A spirit's size is its product's size; anything else would miscount bottles.
  if (values.product) values.unitSize = PRODUCTS[values.product as keyof typeof PRODUCTS].volumeMl;
  if (values.category !== "SPIRIT") values.product = null;

  const clash = await db.query.stockItems.findFirst({
    where: id
      ? and(eq(stockItems.name, values.name), ne(stockItems.id, id))
      : eq(stockItems.name, values.name),
  });
  if (clash) return { ok: false, error: `There is already an item called ${values.name}.` };

  if (!id) {
    await db.insert(stockItems).values(values);
    return done();
  }

  const current = await db.query.stockItems.findFirst({ where: eq(stockItems.id, id) });
  if (!current) return { ok: false, error: "Item not found." };
  if (current.unit !== values.unit) {
    const used = await db.query.stockMovements.findFirst({
      where: eq(stockMovements.itemId, id),
      columns: { id: true },
    });
    // Every quantity already recorded is in the old unit.
    if (used) return { ok: false, error: "This item has a ledger in its current unit. Add a new item instead." };
  }
  await db.update(stockItems).set(values).where(eq(stockItems.id, id));
  return done();
}

const movementInput = z
  .object({
    itemId: z.string().min(1),
    kind: z.enum(["PURCHASE", "USED", "CORRECTION"]),
    quantity: z.number().int().min(-10_000_000).max(10_000_000),
    eventId: z.string().min(1).nullable(),
    note: z.string().trim().max(200).nullable(),
  })
  .refine((m) => (m.kind === "CORRECTION" ? m.quantity !== 0 : m.quantity > 0), {
    message: "Enter an amount.",
  })
  .refine((m) => m.kind !== "CORRECTION" || Boolean(m.note), {
    message: "Say why — a correction without a reason is a number nobody can check.",
  });

export async function recordStockMovement(
  input: z.input<typeof movementInput>,
): Promise<StockResult> {
  const admin = await requireAdmin();
  const parsed = movementInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const item = await db.query.stockItems.findFirst({
    where: eq(stockItems.id, parsed.data.itemId),
  });
  if (!item) return { ok: false, error: "Item not found." };
  const guard = await writableEvent(parsed.data.eventId);
  if (!guard.ok) return guard;

  await db.insert(stockMovements).values({
    ...parsed.data,
    note: parsed.data.note || null,
    recordedByUserId: by(admin),
  });
  return done();
}

const countInput = z.object({
  eventId: z.string().min(1).nullable(),
  lines: z
    .array(z.object({ itemId: z.string().min(1), quantity: z.number().int().min(0).max(10_000_000) }))
    .min(1, "Count at least one item."),
});

/**
 * A physical count. The expected figure is read from the ledger here, at the
 * moment of counting, and stored with the count — so the variance is what was
 * found that night, not something a later edit can move.
 */
export async function recordStockCount(input: z.input<typeof countInput>): Promise<StockResult> {
  const admin = await requireAdmin();
  const parsed = countInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const guard = await writableEvent(parsed.data.eventId);
  if (!guard.ok) return guard;

  const ids = [...new Set(parsed.data.lines.map((line) => line.itemId))];
  if (ids.length !== parsed.data.lines.length) return { ok: false, error: "An item is counted twice." };
  const known = await db.query.stockItems.findMany({
    where: inArray(stockItems.id, ids),
    columns: { id: true },
  });
  if (known.length !== ids.length) return { ok: false, error: "An item on this count no longer exists." };

  const recordedAt = new Date();
  const rows = [];
  for (const line of parsed.data.lines) {
    const ledger = await db.query.stockMovements.findMany({
      where: eq(stockMovements.itemId, line.itemId),
      columns: { kind: true, quantity: true, recordedAt: true },
    });
    rows.push({
      itemId: line.itemId,
      eventId: parsed.data.eventId,
      kind: "COUNT" as const,
      quantity: line.quantity,
      expected: onHand(ledger),
      recordedByUserId: by(admin),
      recordedAt,
    });
  }
  await db.insert(stockMovements).values(rows);
  return done();
}
