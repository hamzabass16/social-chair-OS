import "server-only";

import { asc, desc, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { events, stockItems, stockMovements, users } from "@/lib/db/schema";
import type { ProductId, SpiritStock } from "@/lib/beverage";
import { loadPhotoIndex } from "@/lib/photos-data";
import { onHand } from "@/lib/stock";

/**
 * Every item with what the ledger says is on hand, its last count and that
 * count's variance, and its ledger newest first.
 *
 * The whole ledger is read at once. ponytail: fine for a chapter's few hundred
 * movements a year; page per item if it ever reaches the tens of thousands.
 */
export async function loadStock() {
  const [items, movements, photos] = await Promise.all([
    db.query.stockItems.findMany({ orderBy: [asc(stockItems.name)] }),
    db
      .select({
        id: stockMovements.id,
        itemId: stockMovements.itemId,
        kind: stockMovements.kind,
        quantity: stockMovements.quantity,
        expected: stockMovements.expected,
        note: stockMovements.note,
        recordedAt: stockMovements.recordedAt,
        eventName: events.name,
        recordedBy: users.name,
        recordedByEmail: users.email,
      })
      .from(stockMovements)
      .leftJoin(events, eq(events.id, stockMovements.eventId))
      .leftJoin(users, eq(users.id, stockMovements.recordedByUserId))
      .orderBy(desc(stockMovements.recordedAt)),
    loadPhotoIndex(),
  ]);

  return items.map((item) => {
    const ledger = movements.filter((m) => m.itemId === item.id);
    const lastCount = ledger.find((m) => m.kind === "COUNT") ?? null;
    return {
      ...item,
      photos: photos.stock.get(item.id) ?? [],
      onHand: onHand(ledger),
      lastCount: lastCount
        ? {
            at: lastCount.recordedAt.toISOString(),
            variance: lastCount.expected === null ? null : lastCount.quantity - lastCount.expected,
          }
        : null,
      ledger: ledger.map((m) => ({
        id: m.id,
        kind: m.kind,
        quantity: m.quantity,
        expected: m.expected,
        note: m.note,
        recordedAt: m.recordedAt.toISOString(),
        eventName: m.eventName,
        recordedBy: m.recordedBy ?? m.recordedByEmail ?? null,
      })),
    };
  });
}

export type StockRow = Awaited<ReturnType<typeof loadStock>>[number];

/** Events a movement can be tied to: the active term's, soonest first. */
export async function stockEvents(termId: string | null) {
  if (!termId) return [];
  return db.query.events.findMany({
    where: eq(events.termId, termId),
    columns: { id: true, name: true, date: true },
    orderBy: [asc(events.date)],
  });
}

/**
 * Stock as the beverage plans read it: spirit mL per product, and the two
 * mixers. Shared by the Beverage page and the dashboard, so the shortfall each
 * shows is the same number.
 */
export async function loadBeverageStock() {
  const active = (await loadStock()).filter((item) => item.active);
  const spirits: SpiritStock = {};
  for (const item of active) {
    if (item.category !== "SPIRIT" || !item.product || item.onHand <= 0) continue;
    const product = item.product as ProductId;
    spirits[product] = (spirits[product] ?? 0) + item.onHand;
  }
  // ponytail: mixers are matched by name; give them a product key if a third
  // mixer ever joins the recipe.
  const mixer = (pattern: RegExp) =>
    active
      .filter((item) => item.category === "MIXER" && pattern.test(item.name))
      .reduce((sum, item) => sum + Math.max(0, item.onHand), 0);
  return {
    tracked: active.length > 0,
    spirits,
    soda: mixer(/soda/i),
    punch: mixer(/punch/i),
    /** Items the ledger puts below zero: planning reads them as none, and says so. */
    belowZero: active.filter((item) => item.onHand < 0).map((item) => item.name),
    /** Supplies with nothing left, for the dashboard's shortfalls. */
    outOfSupplies: active.filter((item) => item.category === "SUPPLY" && item.onHand <= 0).map((item) => item.name),
  };
}
