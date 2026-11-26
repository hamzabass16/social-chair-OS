/**
 * A permanent export of the data that cannot be reconstructed.
 *
 * Neon's free tier gives a 0.3-day restore window — about seven hours of
 * point-in-time recovery. A bad migration or a mistaken bulk delete noticed the
 * next morning is outside it, and a rolling seven-day window is a paid plan.
 *
 * For an app used six times a year that is the wrong shape of insurance. A
 * timestamped file that never expires is better than a window that does, and it
 * is free.
 *
 * **This is the terminal path; Settings → Backup is the one that matters.** The
 * next chair will not run this. Both build the identical payload from
 * `lib/backup.ts` and both record `lastBackupAt`, so a terminal export still
 * clears the dashboard nudge and satisfies the `db:migrate` guard.
 *
 *   npm run db:export -- --env=production
 *   npm run db:export -- --env=preview
 */
import "./env";

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { connectionHost, connectionProblem } from "@/lib/connection-string";

import { backupFilename, buildBackup, photoBackupFilename, photoBackupHead, photoBackupPage, recordBackup, versionBackupFilename, versionBackupHead, versionBackupPage, type VersionFileRow } from "@/lib/backup";
import type { PhotoFileRow } from "@/lib/backup-tables";
import { schema } from "@/lib/db";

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
  const value = process.argv
    .find((arg) => arg.startsWith("--env="))
    ?.split("=")[1];
  if (!value) {
    fail(
      [
        "No target given. A backup of the wrong environment is worse than none.",
        "",
        "  npm run db:export -- --env=production",
        "  npm run db:export -- --env=preview",
      ].join("\n"),
    );
  }
  if (!(value in ENVIRONMENTS)) {
    fail(`Unknown target "${value}". Expected: production, preview.`);
  }
  return value as EnvName;
}

function describe(url: string) {
  return connectionHost(url);
}

async function main() {
  const target = parseTarget();
  const variable = ENVIRONMENTS[target];
  const url = process.env[variable];
  if (!url) fail(`${variable} is not set. See .env.example.`);
  const problem = connectionProblem(url, variable);
  if (problem) fail(problem);

  console.log(`\ntarget:  ${target}`);
  console.log(`host:    ${describe(url)}`);

  /*
   * Its own client, pointed at the named target. Reassigning DATABASE_URL here
   * would do nothing: `lib/db` reads it at module scope, before this line runs.
   */
  const db = drizzle(neon(url), { schema });
  const payload = await buildBackup(target, describe(url), db);

  const counts = Object.entries(payload.data).map(
    ([table, rows]) => `${table} ${rows.length}`,
  );

  mkdirSync("backups", { recursive: true });
  const at = new Date();
  const file = join("backups", backupFilename(target, at));
  writeFileSync(file, JSON.stringify(payload, null, 2));

  // The photos, in their own file beside it, a page at a time.
  const photos: PhotoFileRow[] = [];
  for (let after: string | null = null, first = true; first || after; first = false) {
    const page = await photoBackupPage(after, db);
    photos.push(...page.photos);
    after = page.next;
  }
  const photoFile = join("backups", photoBackupFilename(target, at));
  writeFileSync(photoFile, JSON.stringify({ ...(await photoBackupHead(target, describe(url), db)), photos }));

  // And the documents' history, a page at a time, in a file of its own.
  const versions: VersionFileRow[] = [];
  for (let after: string | null = null, first = true; first || after; first = false) {
    const page = await versionBackupPage(after, db);
    versions.push(...page.versions);
    after = page.next;
  }
  const versionFile = join("backups", versionBackupFilename(target, at));
  writeFileSync(versionFile, JSON.stringify({ ...versionBackupHead(target, describe(url)), versions }));

  // Only after the file is on disk. Marking first would let a failed write
  // silence the dashboard nudge for thirty days.
  const recorded = await recordBackup(null, db);

  console.log(`\n${counts.join("\n")}`);
  console.log(`\nwrote ${file}`);
  console.log(`wrote ${photoFile} (${photos.length} photo${photos.length === 1 ? "" : "s"})`);
  console.log(`wrote ${versionFile} (${versions.length} document version${versions.length === 1 ? "" : "s"})`);
  if (!recorded) {
    console.log(
      "\nWarning: no settings row, so the backup date was not recorded.\n" +
        "The dashboard will keep asking for one.",
    );
  }
  console.log(
    [
      "",
      "Three files: the main one, the photos and the documents' history. Keep them together.",
      "",
      "Not included, because it rebuilds from the repository:",
      "  guests          → npm run db:import-history",
      "  eventMetrics    → recomputed on import",
      "The rest left out, and why: lib/backup-tables.ts.",
      "",
    ].join("\n"),
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
