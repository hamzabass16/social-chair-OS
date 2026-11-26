import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { desc, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { accessRequests, allowedEmails, users } from "@/lib/db/schema";
import type { UserRole } from "@/lib/db/schema";
import { consumeRateLimit } from "@/lib/rate-limit";

/**
 * Someone signed in with Google and is not on the allowlist.
 *
 * They get a way to ask rather than a wall. No session is created and no `User`
 * row exists for them: the request screen is reached with a capability token, so
 * a stranger's name and email never travel in a URL and never enter the
 * operators table.
 */

/** The link is for finishing a request now, not for coming back next week. */
const TOKEN_TTL_MINUTES = 30;

const hash = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export type RequestOutcome =
  | { kind: "created" | "pending" | "denied"; token: string }
  | { kind: "rate-limited" };

/**
 * Files or refreshes a request, and mints a token for the screen.
 *
 * Rate limited on both the email and the caller's address. This is the app's
 * first surface reachable by anyone with a Google account — a small surface, but
 * newly public, and it writes a row.
 */
export async function fileAccessRequest(input: {
  email: string;
  name: string | null;
  googleSub: string | null;
  pictureUrl: string | null;
  ip: string | null;
}): Promise<RequestOutcome> {
  const email = input.email.trim().toLowerCase();

  const perEmail = await consumeRateLimit({
    key: `access-request:email:${email}`,
    limit: 5,
    windowSeconds: 60 * 60,
  });
  if (!perEmail.allowed) return { kind: "rate-limited" };

  if (input.ip) {
    const perIp = await consumeRateLimit({
      key: `access-request:ip:${input.ip}`,
      limit: 20,
      windowSeconds: 60 * 60,
    });
    if (!perIp.allowed) return { kind: "rate-limited" };
  }

  const token = randomBytes(32).toString("base64url");
  const tokenFields = {
    tokenHash: hash(token),
    tokenExpiresAt: new Date(Date.now() + TOKEN_TTL_MINUTES * 60_000),
  };

  const existing = await db.query.accessRequests.findFirst({
    where: eq(accessRequests.email, email),
  });

  if (existing) {
    // A decision stands. Signing in again refreshes the token so the screen can
    // be read, but never resets a denial to pending — otherwise "denied" would
    // mean "denied until they try again".
    await db
      .update(accessRequests)
      .set({
        ...tokenFields,
        name: input.name ?? existing.name,
        pictureUrl: input.pictureUrl ?? existing.pictureUrl,
        googleSub: input.googleSub ?? existing.googleSub,
      })
      .where(eq(accessRequests.id, existing.id));

    return {
      kind: existing.status === "DENIED" ? "denied" : "pending",
      token,
    };
  }

  await db.insert(accessRequests).values({
    email,
    name: input.name,
    googleSub: input.googleSub,
    pictureUrl: input.pictureUrl,
    ...tokenFields,
  });

  return { kind: "created", token };
}

/** The request a token stands for, or null if it is wrong or stale. */
export async function readAccessRequestByToken(token: string) {
  if (!token) return null;
  const row = await db.query.accessRequests.findFirst({
    where: eq(accessRequests.tokenHash, hash(token)),
  });
  if (!row) return null;
  if (!row.tokenExpiresAt || row.tokenExpiresAt.getTime() < Date.now()) {
    return null;
  }
  return row;
}

/** The note the requester adds after seeing what Google handed over. */
export async function attachNote(token: string, note: string) {
  const row = await readAccessRequestByToken(token);
  if (!row || row.status !== "PENDING") return false;
  await db
    .update(accessRequests)
    .set({ note: note.trim() || null })
    .where(eq(accessRequests.id, row.id));
  return true;
}

export async function loadAccessRequests() {
  return db.query.accessRequests.findMany({
    orderBy: [desc(accessRequests.requestedAt)],
    with: { decidedBy: { columns: { name: true, email: true } } },
  });
}

export async function countPendingRequests() {
  const rows = await db.query.accessRequests.findMany({
    where: eq(accessRequests.status, "PENDING"),
    columns: { id: true },
  });
  return rows.length;
}

/**
 * Approving is what actually grants access: it writes the `AllowedEmail` row, at
 * the chosen role. The request row is the audit trail, not the permission.
 */
export async function approveAccessRequest(
  id: string,
  role: UserRole,
  deciderId: string,
) {
  const row = await db.query.accessRequests.findFirst({
    where: eq(accessRequests.id, id),
  });
  if (!row) return false;

  /*
   * All three together, or none.
   *
   * Sequentially, a failure after the first granted access while the request
   * still read PENDING forever; a failure after the second granted it with no
   * audit trail of who approved it or when. Access decisions are the one place
   * in this app where a half-applied write is a security record that disagrees
   * with reality.
   */
  await db.batch([
    db
      .insert(allowedEmails)
      .values({ email: row.email, role, invitedBy: deciderId })
      .onConflictDoUpdate({
        target: allowedEmails.email,
        set: { role, invitedBy: deciderId },
      }),
    // An operator whose access was previously revoked has an inactive row;
    // letting them back in has to reactivate it or the allowlist entry does
    // nothing.
    db
      .update(users)
      .set({ active: true, role })
      .where(eq(users.email, row.email)),
    db
      .update(accessRequests)
      .set({
        status: "APPROVED",
        decidedByUserId: deciderId,
        decidedAt: new Date(),
        tokenHash: null,
        tokenExpiresAt: null,
      })
      .where(eq(accessRequests.id, id)),
  ]);

  return true;
}

export async function denyAccessRequest(
  id: string,
  deciderId: string,
  decisionNote: string | null,
) {
  /*
   * `returning()` so this can say `false` like its sibling above.
   *
   * It returned `true` unconditionally whether or not a row matched, so the
   * caller's "That request no longer exists." was unreachable on this path
   * only. Two admins on the same screen: one re-files the request, the other
   * presses Deny, gets a green result, and the request is still pending on
   * refresh.
   */
  const [denied] = await db
    .update(accessRequests)
    .set({
      status: "DENIED",
      decidedByUserId: deciderId,
      decidedAt: new Date(),
      decisionNote,
      tokenHash: null,
      tokenExpiresAt: null,
    })
    .where(eq(accessRequests.id, id))
    .returning({ id: accessRequests.id });

  return Boolean(denied);
}
