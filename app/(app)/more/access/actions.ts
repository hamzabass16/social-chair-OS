"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  approveAccessRequest,
  denyAccessRequest,
} from "@/lib/access-requests";
import { db } from "@/lib/db";
import { allowedEmails, users } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/session";

export type AccessResult = { ok: true } | { ok: false; error: string };

const emailInput = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("That is not a valid email address."));

const roleInput = z.enum(["ADMIN", "VIEWER"]);

/**
 * The chapter must never be locked out of its own app.
 *
 * An ADMIN is "active" only if they have actually signed in and have not been
 * deactivated — a pending invitation cannot hold the door open, because nobody
 * can use it yet. Every mutation below is checked against this, server-side,
 * regardless of what the UI allowed.
 */
async function activeAdminEmails() {
  const allowed = await db.query.allowedEmails.findMany({
    where: eq(allowedEmails.role, "ADMIN"),
  });
  const operators = await db.query.users.findMany({
    where: eq(users.active, true),
  });
  const signedIn = new Set(operators.map((user) => user.email.toLowerCase()));
  return allowed
    .map((row) => row.email.toLowerCase())
    .filter((email) => signedIn.has(email));
}

export async function addAllowedEmail(
  rawEmail: string,
  rawRole: string,
): Promise<AccessResult> {
  const admin = await requireAdmin();

  const email = emailInput.safeParse(rawEmail);
  if (!email.success) return { ok: false, error: email.error.issues[0].message };
  const role = roleInput.safeParse(rawRole);
  if (!role.success) return { ok: false, error: "Pick a role." };

  const existing = await db.query.allowedEmails.findFirst({
    where: eq(allowedEmails.email, email.data),
  });
  if (existing) {
    return { ok: false, error: `${email.data} already has access.` };
  }

  await db.insert(allowedEmails).values({
    email: email.data,
    role: role.data,
    invitedBy: admin.id === "preview" ? null : admin.id,
  });

  revalidatePath("/more/access");
  return { ok: true };
}

export async function setAllowedRole(
  id: string,
  rawRole: string,
): Promise<AccessResult> {
  await requireAdmin();

  const role = roleInput.safeParse(rawRole);
  if (!role.success) return { ok: false, error: "Pick a role." };

  const row = await db.query.allowedEmails.findFirst({
    where: eq(allowedEmails.id, id),
  });
  if (!row) return { ok: false, error: "That entry no longer exists." };

  if (row.role === "ADMIN" && role.data === "VIEWER") {
    const admins = await activeAdminEmails();
    const remaining = admins.filter(
      (email) => email !== row.email.toLowerCase(),
    );
    if (remaining.length === 0) {
      return {
        ok: false,
        error:
          "That is the last admin who has signed in. Add another admin and have them sign in before stepping down, or nobody can manage access.",
      };
    }
  }

  await db
    .update(allowedEmails)
    .set({ role: role.data })
    .where(eq(allowedEmails.id, id));

  // Keep the operator record in step so the change takes effect immediately.
  await db
    .update(users)
    .set({ role: role.data })
    .where(eq(users.email, row.email));

  revalidatePath("/more/access");
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Revoking removes the allowlist row and **deactivates** any linked operator
 * rather than deleting it: `AllowedEmail.invitedBy` and `BannedPerson`'s
 * `addedBy` and `removedBy` reference users, and deleting orphans the audit trail.
 */
export async function revokeAccess(id: string): Promise<AccessResult> {
  await requireAdmin();

  const row = await db.query.allowedEmails.findFirst({
    where: eq(allowedEmails.id, id),
  });
  if (!row) return { ok: false, error: "That entry no longer exists." };

  if (row.role === "ADMIN") {
    const admins = await activeAdminEmails();
    const remaining = admins.filter(
      (email) => email !== row.email.toLowerCase(),
    );
    if (remaining.length === 0) {
      return {
        ok: false,
        error:
          "That is the last admin who has signed in. Removing it would lock everyone out of access management.",
      };
    }
  }

  await db.delete(allowedEmails).where(eq(allowedEmails.id, id));
  await db
    .update(users)
    .set({ active: false })
    .where(eq(users.email, row.email));

  revalidatePath("/more/access");
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Who would still hold admin if this entry went — named in the confirmation. */
export async function adminsAfterRemoving(email: string) {
  await requireAdmin();
  const admins = await activeAdminEmails();
  return admins.filter((candidate) => candidate !== email.toLowerCase());
}

/**
 * Approves or declines a request to join.
 *
 * Approving is the only thing that grants anything: it writes the AllowedEmail
 * row at the chosen role. The request row is the record of who asked and who
 * decided, which is the part that has to outlive both of them.
 */
export async function decideAccessRequest(
  id: string,
  decision: "APPROVE" | "DENY",
  role: "ADMIN" | "VIEWER",
  decisionNote: string | null,
): Promise<AccessResult> {
  const admin = await requireAdmin();

  const input = z
    .object({
      id: z.string().min(1),
      decision: z.enum(["APPROVE", "DENY"]),
      role: roleInput,
      decisionNote: z.string().max(500).nullable(),
    })
    .safeParse({ id, decision, role, decisionNote });
  if (!input.success) return { ok: false, error: "That decision is not valid." };

  const done =
    input.data.decision === "APPROVE"
      ? await approveAccessRequest(input.data.id, input.data.role, admin.id)
      : await denyAccessRequest(
          input.data.id,
          admin.id,
          input.data.decisionNote,
        );

  if (!done) return { ok: false, error: "That request no longer exists." };

  revalidatePath("/more/access");
  revalidatePath("/more");
  revalidatePath("/", "layout");
  return { ok: true };
}
