"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { brothers, externalAccounts, handoverItems, handovers } from "@/lib/db/schema";
import { accountItems, currentHandoverId, settleCompletion } from "@/lib/handover";
import { requireAdmin } from "@/lib/session";

export type AccountResult = { ok: true } | { ok: false; error: string };

// Rendered as a link: http(s) only, so a typed "javascript:" never becomes one.
const Url = z
  .string()
  .trim()
  .max(500)
  .refine((value) => value === "" || /^https?:\/\/[^\s]+$/i.test(value), "A link starts with https://.")
  .transform((value) => value || null);

const Account = z.object({
  name: z.string().trim().min(1, "Name the account.").max(80),
  purpose: z.string().trim().min(1, "Say what it does.").max(400),
  kind: z.enum(["APP", "ROLE"]),
  url: Url,
  notes: z.string().trim().max(1000).transform((value) => value || null),
  ownerBrotherId: z.string().min(1).max(64).nullable(),
});
export type AccountInput = z.input<typeof Account>;

async function validOwner(id: string | null) {
  return !id || Boolean(await db.query.brothers.findFirst({ where: eq(brothers.id, id), columns: { id: true } }));
}

function refresh() {
  revalidatePath("/more/accounts");
  revalidatePath("/more/handover");
}

export async function saveAccount(id: string | null, input: AccountInput): Promise<AccountResult> {
  await requireAdmin();
  const parsed = Account.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  if (!(await validOwner(parsed.data.ownerBrotherId))) return { ok: false, error: "That brother is not on the roster." };

  if (id) {
    if (!z.string().min(1).max(64).safeParse(id).success) return { ok: false, error: "No such account." };
    await db.update(externalAccounts).set({ ...parsed.data, updatedAt: new Date() }).where(eq(externalAccounts.id, id));
    refresh();
    return { ok: true };
  }

  const existing = await db.query.externalAccounts.findMany({ columns: { sortOrder: true } });
  const [account] = await db
    .insert(externalAccounts)
    .values({ ...parsed.data, sortOrder: Math.max(-1, ...existing.map((row) => row.sortOrder)) + 1 })
    .returning();
  // An account added mid-handover belongs on it: the checklist reads the list.
  const current = await currentHandoverId();
  const open = current ? await db.query.handovers.findFirst({ where: eq(handovers.id, current) }) : null;
  if (open && !open.completedAt) {
    const items = await db.query.handoverItems.findMany({ where: eq(handoverItems.handoverId, open.id), columns: { sortOrder: true } });
    const next = Math.max(-1, ...items.map((row) => row.sortOrder)) + 1;
    await db.insert(handoverItems).values(accountItems(account).map((item, index) => ({ ...item, handoverId: open.id, sortOrder: next + index })));
    await settleCompletion(open.id);
  }
  refresh();
  return { ok: true };
}

/** Retired, never deleted: past handovers name it. */
export async function retireAccount(id: string, retired: boolean): Promise<AccountResult> {
  await requireAdmin();
  if (!z.string().min(1).max(64).safeParse(id).success || typeof retired !== "boolean") return { ok: false, error: "No such account." };
  await db
    .update(externalAccounts)
    .set({ retiredAt: retired ? new Date() : null, updatedAt: new Date() })
    .where(eq(externalAccounts.id, id));
  refresh();
  return { ok: true };
}
