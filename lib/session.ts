import "server-only";

import { eq } from "drizzle-orm";
import type { Route } from "next";

import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";

/**
 * A signed-in operator for a local smoke run, and nothing else.
 *
 * The smoke test drives a real browser through every route, and every route is
 * behind Google OAuth, which a headless browser cannot complete. Previously this
 * was solved by hand-editing this file before each run and remembering to undo
 * it — a bypass one forgotten `git add` away from production.
 *
 * So it is written down instead, with two locks:
 *
 *   1. It does nothing unless `SMOKE_OPERATOR_EMAIL` is set, which no deployment
 *      sets and no `.env` in the repo contains.
 *   2. It refuses outright on Vercel, which always sets `VERCEL`. Setting the
 *      variable there by mistake fails closed rather than opening the app.
 *
 * The email must already be a real user row: this skips the OAuth round trip,
 * never the allowlist.
 */
async function smokeOperator() {
  const email = process.env.SMOKE_OPERATOR_EMAIL;
  if (!email) return null;

  if (process.env.VERCEL) {
    throw new Error(
      "SMOKE_OPERATOR_EMAIL is set on a Vercel deployment. Remove it — it is a local testing shim, never a deployment setting.",
    );
  }

  const row = await db.query.users.findFirst({
    where: eq(users.email, email),
    with: { brother: true },
  });
  if (!row) {
    throw new Error(
      `SMOKE_OPERATOR_EMAIL is set to ${email}, which is not an operator. Seed or invite it first.`,
    );
  }

  // Shaped exactly like the session callback in lib/auth.ts, so every caller
  // sees one type and the shim cannot drift away from the real thing.
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    image: row.image,
    role: row.role,
    brotherId: row.brotherId,
    brotherName: row.brother?.name ?? null,
    active: row.active,
    onboarded: Boolean(row.onboardedAt),
  };
}

/*
 * Auth.js and `next/navigation` are loaded only past the shim. Both reach for
 * React's client contexts as they load, which do not exist under the
 * `react-server` condition the scripts run with; `check:past-term` calls the
 * real server actions from one, signed in through the shim, and never gets
 * this far.
 */
async function sendTo(path: Route): Promise<never> {
  const { redirect } = await import("next/navigation");
  return redirect(path);
}

/** Every screen is behind the allowlist. Redirects rather than throwing. */
export async function requireOperator() {
  const shim = await smokeOperator();
  if (shim) return shim;

  const { auth } = await import("@/lib/auth");
  const session = await auth();
  if (!session?.user) return sendTo("/sign-in");
  // Access was revoked while the session was still live.
  if (session.user.active === false) return sendTo("/sign-in?revoked=1");
  return session.user;
}

export async function requireAdmin() {
  const user = await requireOperator();
  if (user.role !== "ADMIN") return sendTo("/");
  return user;
}
