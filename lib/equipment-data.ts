import "server-only";

import { asc, desc, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { equipmentChanges, equipmentItems, events, rentalRequirements, users } from "@/lib/db/schema";
import type { EquipmentItem } from "@/lib/equipment";
import type { ReportInput } from "@/lib/equipment-report";
import { loadPhotoIndex } from "@/lib/photos-data";
import { loadStock } from "@/lib/stock-data";

/**
 * The house's equipment with each item's history newest first, and the Long &
 * McQuade list. Retired rows come back too, marked, so their history stays
 * readable.
 *
 * ponytail: the whole history is read at once, fine for a house's few hundred
 * changes a year; page per item if it ever grows past that.
 */
export async function loadEquipment() {
  const [rows, changes, rentals, photos] = await Promise.all([
    db.query.equipmentItems.findMany({ orderBy: [asc(equipmentItems.theme), asc(equipmentItems.name)] }),
    db
      .select({
        id: equipmentChanges.id,
        itemId: equipmentChanges.itemId,
        kind: equipmentChanges.kind,
        quantity: equipmentChanges.quantity,
        quantityAfter: equipmentChanges.quantityAfter,
        condition: equipmentChanges.condition,
        note: equipmentChanges.note,
        recordedAt: equipmentChanges.recordedAt,
        eventName: events.name,
        recordedBy: users.name,
        recordedByEmail: users.email,
      })
      .from(equipmentChanges)
      .leftJoin(events, eq(events.id, equipmentChanges.eventId))
      .leftJoin(users, eq(users.id, equipmentChanges.recordedByUserId))
      .orderBy(desc(equipmentChanges.recordedAt)),
    db.query.rentalRequirements.findMany({ orderBy: [asc(rentalRequirements.sortOrder), asc(rentalRequirements.name)] }),
    loadPhotoIndex(),
  ]);

  const inventory = rows.map((item) => ({
    id: item.id,
    name: item.name,
    theme: item.theme,
    quantity: item.quantity,
    location: item.location,
    condition: item.condition,
    retired: item.retiredAt !== null,
    /** Main first. Kept when the item is retired. */
    photos: photos.equipment.get(item.id) ?? [],
    history: changes
      .filter((change) => change.itemId === item.id)
      .map((change) => ({
        id: change.id,
        kind: change.kind,
        quantity: change.quantity,
        quantityAfter: change.quantityAfter,
        condition: change.condition,
        note: change.note,
        recordedAt: change.recordedAt.toISOString(),
        eventName: change.eventName,
        recordedBy: change.recordedBy ?? change.recordedByEmail ?? null,
      })),
  }));
  const rentalRows = rentals.map((r) => ({ id: r.id, name: r.name, qtyOneFloor: r.qtyOneFloor, qtyTwoFloor: r.qtyTwoFloor, retired: r.retiredAt !== null }));

  // The pull list's view: what the house has in use, and the rental lines in force.
  const items: EquipmentItem[] = [
    ...inventory
      .filter((item) => !item.retired)
      .map((item) => ({ source: "IN_HOUSE" as const, id: item.id, name: item.name, theme: item.theme, storageLocation: item.location, quantity: item.quantity, qtyOneFloor: null, qtyTwoFloor: null })),
    ...rentalRows
      .filter((r) => !r.retired)
      .map((r) => ({ source: "RENTAL" as const, name: r.name, theme: null, storageLocation: null, quantity: null, qtyOneFloor: r.qtyOneFloor, qtyTwoFloor: r.qtyTwoFloor })),
  ];
  return { inventory, rentals: rentalRows, items };
}

export type InventoryRow = Awaited<ReturnType<typeof loadEquipment>>["inventory"][number];
export type RentalRow = Awaited<ReturnType<typeof loadEquipment>>["rentals"][number];

const COUNTED = new Set(["ADDED", "USED", "BROKEN", "LOST", "RECOUNTED"]);

/** Everything the report prints but its stamp, which is taken when it is exported. */
export async function loadReportData(): Promise<Omit<ReportInput, "generatedAt" | "generatedBy">> {
  const [{ inventory, rentals }, stock] = await Promise.all([loadEquipment(), loadStock()]);
  return {
    stock: stock
      .filter((item) => item.active)
      .map((item) => ({ name: item.name, category: item.category, unit: item.unit, purchaseUnit: item.purchaseUnit, unitSize: item.unitSize, product: item.product, onHand: item.onHand, lastCountAt: item.lastCount?.at ?? null })),
    equipment: inventory
      .filter((item) => !item.retired)
      .map((item) => {
        const last = item.history.find((change) => COUNTED.has(change.kind)) ?? null;
        return {
          name: item.name,
          theme: item.theme,
          quantity: item.quantity,
          location: item.location,
          condition: item.condition,
          photoId: item.photos[0]?.id ?? null,
          lastChange: last ? { kind: last.kind, quantity: last.quantity, at: last.recordedAt } : null,
        };
      }),
    rentals: rentals.filter((r) => !r.retired).map(({ name, qtyOneFloor, qtyTwoFloor }) => ({ name, qtyOneFloor, qtyTwoFloor })),
  };
}
