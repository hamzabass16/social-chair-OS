import { readFileSync } from "node:fs";
import { join } from "node:path";

import { sql } from "drizzle-orm";

import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Is the deployed schema the schema this code expects?
 *
 * Migrations do not run in the build, so a deploy can ship code that needs a
 * table the database has not got. That surfaced once as a 500 on a missing
 * column, which is a slow and confusing way to learn it. One request answers it
 * instead.
 *
 * Deliberately public and deliberately thin: counts and the latest migration
 * tag, never a connection string, never row data. It is also the first thing to
 * hit after any deploy — see the README.
 */
type Journal = { entries: { idx: number; tag: string }[] };

function expectedMigrations(): Journal["entries"] {
  const path = join(process.cwd(), "drizzle", "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(path, "utf8")) as Journal;
  return journal.entries;
}

/**
 * Whether the Drive sync credential is present, and which account it is for.
 *
 * **Presence and identity only — never the key.** Vercel's API does not expose
 * environment variables, so "is it actually set on production" was otherwise
 * unanswerable without taking someone's word for it. The client email is not a
 * secret: it is the address the Drive folder is shared with, and seeing it here
 * is how you confirm the folder was shared with the *right* account rather than
 * one that merely exists.
 */
function integrations() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (!raw) return { driveSync: "unconfigured" as const };

  try {
    const key = JSON.parse(raw) as {
      client_email?: string;
      project_id?: string;
      private_key?: string;
    };
    if (!key.client_email || !key.private_key) {
      return {
        driveSync: "malformed" as const,
        detail: "The key parsed but has no client_email or private_key.",
      };
    }
    return {
      driveSync: "configured" as const,
      serviceAccount: key.client_email,
      googleProject: key.project_id ?? null,
    };
  } catch {
    return {
      driveSync: "malformed" as const,
      detail: "GOOGLE_SERVICE_ACCOUNT_KEY is set but is not valid JSON.",
    };
  }
}

export async function GET() {
  const expected = expectedMigrations();
  const latestExpected = expected.at(-1)?.tag ?? null;
  const integrationStatus = integrations();

  try {
    const applied = await db.execute(
      sql`select count(*)::int as count from drizzle.__drizzle_migrations`,
    );
    const appliedCount = Number(
      (applied.rows[0] as { count: number | string }).count,
    );

    const drift = appliedCount !== expected.length;

    return Response.json(
      {
        status: drift ? "drift" : "ok",
        schema: {
          applied: appliedCount,
          expected: expected.length,
          latestExpected,
        },
        integrations: integrationStatus,
        ...(drift
          ? {
              detail:
                appliedCount < expected.length
                  ? "The database is behind this deployment. Run: npm run db:migrate -- --env=<target>"
                  : "The database is ahead of this deployment. It was migrated for newer code than is deployed.",
            }
          : {}),
      },
      { status: drift ? 503 : 200 },
    );
  } catch (error) {
    return Response.json(
      {
        status: "unreachable",
        schema: { expected: expected.length, latestExpected },
        detail:
          error instanceof Error
            ? error.message.slice(0, 200)
            : "Database unreachable.",
      },
      { status: 503 },
    );
  }
}
