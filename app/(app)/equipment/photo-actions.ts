"use server";

import { and, asc, count, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { equipmentItems, itemPhotos, stockItems } from "@/lib/db/schema";
import { canAddPhoto, imageInfo, photoProblem, PHOTOS, stripMetadata } from "@/lib/photo-bytes";
import { requireAdmin } from "@/lib/session";

export type PhotoResult = { ok: true } | { ok: false; error: string };

const owner = z.object({ kind: z.enum(["equipment", "stock"]), itemId: z.string().min(1).max(64) });
type Owner = z.infer<typeof owner>;

const column = (o: Owner) => (o.kind === "equipment" ? itemPhotos.equipmentItemId : itemPhotos.stockItemId);

function done(): PhotoResult {
  revalidatePath("/equipment");
  revalidatePath("/stock");
  return { ok: true };
}

async function itemExists(o: Owner) {
  const row =
    o.kind === "equipment"
      ? await db.query.equipmentItems.findFirst({ where: eq(equipmentItems.id, o.itemId), columns: { id: true } })
      : await db.query.stockItems.findFirst({ where: eq(stockItems.id, o.itemId), columns: { id: true } });
  return Boolean(row);
}

/**
 * One photo, already redrawn in the browser. The server checks it again: a
 * JPEG or WebP no larger than the app keeps, with any metadata block left in it
 * stripped before it is stored. The first photo of an item is its main one.
 */
export async function addItemPhoto(form: FormData): Promise<PhotoResult> {
  const admin = await requireAdmin();
  const parsed = owner.safeParse({ kind: form.get("kind"), itemId: form.get("itemId") });
  if (!parsed.success) return { ok: false, error: "Item not found." };
  const image = form.get("image");
  const thumb = form.get("thumb");
  if (!(image instanceof Blob) || !(thumb instanceof Blob)) return { ok: false, error: "Choose a photo." };
  if (image.size > PHOTOS.maxImageBytes || thumb.size > PHOTOS.maxThumbBytes) return { ok: false, error: "The photo is too large to keep. Take or choose it again." };
  if (!(await itemExists(parsed.data))) return { ok: false, error: "Item not found." };

  const imageBytes = stripMetadata(new Uint8Array(await image.arrayBuffer()));
  const thumbBytes = stripMetadata(new Uint8Array(await thumb.arrayBuffer()));
  const problem = photoProblem(imageBytes, thumbBytes);
  if (problem) return { ok: false, error: problem };
  const info = imageInfo(imageBytes)!;

  const [{ n }] = await db.select({ n: count() }).from(itemPhotos).where(eq(column(parsed.data), parsed.data.itemId));
  if (!canAddPhoto(n)) return { ok: false, error: `An item keeps ${PHOTOS.maxPerItem} photos. Remove one first.` };

  await db.insert(itemPhotos).values({
    equipmentItemId: parsed.data.kind === "equipment" ? parsed.data.itemId : null,
    stockItemId: parsed.data.kind === "stock" ? parsed.data.itemId : null,
    image: Buffer.from(imageBytes),
    thumb: Buffer.from(thumbBytes),
    mime: info.mime,
    width: info.width,
    height: info.height,
    bytes: imageBytes.length + thumbBytes.length,
    isMain: n === 0,
    createdByUserId: admin.id !== "preview" ? admin.id : null,
  });
  return done();
}

const photoId = z.object({ id: z.string().min(1).max(64) });

async function ownerOf(id: string) {
  const photo = await db.query.itemPhotos.findFirst({
    where: eq(itemPhotos.id, id),
    columns: { id: true, equipmentItemId: true, stockItemId: true, isMain: true },
  });
  if (!photo) return null;
  const o: Owner = photo.equipmentItemId ? { kind: "equipment", itemId: photo.equipmentItemId } : { kind: "stock", itemId: photo.stockItemId! };
  return { photo, owner: o };
}

/** Removes a photo. If it was the main one, the oldest left takes its place. */
export async function removeItemPhoto(input: z.input<typeof photoId>): Promise<PhotoResult> {
  await requireAdmin();
  const parsed = photoId.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Photo not found." };
  const found = await ownerOf(parsed.data.id);
  if (!found) return { ok: false, error: "Photo not found." };
  await db.delete(itemPhotos).where(eq(itemPhotos.id, found.photo.id));
  if (found.photo.isMain) {
    const next = await db.query.itemPhotos.findFirst({ where: eq(column(found.owner), found.owner.itemId), orderBy: [asc(itemPhotos.createdAt)], columns: { id: true } });
    if (next) await db.update(itemPhotos).set({ isMain: true }).where(eq(itemPhotos.id, next.id));
  }
  return done();
}

/** Makes a photo the item's main one: the one lists, pull lists and the report show. */
export async function setMainPhoto(input: z.input<typeof photoId>): Promise<PhotoResult> {
  await requireAdmin();
  const parsed = photoId.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Photo not found." };
  const found = await ownerOf(parsed.data.id);
  if (!found) return { ok: false, error: "Photo not found." };
  if (found.photo.isMain) return { ok: false, error: "That is already the main photo." };
  // One batch, so the item is never left with two main photos or none.
  await db.batch([
    db.update(itemPhotos).set({ isMain: false }).where(and(eq(column(found.owner), found.owner.itemId), ne(itemPhotos.id, found.photo.id))),
    db.update(itemPhotos).set({ isMain: true }).where(eq(itemPhotos.id, found.photo.id)),
  ]);
  return done();
}
