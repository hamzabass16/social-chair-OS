import "server-only";

import { asc, count, desc, sql, sum } from "drizzle-orm";

import { db } from "@/lib/db";
import { itemPhotos } from "@/lib/db/schema";

export type PhotoRef = { id: string; isMain: boolean; width: number; height: number };

/** Every item's photos, main first, without their bytes: the page loads those by URL. */
export async function loadPhotoIndex() {
  const rows = await db
    .select({ id: itemPhotos.id, equipmentItemId: itemPhotos.equipmentItemId, stockItemId: itemPhotos.stockItemId, isMain: itemPhotos.isMain, width: itemPhotos.width, height: itemPhotos.height })
    .from(itemPhotos)
    .orderBy(desc(itemPhotos.isMain), asc(itemPhotos.createdAt));
  const equipment = new Map<string, PhotoRef[]>();
  const stock = new Map<string, PhotoRef[]>();
  for (const { equipmentItemId, stockItemId, ...photo } of rows) {
    const [map, key] = equipmentItemId ? [equipment, equipmentItemId] : [stock, stockItemId!];
    map.set(key, [...(map.get(key) ?? []), photo]);
  }
  return { equipment, stock };
}

/** The photos' share of the database, and the database's size, in bytes. */
export async function photoStorage() {
  const [[photos], size] = await Promise.all([
    db.select({ n: count(), bytes: sum(itemPhotos.bytes) }).from(itemPhotos),
    db.execute(sql`select pg_database_size(current_database()) as bytes`),
  ]);
  return { photos: photos.n, photoBytes: Number(photos.bytes ?? 0), databaseBytes: Number((size.rows[0] as { bytes: string | number }).bytes) };
}
