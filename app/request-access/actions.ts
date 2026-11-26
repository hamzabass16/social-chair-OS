"use server";

import { z } from "zod";

import { attachNote } from "@/lib/access-requests";
import { consumeRateLimit } from "@/lib/rate-limit";

/**
 * Adds a note to a pending request.
 *
 * Unauthenticated by necessity — the whole point is that this person has no
 * account — so the token is the only authority, and it is rate limited on its
 * own so a leaked one cannot be used to write endlessly. It can only ever set
 * the note on a PENDING request; it grants nothing and reveals nothing.
 */
/**
 * Attaches the optional note to a pending request.
 *
 * **Every failure now carries a reason.** This returned a bare `{ ok: boolean }`,
 * so the screen had nothing to say and said "Sent" instead. The commonest
 * failure is the least visible one — the token lives 30 minutes, and someone
 * who writes a paragraph, gets distracted, and comes back has an expired one.
 */
export async function saveRequestNote(
  token: string,
  note: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const input = z
    .object({ token: z.string().min(10).max(200), note: z.string().max(500) })
    .safeParse({ token, note });
  if (!input.success) {
    return { ok: false, error: "That note could not be read." };
  }

  const limit = await consumeRateLimit({
    key: `access-request-note:${input.data.token.slice(0, 24)}`,
    limit: 10,
    windowSeconds: 60 * 10,
  });
  if (!limit.allowed) {
    return { ok: false, error: "Too many attempts. Wait a few minutes." };
  }

  const written = await attachNote(input.data.token, input.data.note);
  if (!written) {
    return {
      ok: false,
      error:
        "This link has expired, so the note was not saved. Sign in again to start a fresh request.",
    };
  }
  return { ok: true };
}
