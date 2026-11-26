/**
 * Applies migrations to one named environment.
 *
 * `drizzle-kit migrate` reads whatever DATABASE_URL happens to be in the local
 * environment, which is an implicit default — and an implicit default is how a
 * migration lands on preview while production keeps serving a schema that no
 * longer matches the code. That failure is invisible until a page 500s on a
 * missing column, possibly to the next chair at midnight.
 *
 * So the target is mandatory and named, the host is printed before anything is
 * applied, and production additionally requires --yes.
 *
 *   npm run db:migrate -- --env=preview
 *   npm run db:migrate -- --env=production --yes
 */
import "./env";

import { neon } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import { connectionHost, connectionProblem } from "@/lib/connection-string";
import { migrate } from "drizzle-orm/neon-http/migrator";

const ENVIRONMENTS = {
  production: "DATABASE_URL_PRODUCTION",
  preview: "DATABASE_URL_PREVIEW",
} as const;

type EnvName = keyof typeof ENVIRONMENTS;

function fail(message: string): never {
  console.error(`\n${message}\n`);
  process.exit(1);
}

function parseTarget(): EnvName {
  const flag = process.argv.find((arg) => arg.startsWith("--env="));
  const value = flag?.split("=")[1];

  if (!value) {
    fail(
      [
        "No target given. Migrations never run against a default.",
        "",
        "  npm run db:migrate -- --env=preview",
        "  npm run db:migrate -- --env=production --yes",
        "",
        "Migrate every environment that needs it. A preview branch left behind",
        "is confusing; a production branch left behind is an outage.",
      ].join("\n"),
    );
  }

  if (!(value in ENVIRONMENTS)) {
    fail(`Unknown target "${value}". Expected: production, preview.`);
  }

  return value as EnvName;
}

/** Host only — never print the credentials. */
function describe(url: string) {
  return connectionHost(url);
}

async function main() {
  const target = parseTarget();
  const variable = ENVIRONMENTS[target];
  const url = process.env[variable];

  if (!url) {
    fail(
      [
        `${variable} is not set.`,
        "",
        "Add it to .env.local. Both environments are listed in .env.example,",
        "and the pooled connection strings come from the Neon dashboard.",
      ].join("\n"),
    );
  }

  console.log(`\ntarget:  ${target}`);
  console.log(`host:    ${describe(url)}`);

  if (target === "production" && !process.argv.includes("--yes")) {
    fail(
      [
        "Refusing to migrate production without --yes.",
        "",
        "Check the host above is the one you mean, then:",
        "  npm run db:migrate -- --env=production --yes",
      ].join("\n"),
    );
  }

  const problem = connectionProblem(url, variable);
  if (problem) throw new Error(problem);
  const db = drizzle(neon(url));
  await requireRecentBackup(db, target);

  console.log("applying...");
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log(`done. ${target} is up to date.`);
  console.log("Check /api/health on the deployment to confirm.\n");
}

/**
 * Refuse to migrate on top of a stale backup.
 *
 * The README asks a person to decide this every time, which means it will
 * eventually be decided wrong — it already was, on `0010`, by the person who
 * wrote the rule down. Same reasoning as the mandatory `--env`: an implicit
 * default was the root cause, so it is closed in the tool rather than in the
 * documentation.
 *
 * The comparison is against the newest applied migration's timestamp, not the
 * clock. A backup taken after the current schema was authored is current with
 * the shape of the data in it; one taken before it is not, and that is the file
 * you least want to be holding when a migration goes wrong.
 */
async function requireRecentBackup(
  db: ReturnType<typeof drizzle>,
  target: EnvName,
) {
  /*
   * The two legitimate reasons this check cannot run are asked about directly
   * rather than inferred from a caught error. Wrapping the reads in one
   * try/catch would let a connection failure or a typo print "fresh database"
   * and wave the migration through — a check that cannot fail is not a check.
   * Anything unexpected below throws, and `main().catch` exits non-zero.
   */
  const [{ rows: tableRows }, { rows: columnRows }] = await Promise.all([
    db.execute(
      sql`select to_regclass('drizzle.__drizzle_migrations') is not null as present`,
    ),
    db.execute(sql`select exists (
      select 1 from information_schema.columns
      where table_name = 'settings' and column_name = 'last_backup_at'
    ) as present`),
  ]);

  if (!(tableRows[0] as { present: boolean }).present) {
    console.log("backup: nothing applied here yet — nothing to lose, skipping");
    return;
  }

  if (!(columnRows[0] as { present: boolean }).present) {
    console.log(
      "backup: this database predates backup tracking — skipping once",
    );
    return;
  }

  const backup = await db.execute(
    sql`select last_backup_at from settings limit 1`,
  );
  const raw = (backup.rows[0] as { last_backup_at: string | null } | undefined)
    ?.last_backup_at;
  const lastBackupAt = raw ? new Date(raw) : null;

  const schema = await db.execute(
    sql`select max(created_at) as latest from drizzle.__drizzle_migrations`,
  );
  const latest = (schema.rows[0] as { latest: string | number | null })?.latest;
  const schemaAt =
    latest === null || latest === undefined ? null : new Date(Number(latest));

  const stale =
    lastBackupAt === null ||
    (schemaAt !== null && lastBackupAt.getTime() < schemaAt.getTime());

  console.log(
    `backup: ${lastBackupAt ? lastBackupAt.toISOString() : "never taken"}`,
  );
  console.log(`schema:  ${schemaAt ? schemaAt.toISOString() : "none applied"}`);

  if (!stale || process.argv.includes("--skip-backup")) {
    if (stale) console.log("backup: stale, overridden with --skip-backup");
    return;
  }

  fail(
    [
      lastBackupAt === null
        ? "Refusing to migrate: no backup has ever been taken."
        : "Refusing to migrate: the last backup predates the current schema.",
      "",
      `  npm run db:export -- --env=${target}`,
      "",
      "or, if you have decided the data is not worth protecting here:",
      `  npm run db:migrate -- --env=${target} --skip-backup`,
    ].join("\n"),
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
