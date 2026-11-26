import "server-only";

import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { eq } from "drizzle-orm";
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

import { fileAccessRequest } from "@/lib/access-requests";
import { db } from "@/lib/db";
import {
  accounts,
  allowedEmails,
  sessions,
  settings,
  terms,
  users,
  verificationTokens,
} from "@/lib/db/schema";
import type { UserRole } from "@/lib/db/schema";

const normalise = (email: string) => email.trim().toLowerCase();

/**
 * The caller's address, for rate limiting. Vercel sets `x-forwarded-for`; the
 * first entry is the client. Absent locally, which is fine — the email limit
 * still applies.
 */
async function callerAddress() {
  try {
    const { headers } = await import("next/headers");
    const list = await headers();
    const forwarded = list.get("x-forwarded-for");
    return forwarded?.split(",")[0]?.trim() || null;
  } catch {
    return null;
  }
}

/**
 * The chair who owns the deployment. Lets a fresh Vercel install admit its first
 * operator before the allowlist has any rows in it — the handover path when the
 * seed script has not been run.
 */
function bootstrapEmail() {
  const value = process.env.BOOTSTRAP_ADMIN_EMAIL;
  return value ? normalise(value) : null;
}

async function isAllowed(email: string) {
  // A deactivated operator is refused even if the bootstrap address matches:
  // revoking access has to actually revoke it.
  const operator = await db.query.users.findFirst({
    where: eq(users.email, email),
  });
  if (operator && !operator.active) return false;

  if (email === bootstrapEmail()) return true;
  const row = await db.query.allowedEmails.findFirst({
    where: eq(allowedEmails.email, email),
  });
  return Boolean(row);
}

/** Settings is a singleton and every screen is term-scoped, so both must exist. */
async function ensureChapterBootstrapped() {
  const existingSettings = await db.query.settings.findFirst();
  if (!existingSettings) {
    await db
      .insert(settings)
      .values({ houseName: "the house", houseCapacity: 500 });
  }

  const existingTerm = await db.query.terms.findFirst();
  if (!existingTerm) {
    // Academic year: September through August.
    const now = new Date();
    const startYear = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
    await db.insert(terms).values({
      label: `${startYear}-${String(startYear + 1).slice(2)}`,
      startsOn: `${startYear}-09-01`,
      endsOn: `${startYear + 1}-08-31`,
      isActive: true,
    });
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: DrizzleAdapter(db, {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens,
  }),
  providers: [Google],
  pages: { signIn: "/sign-in", error: "/sign-in" },
  callbacks: {
    /**
     * Returning a URL rather than `false` is what turns the old dead end into a
     * path. An unrecognised account gets a request screen; the sign-in itself
     * still fails, so no session and no `User` row are created for a stranger.
     */
    async signIn({ user, profile }) {
      if (!user.email) return false;
      const email = normalise(user.email);
      if (await isAllowed(email)) return true;

      // A revoked operator is a different case from a newcomer, and must not be
      // offered a self-service way back in.
      const operator = await db.query.users.findFirst({
        where: eq(users.email, email),
      });
      if (operator && !operator.active) return "/sign-in?error=revoked";

      const outcome = await fileAccessRequest({
        email,
        name: user.name ?? null,
        googleSub: typeof profile?.sub === "string" ? profile.sub : null,
        pictureUrl: user.image ?? null,
        ip: await callerAddress(),
      });

      if (outcome.kind === "rate-limited") {
        return "/sign-in?error=throttled";
      }
      return `/request-access?t=${outcome.token}`;
    },
    async session({ session, user }) {
      const row = await db.query.users.findFirst({
        where: eq(users.id, user.id),
        with: { brother: true },
      });
      session.user.id = user.id;
      session.user.role = (row?.role ?? "VIEWER") as UserRole;
      session.user.brotherId = row?.brotherId ?? null;
      session.user.brotherName = row?.brother?.name ?? null;
      session.user.active = row?.active ?? true;
      session.user.onboarded = Boolean(row?.onboardedAt);
      return session;
    },
  },
  events: {
    /**
     * The adapter inserts operators with the VIEWER default. Promote here: the
     * first operator to sign in is the current Social Chair and owns the app.
     */
    async createUser({ user }) {
      if (!user.id || !user.email) return;
      const email = normalise(user.email);
      const operatorCount = await db.$count(users);
      const allowed = await db.query.allowedEmails.findFirst({
        where: eq(allowedEmails.email, email),
      });

      const role: UserRole =
        operatorCount <= 1 ? "ADMIN" : (allowed?.role ?? "VIEWER");

      await db.update(users).set({ role }).where(eq(users.id, user.id));

      if (role === "ADMIN") {
        if (!allowed) {
          await db.insert(allowedEmails).values({ email, role: "ADMIN" });
        }
        await ensureChapterBootstrapped();
      }
    },
  },
});
