"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { documentSettings, syncedDocuments } from "@/lib/db/schema";
import { DRIVE_FOLDERS, REFERENCE_DOCS } from "@/lib/reference/documents";
import { requireAdmin } from "@/lib/session";

export type DocumentResult = { ok: true } | { ok: false; error: string };

// A Drive id, or the document's link: the id is taken from it.
const DriveId = z
  .string()
  .trim()
  .transform((value) => value.match(/\/d\/([A-Za-z0-9_-]{20,64})/)?.[1] ?? value)
  .refine((value) => /^[A-Za-z0-9_-]{20,64}$/.test(value), "Paste the document's link or its Drive id.");

/** Points a synced document at another Drive file. The next sync reads it. */
export async function setDriveId(slug: string, input: string): Promise<DocumentResult> {
  const admin = await requireAdmin();
  if (!REFERENCE_DOCS.some((doc) => doc.slug === slug && doc.syncFromDrive)) return { ok: false, error: "No such synced document." };
  const parsed = DriveId.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const values = { driveFileId: parsed.data, updatedAt: new Date(), updatedByUserId: admin.id === "preview" ? null : admin.id };
  await db.insert(documentSettings).values({ slug, ...values }).onConflictDoUpdate({ target: documentSettings.slug, set: values });
  await db.update(syncedDocuments).set({ replacementFileId: null, replacementReason: null }).where(eq(syncedDocuments.slug, slug));
  revalidatePath("/", "layout");
  return { ok: true };
}

// A folder's link, or its id: the id is taken from the link.
const FolderId = z
  .string()
  .trim()
  .transform((value) => value.match(/\/folders\/([A-Za-z0-9_-]{20,64})/)?.[1] ?? value)
  .refine((value) => /^[A-Za-z0-9_-]{20,64}$/.test(value), "Paste the folder's link or its Drive id.");

/** Points a linked folder at another Drive folder. Nothing syncs it: the app only links there. */
export async function setFolderId(slug: string, input: string): Promise<DocumentResult> {
  const admin = await requireAdmin();
  if (!DRIVE_FOLDERS.some((folder) => folder.slug === slug)) return { ok: false, error: "No such folder." };
  const parsed = FolderId.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const values = { driveFileId: parsed.data, updatedAt: new Date(), updatedByUserId: admin.id === "preview" ? null : admin.id };
  await db.insert(documentSettings).values({ slug, ...values }).onConflictDoUpdate({ target: documentSettings.slug, set: values });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Switches to the replacement the last sync found. */
export async function switchToReplacement(slug: string): Promise<DocumentResult> {
  await requireAdmin();
  const row = await db.query.syncedDocuments.findFirst({ where: eq(syncedDocuments.slug, slug) });
  if (!row?.replacementFileId) return { ok: false, error: "There is no replacement to switch to." };
  return setDriveId(slug, row.replacementFileId);
}
