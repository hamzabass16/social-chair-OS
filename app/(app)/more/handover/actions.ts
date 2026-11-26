"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { externalAccounts, handoverItems, handovers } from "@/lib/db/schema";
import { currentHandoverId, settleCompletion } from "@/lib/handover";
import { HANDOVER_GROUPS } from "@/lib/seed-data/handover-items";
import { requireAdmin } from "@/lib/session";

export type HandoverResult = { ok: true } | { ok: false; error: string };

/*
 * Edits touch the current handover only; a past one is history. The outgoing
 * chair is the one expected to edit, but operators are accounts, not brothers,
 * so any ADMIN may.
 */
async function openItem(itemId: string) {
  const current = await currentHandoverId();
  if (!current) return null;
  return (await db.query.handoverItems.findFirst({ where: and(eq(handoverItems.id, itemId), eq(handoverItems.handoverId, current)) })) ?? null;
}

function refresh() {
  revalidatePath("/more/handover");
  revalidatePath("/more/accounts");
  revalidatePath("/more");
  revalidatePath("/");
}

const Id = z.string().min(1).max(64);

export async function setHandoverItem(itemId: string, done: boolean): Promise<HandoverResult> {
  const admin = await requireAdmin();
  if (!Id.safeParse(itemId).success || typeof done !== "boolean") return { ok: false, error: "No such step." };
  const item = await openItem(itemId);
  if (!item) return { ok: false, error: "That step is not on the current handover." };

  await db
    .update(handoverItems)
    .set({ done, doneAt: done ? new Date() : null, doneByUserId: done && admin.id !== "preview" ? admin.id : null })
    .where(eq(handoverItems.id, item.id));

  // An account's step done is the account handed over: its owner follows.
  if (item.accountId) {
    const record = await db.query.handovers.findFirst({ where: eq(handovers.id, item.handoverId) });
    if (record) {
      await db
        .update(externalAccounts)
        .set({ ownerBrotherId: done ? record.incomingBrotherId : record.outgoingBrotherId, updatedAt: new Date() })
        .where(eq(externalAccounts.id, item.accountId));
    }
  }
  await settleCompletion(item.handoverId);
  refresh();
  return { ok: true };
}

const Text = z.object({
  title: z.string().trim().min(1, "Give the step a title.").max(160),
  why: z.string().trim().max(1000),
  group: z.enum(HANDOVER_GROUPS),
});

export async function addHandoverItem(input: { title: string; why: string; group: string }): Promise<HandoverResult> {
  await requireAdmin();
  const parsed = Text.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const current = await currentHandoverId();
  if (!current) return { ok: false, error: "There is no handover open." };
  const last = await db.query.handoverItems.findMany({ where: eq(handoverItems.handoverId, current), columns: { sortOrder: true } });
  await db.insert(handoverItems).values({
    handoverId: current,
    ...parsed.data,
    sortOrder: Math.max(-1, ...last.map((row) => row.sortOrder)) + 1,
  });
  await settleCompletion(current);
  refresh();
  return { ok: true };
}

export async function editHandoverItem(itemId: string, input: { title: string; why: string; group: string }): Promise<HandoverResult> {
  await requireAdmin();
  const parsed = Text.safeParse(input);
  if (!parsed.success || !Id.safeParse(itemId).success) return { ok: false, error: parsed.error?.issues[0].message ?? "No such step." };
  const item = await openItem(itemId);
  if (!item) return { ok: false, error: "That step is not on the current handover." };
  if (item.templateKey && !item.accountId) return { ok: false, error: "This step is the handover standard's: change it in Settings → Standards, and the open handover follows." };
  await db.update(handoverItems).set(parsed.data).where(eq(handoverItems.id, item.id));
  refresh();
  return { ok: true };
}

export async function removeHandoverItem(itemId: string): Promise<HandoverResult> {
  await requireAdmin();
  if (!Id.safeParse(itemId).success) return { ok: false, error: "No such step." };
  const item = await openItem(itemId);
  if (!item) return { ok: false, error: "That step is not on the current handover." };
  if (item.templateKey && !item.accountId) return { ok: false, error: "This step is the handover standard's: change it in Settings → Standards, and the open handover follows." };
  await db.delete(handoverItems).where(eq(handoverItems.id, item.id));
  await settleCompletion(item.handoverId);
  refresh();
  return { ok: true };
}
