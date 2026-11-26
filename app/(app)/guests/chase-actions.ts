"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { chaseOwners } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/session";
import { loadTermContext } from "@/lib/terms";

export type ChaseResult = { ok: true } | { ok: false; error: string };

/**
 * Puts a brother on the hook for an inviter nobody owns.
 *
 * Term-scoped, because who looks after the chapter channel is a standing
 * arrangement for the year. Making a chair reassign it before every event is how
 * it stops being assigned at all — and an unowned list is one that goes
 * uncollected by default.
 */
export async function setChaseOwner(
  inviterKey: string,
  inviterLabel: string,
  brotherId: string | null,
): Promise<ChaseResult> {
  await requireAdmin();
  const { activeTerm, readOnly } = await loadTermContext();
  if (readOnly || !activeTerm) {
    return { ok: false, error: "Past terms are read-only." };
  }

  const input = z
    .object({
      inviterKey: z.string().min(1).max(200),
      inviterLabel: z.string().min(1).max(200),
      brotherId: z.string().min(1).nullable(),
    })
    .safeParse({ inviterKey, inviterLabel, brotherId });
  if (!input.success) return { ok: false, error: "That is not a valid owner." };

  if (input.data.brotherId === null) {
    await db
      .delete(chaseOwners)
      .where(
        and(
          eq(chaseOwners.termId, activeTerm.id),
          eq(chaseOwners.inviterKey, input.data.inviterKey),
        ),
      );
  } else {
    const values = {
      inviterLabel: input.data.inviterLabel,
      brotherId: input.data.brotherId,
      assignedAt: new Date(),
    };
    await db
      .insert(chaseOwners)
      .values({
        termId: activeTerm.id,
        inviterKey: input.data.inviterKey,
        ...values,
      })
      .onConflictDoUpdate({
        target: [chaseOwners.termId, chaseOwners.inviterKey],
        set: values,
      });
  }

  revalidatePath("/guests/unpaid");
  revalidatePath("/guests");
  return { ok: true };
}
