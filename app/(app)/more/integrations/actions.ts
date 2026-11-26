"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { brothers, integrations } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/session";

export type IntegrationResult = { ok: true } | { ok: false; error: string };

const blank = (value: string) => value || null;
const Integration = z.object({
  systemName: z.string().trim().max(80).transform(blank),
  url: z
    .string()
    .trim()
    .max(500)
    .refine((value) => value === "" || /^https?:\/\/\S+$/i.test(value), "A link starts with https://.")
    .transform(blank),
  ownerBrotherId: z.string().min(1).max(64).nullable(),
  ownerName: z.string().trim().max(80).transform(blank),
  ownerContact: z.string().trim().max(200).transform(blank),
  notes: z.string().trim().max(2000).transform(blank),
});
export type IntegrationInput = z.input<typeof Integration>;

/** Who runs an outside system is data: a new owner is an edit here, never a code change. */
export async function saveIntegration(key: string, input: IntegrationInput): Promise<IntegrationResult> {
  const admin = await requireAdmin();
  if (!z.enum(["ticketing"]).safeParse(key).success) return { ok: false, error: "No such integration." };
  const parsed = Integration.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  if (parsed.data.ownerBrotherId && !(await db.query.brothers.findFirst({ where: eq(brothers.id, parsed.data.ownerBrotherId), columns: { id: true } }))) {
    return { ok: false, error: "That brother is not on the roster." };
  }
  const values = { ...parsed.data, updatedAt: new Date(), updatedByUserId: admin.id === "preview" ? null : admin.id };
  await db.insert(integrations).values({ key, ...values }).onConflictDoUpdate({ target: integrations.key, set: values });
  revalidatePath("/more/integrations");
  return { ok: true };
}
