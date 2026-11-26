"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { addGreen, decideGreens } from "@/lib/greens";
import { requireAdmin } from "@/lib/session";

export type GreensResult = { ok: true } | { ok: false; error: string };

const Decision = z.object({
  ids: z.array(z.string().min(1).max(64)).min(1).max(500),
  status: z.enum(["APPROVED", "DENIED", "PENDING"]),
});

/** Approve, deny, or send back to review. Denied is the denylist: never asked about again. */
export async function decideGreensAction(ids: string[], status: string): Promise<GreensResult> {
  const admin = await requireAdmin();
  const parsed = Decision.safeParse({ ids, status });
  if (!parsed.success) return { ok: false, error: "Pick at least one name and a decision." };
  await decideGreens(parsed.data.ids, parsed.data.status, admin.id === "preview" ? null : admin.id);
  revalidatePath("/more/greens");
  revalidatePath("/reference/greens");
  return { ok: true };
}

/** An ADMIN adds a name: drawn at once; Sync review hands over the line for The Greens in Drive. */
export async function addGreenAction(name: string): Promise<GreensResult> {
  const admin = await requireAdmin();
  const parsed = z.string().trim().min(1, "Write the name.").max(60).safeParse(name);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const result = await addGreen(parsed.data, admin.id === "preview" ? null : admin.id);
  if (!result.ok) return result;
  revalidatePath("/more/greens");
  revalidatePath("/more/sync");
  return { ok: true };
}
