"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { applyPostsUpcoming, applyTariffUpcoming } from "@/lib/apply-upcoming-data";
import { requireAdmin } from "@/lib/session";
import { operatorFor } from "@/lib/operator";
import { acknowledgeSection, applyDocument, keepApp, removeChairFromChain, resolveChange, saveStandardItem, type Resolved } from "@/lib/sync";

const Key = z.string().min(1).max(160);
const Reason = z.string().trim().max(300).nullable();
const Fields = z.record(z.string().max(60), z.union([z.string().max(2000), z.number().finite(), z.boolean(), z.null()])).refine((f) => Object.keys(f).length <= 20);

// The operator is who pressed the button — never the term's chair by default.
const operatorOf = (admin: { id: string }) => operatorFor(admin.id);

function refresh() {
  revalidatePath("/", "layout");
}

/** Takes the document's side of one difference. */
export async function applyDocumentAction(dataset: string, key: string, reason: string | null): Promise<Resolved> {
  const admin = await requireAdmin();
  const parsed = z.object({ dataset: Key, key: Key, reason: Reason }).safeParse({ dataset, key, reason });
  if (!parsed.success) return { ok: false, error: "That difference could not be read." };
  const result = await applyDocument(parsed.data.dataset, parsed.data.key, parsed.data.reason, await operatorOf(admin));
  refresh();
  return result;
}

/** Keeps the app's side: the difference becomes text to paste into the document. */
export async function keepAppAction(dataset: string, key: string): Promise<Resolved> {
  await requireAdmin();
  const parsed = z.object({ dataset: Key, key: Key }).safeParse({ dataset, key });
  if (!parsed.success) return { ok: false, error: "That difference could not be read." };
  const result = await keepApp(parsed.data.dataset, parsed.data.key);
  refresh();
  return result;
}

/** Adds, amends or removes one item of a standard; returns what to paste into the document. */
export async function saveStandardAction(dataset: string, originalKey: string | null, fields: Record<string, string | number | boolean | null> | null, reason: string | null): Promise<Resolved> {
  const admin = await requireAdmin();
  const parsed = z.object({ dataset: Key, originalKey: Key.nullable(), fields: Fields.nullable(), reason: Reason }).safeParse({ dataset, originalKey, fields, reason });
  if (!parsed.success) return { ok: false, error: "Some of those values are not allowed." };
  const result = await saveStandardItem(parsed.data.dataset, parsed.data.originalKey, parsed.data.fields, parsed.data.reason, await operatorOf(admin));
  refresh();
  return result;
}

export type ApplyResult = { ok: true; changed: number; skipped: number } | { ok: false; error: string };

/** Brings upcoming events into line with a standard, touching only what was acknowledged. */
export async function applyUpcomingAction(dataset: "job-posts" | "tariff", acknowledged: string[], seen: string): Promise<ApplyResult> {
  const admin = await requireAdmin();
  const parsed = z.object({ dataset: z.enum(["job-posts", "tariff"]), acknowledged: z.array(Key).max(500), seen: z.string().regex(/^[0-9a-f]{16}$/) }).safeParse({ dataset, acknowledged, seen });
  if (!parsed.success) return { ok: false, error: "That could not be applied." };
  try {
    const result =
      parsed.data.dataset === "job-posts"
        ? await applyPostsUpcoming(parsed.data.acknowledged, admin.id === "preview" ? null : admin.id, parsed.data.seen)
        : await applyTariffUpcoming(parsed.data.acknowledged, parsed.data.seen);
    return { ok: true, ...result };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  } finally {
    refresh();
  }
}

/** The app matches a Manual section that changed: its text becomes the baseline. */
export async function acknowledgeSectionAction(key: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = await requireAdmin();
  if (!Key.safeParse(key).success) return { ok: false, error: "No such section." };
  const result = await acknowledgeSection(key, await operatorFor(admin.id));
  refresh();
  return result;
}

/** Closes a waiting Change Log item by hand, with a one-line reason: kept with who and when. */
export async function removeChairAction(chair: string, reason: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = await requireAdmin();
  const parsed = z
    .object({ chair: z.string().trim().min(3).max(120), reason: z.string().trim().min(8, "Say why in a line: it is kept with the removal.").max(200) })
    .safeParse({ chair, reason });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const result = await removeChairFromChain(parsed.data.chair, parsed.data.reason, await operatorOf(admin));
  refresh();
  return result;
}

export async function resolveChangeAction(id: string, reason: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = await requireAdmin();
  const parsed = z
    .object({ id: Key, reason: z.string().trim().min(8, "Say why in a line: it is kept with the change.").max(200) })
    .safeParse({ id, reason });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const result = await resolveChange(parsed.data.id, parsed.data.reason, await operatorOf(admin));
  refresh();
  return result;
}
