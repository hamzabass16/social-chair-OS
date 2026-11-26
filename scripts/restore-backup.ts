/**
 * Restores a backup written by `db:export`.
 *
 * **Reports before it writes, and refuses without --yes.** A restore is the most
 * destructive thing in this repository — it is run precisely when someone is
 * already having a bad day, which is the worst moment to discover it did
 * something other than what was expected.
 *
 *   npm run db:restore -- --env=preview --file=backups/production-....json
 *   npm run db:restore -- --env=preview --file=... --photos=backups/....photos.json --versions=backups/....versions.json --yes
 *   npm run db:restore -- --env=preview --photos=...   (the photos alone, for items already here)
 *   npm run db:restore -- --env=preview --versions=... (the documents' history alone)
 *
 * Rows are upserted by primary key, never deleted. A restore puts back what was
 * lost; it does not make the database identical to the file, because a row
 * created since the backup is far more likely to be wanted than not.
 *
 * One exception, narrow: an idea already on the board under the same key gets
 * the backup's decisions back — status, credited terms, note — when the backup
 * made them later, or nobody has touched the board's copy. A sync rebuilds the
 * board under new ids, so without this every chair's decision would collide on
 * its key and be dropped. See `planIdeaRestore`.
 *
 * On an empty database, restore **before** `db:seed`: a standard the seed has
 * already written is left alone rather than doubled. See `SEEDED`.
 */
import "./env";

import { readFileSync } from "node:fs";

import { neon } from "@neondatabase/serverless";
import { eq, getTableColumns } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import { connectionHost, connectionProblem } from "@/lib/connection-string";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";

import { BACKUP_TABLES, BACKUP_WINS, type BackupTable, type Operator, PHOTO_BACKUP_FORMAT, photoFromFile, type PhotoFileRow, planOperatorIds, planReplacements, VERSION_BACKUP_FORMAT, VERSION_TABLES } from "@/lib/backup-tables";
import type { VersionFileRow } from "@/lib/backup";
import * as schema from "@/lib/db/schema";
import { planIdeaRestore, type RestorableIdea } from "@/lib/ideas-reconcile";

const ENVIRONMENTS = {
  production: "DATABASE_URL_PRODUCTION",
  preview: "DATABASE_URL_PREVIEW",
} as const;

type EnvName = keyof typeof ENVIRONMENTS;

/**
 * Restore order matters: a row is rejected if what it references is missing.
 * The export's own list is in that order, and `check:backup` holds it there.
 * Users are not in the file: a row naming an operator is pointed at one who
 * exists here, or cleared, first. See `planOperatorIds`.
 */
// And the documents' history last: a main file written before the history had a
// file of its own carries it inside, and it must not be the one table a restore drops.
const ORDER = [...BACKUP_TABLES, ...VERSION_TABLES] as const;

type TableName = (typeof ORDER)[number];

/**
 * The standards `db:seed` writes when their table is empty. Restored after a
 * seed, the backup's rows would sit beside the seed's under other ids — every
 * runway task twice. So a table that already holds rows, none of them the
 * backup's, is left alone and named: restore before seeding, not after.
 */
const SEEDED: TableName[] = ["taskTemplates", "jobPostTemplates", "riskCalls", "pricingRuleTemplates"];

function fail(message: string): never {
  console.error(`\n${message}\n`);
  process.exit(1);
}

function arg(name: string) {
  return process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
}

async function main() {
  const target = arg("env");
  if (!target || !(target in ENVIRONMENTS)) {
    fail(
      [
        "Usage:",
        "  npm run db:restore -- --env=preview --file=backups/....json",
        "",
        "Targets: production, preview. There is no default.",
      ].join("\n"),
    );
  }
  const file = arg("file");
  const photosFile = arg("photos");
  const versionsFile = arg("versions");
  if (!file && !photosFile && !versionsFile) fail("No --file given. Point it at a file under backups/, --photos at its photo file and --versions at its version file.");

  const url = process.env[ENVIRONMENTS[target as EnvName]];
  if (!url) fail(`${ENVIRONMENTS[target as EnvName]} is not set.`);
  const problem = connectionProblem(url, ENVIRONMENTS[target as EnvName]);
  if (problem) fail(problem);

  // The photos or the history alone: photos for items already here; versions depend on nothing.
  if (!file) {
    const db = drizzle(neon(url), { schema });
    console.log(`\ntarget:  ${target}\nhost:    ${connectionHost(url)}`);
    if (photosFile) await restorePhotos(db, photosFile, false);
    if (versionsFile) await restoreVersions(db, versionsFile, false);
    if (process.argv.includes("--yes")) {
      if (photosFile) await restorePhotos(db, photosFile, true);
      if (versionsFile) await restoreVersions(db, versionsFile, true);
    } else console.log("\nNothing written. Re-run with --yes to apply.\n");
    return;
  }

  const payload = JSON.parse(readFileSync(file, "utf8")) as {
    exportedAt: string;
    target: string;
    format: number;
    data: Record<string, Record<string, unknown>[]>;
    // Absent from a file taken before they travelled: read as none.
    operators?: Operator[];
    settings?: Pick<typeof schema.settings.$inferSelect, "houseName" | "houseCapacity" | "rosterWeights"> | null;
  };

  if (payload.format !== 1) {
    fail(
      `That file is format ${payload.format}; this script understands format 1.`,
    );
  }

  console.log(`\nfile:    ${file}`);
  console.log(`taken:   ${payload.exportedAt} from ${payload.target}`);
  console.log(`target:  ${target}`);
  console.log(`host:    ${connectionHost(url)}`);

  if (payload.target !== target) {
    console.log(
      `\nNote: this backup came from ${payload.target} and is going to ${target}.`,
    );
  }

  console.log("\nwould upsert:");
  for (const table of ORDER) {
    const rows = payload.data[table] ?? [];
    // The history has travelled in its own file since the versions file: nothing to say when this one has none.
    if (rows.length === 0 && (VERSION_TABLES as readonly string[]).includes(table)) continue;
    console.log(`  ${table.padEnd(22)} ${rows.length}`);
  }

  /*
   * A column renamed or removed since the file was written is a key this
   * schema does not know; the insert would drop it without a word. Named
   * here, so a year-one file restored into year ten says what it lost.
   */
  const unknown: string[] = [];
  const known = schema as unknown as Record<string, PgTable>;
  for (const table of ORDER) {
    const columns = new Set(Object.keys(getTableColumns(known[table])));
    const keys = new Set((payload.data[table] ?? []).flatMap((row) => Object.keys(row)).filter((key) => !columns.has(key)));
    for (const key of keys) unknown.push(`${table}.${key}`);
  }
  for (const table of Object.keys(payload.data)) {
    if (!(ORDER as readonly string[]).includes(table)) unknown.push(`${table} (a table this schema does not restore)`);
  }
  if (unknown.length > 0) {
    console.log(`\nwould ignore, unknown to this schema: ${unknown.join(", ")}.`);
    console.log("The rest of each row is restored. If a column was renamed, restore with the code the file was written by, or carry the values over by hand.");
  }

  // Read-only, and before --yes: the overwrites are listed, not sprung.
  const db = drizzle(neon(url), { schema });
  const tables = schema as unknown as Record<TableName, PgTable>;
  // A backup taken before tags were restorable lacks them: read as unset, so they are never wiped.
  // Copied before the operator ids are rewritten: whether a person made an
  // idea's decision is read from the id as saved, even one cleared below.
  const saved = (payload.data.ideas ?? []).map(reviveDates) as RestorableIdea[];

  // Before anything is written: every operator the rows name must exist here.
  const operatorColumns = Object.fromEntries(
    ORDER.map((name) => {
      const keys = getTableConfig(tables[name])
        .foreignKeys.map((key) => key.reference())
        .filter((ref) => ref.foreignTable === schema.users)
        .map((ref) => ref.columns[0]);
      const columns = Object.entries(getTableColumns(tables[name]));
      return [name, columns.filter(([, column]) => keys.includes(column)).map(([key]) => key)];
    }),
  );
  const operators = planOperatorIds(
    payload.data,
    operatorColumns,
    payload.operators ?? [],
    await db.select({ id: schema.users.id, email: schema.users.email }).from(schema.users),
  );
  if (operators.changes.length > 0) {
    console.log("\nwould point operator references at the operators here:");
    for (const change of operators.changes) {
      console.log(
        `  ${change.column.padEnd(40)} ${change.moved} moved to the same email's new id, ${change.cleared} cleared`,
      );
    }
  }
  if (operators.clearedFor.length > 0) {
    console.log(
      [
        "",
        `Cleared because they have not signed in here: ${operators.clearedFor.join(", ")}.`,
        "Their changes are kept without their name. To keep it, have them sign in",
        "here first, then run this again.",
      ].join("\n"),
    );
  }

  // The settings row is re-created at sign-in with nothing tuned. The chair's
  // weights come back only where the target has none: an edit made since stays.
  const [house] = await db.select().from(schema.settings).limit(1);
  const weights = payload.settings?.rosterWeights ?? null;
  const settingsPlan = !payload.settings
    ? null
    : !house
      ? "insert"
      : weights && !house.rosterWeights
        ? "weights"
        : null;
  if (settingsPlan === "insert") console.log("\nwould create the settings row, with the backup's roster weights.");
  if (settingsPlan === "weights") console.log("\nwould set the roster weights, unset here, to the backup's.");
  if (weights && house?.rosterWeights) console.log("\nroster weights: already tuned here, left alone.");
  const overwrite =
    saved.length === 0
      ? []
      : planIdeaRestore(
          saved,
          await db
            .select({
              key: schema.ideas.key,
              title: schema.ideas.title,
              status: schema.ideas.status,
              plannedTermId: schema.ideas.plannedTermId,
              doneTermId: schema.ideas.doneTermId,
              note: schema.ideas.note,
              kind: schema.ideas.kind,
              areas: schema.ideas.areas,
              ownerBrotherId: schema.ideas.ownerBrotherId,
              targetEventId: schema.ideas.targetEventId,
              updatedByUserId: schema.ideas.updatedByUserId,
              updatedAt: schema.ideas.updatedAt,
              tagsConfirmedAt: schema.ideas.tagsConfirmedAt,
              tagsConfirmedByUserId: schema.ideas.tagsConfirmedByUserId,
            })
            .from(schema.ideas),
        );
  // Decided from the saved ids; written with the ids as rewritten above.
  const rewritten = new Map((payload.data.ideas ?? []).map((row) => [row.key, row.updatedByUserId]));
  for (const idea of overwrite) {
    idea.set.updatedByUserId = (rewritten.get(idea.key) as string | null | undefined) ?? null;
  }
  const listOverwrites = () => {
    for (const idea of overwrite) {
      console.log(`  ${idea.title.slice(0, 40).padEnd(42)} ${idea.was} → ${idea.set.status}`);
    }
  };
  if (overwrite.length > 0) {
    console.log(
      `\nwould overwrite ${overwrite.length} idea(s) already on the board — the backup's decision is newer, or nobody has touched the board's copy:`,
    );
    listOverwrites();
  }

  // Read-only too: where a migration seeded a default, the backup's value wins, and every one it replaces is named.
  const replacements: { table: BackupTable; key: string; field: string; from: unknown; to: unknown }[] = [];
  for (const [name, rule] of Object.entries(BACKUP_WINS) as [BackupTable, { key: string; fields: string[] }][]) {
    const saved = payload.data[name] ?? [];
    if (saved.length === 0) continue;
    const here = (await db.select().from(tables[name])) as Record<string, unknown>[];
    replacements.push(...planReplacements(saved, here, rule).map((change) => ({ table: name, ...change })));
  }
  if (replacements.length > 0) {
    console.log("\nwould replace, with the backup's value:");
    for (const change of replacements) console.log(`  ${change.table}.${change.key}.${change.field}: ${String(change.from)} → ${String(change.to)}`);
  }

  // Read-only too: a standard the seed rewrote under new ids is named, not doubled.
  const reseeded: TableName[] = [];
  for (const name of SEEDED) {
    const saved = new Set((payload.data[name] ?? []).map((row) => row.id));
    if (saved.size === 0) continue;
    const here = await db.select({ id: getTableColumns(tables[name]).id }).from(tables[name]);
    if (here.length > 0 && !here.some((row) => saved.has(row.id))) reseeded.push(name);
  }
  if (reseeded.length > 0) {
    console.log(
      [
        "",
        `would leave alone: ${reseeded.join(", ")}.`,
        "",
        "Each already holds a standard with none of the backup's rows: the seed",
        "wrote it after the data was lost. The backup's beside it would double it.",
        "To get the backup's standard back, restore into a database that has not",
        "been seeded yet, then seed.",
      ].join("\n"),
    );
  }

  // The items the main file is about to put back count as here, for the photos' plan.
  const restoring = new Set([...(payload.data.equipmentItems ?? []), ...(payload.data.stockItems ?? [])].map((row) => String(row.id)));
  if (photosFile) await restorePhotos(db, photosFile, false, restoring);
  if (versionsFile) await restoreVersions(db, versionsFile, false);

  if (!process.argv.includes("--yes")) {
    console.log(
      [
        "",
        "Nothing written. Missing rows are inserted and existing ones left alone,",
        "bar any ideas and settings listed above; nothing is deleted, so anything",
        "created since the backup survives.",
        "",
        "Re-run with --yes to apply.",
        "",
      ].join("\n"),
    );
    return;
  }

  console.log("\nwriting...");
  const skipped: string[] = [];

  for (const name of ORDER) {
    const rows = payload.data[name] ?? [];
    if (rows.length === 0 || reseeded.includes(name)) continue;

    const table = tables[name];
    // Dates arrive as ISO strings from JSON and have to go back as Dates, or
    // the driver writes them as text into a timestamptz and the insert fails.
    const revived = rows.map((row) => reviveDates(row));

    /*
     * Count what was actually written, not what was in the file.
     *
     * `onConflictDoNothing()` with no target skips a row on *any* unique
     * constraint, not only the primary key — allowedEmails is unique on email,
     * assignments on (post, shift, brother), handoverProgress and chaseOwners
     * on composites. Printing the file's row count made "60 restored" and
     * "0 restored, all 60 conflicted" look identical.
     *
     * This is the one tool in the repository where a false success is
     * unrecoverable: it runs when the real data is already gone.
     */
    let written = 0;
    for (let start = 0; start < revived.length; start += 50) {
      const chunk = revived.slice(start, start + 50);
      const inserted = await db
        .insert(table)
        .values(chunk)
        .onConflictDoNothing()
        .returning();
      written += inserted.length;
    }

    const missed = rows.length - written;
    console.log(
      `  ${name.padEnd(22)} ${String(written).padStart(5)} written` +
        (missed > 0 ? `, ${missed} already present` : ""),
    );
    if (written === 0 && !(name === "ideas" && overwrite.length > 0) && !(name in BACKUP_WINS)) skipped.push(name);
  }

  // The backup's value over a seeded default, one field at a time, as the plan listed.
  for (const change of replacements) {
    const rule = BACKUP_WINS[change.table]!;
    const columns = getTableColumns(tables[change.table]) as Record<string, Parameters<typeof eq>[0]>;
    await db.update(tables[change.table]).set({ [change.field]: change.to }).where(eq(columns[rule.key], change.key));
  }
  if (replacements.length > 0) console.log(`\nreplaced ${replacements.length} value(s) with the backup's (listed above).`);

  // Only the fields planIdeaRestore picked; the Manual's text is never touched.
  for (const idea of overwrite) {
    await db.update(schema.ideas).set(idea.set).where(eq(schema.ideas.key, idea.key));
  }
  if (overwrite.length > 0) {
    console.log(`\noverwrote ${overwrite.length} idea(s) with the backup's decision:`);
    listOverwrites();
  }

  if (settingsPlan === "insert" && payload.settings) {
    await db.insert(schema.settings).values(payload.settings);
    console.log("\ncreated the settings row, with the backup's roster weights.");
  }
  if (settingsPlan === "weights" && house) {
    await db
      .update(schema.settings)
      .set({ rosterWeights: weights, updatedAt: new Date() })
      .where(eq(schema.settings.id, house.id));
    console.log("\nset the roster weights to the backup's.");
  }
  // After the rest: each photo belongs to an item the main file has just put back.
  if (photosFile) await restorePhotos(db, photosFile, true);
  if (versionsFile) await restoreVersions(db, versionsFile, true);

  if (operators.changes.length > 0) {
    const moved = operators.changes.reduce((sum, change) => sum + change.moved, 0);
    const cleared = operators.changes.reduce((sum, change) => sum + change.cleared, 0);
    console.log(`\noperator references: ${moved} moved to a new id, ${cleared} cleared (listed above).`);
  }

  console.log(
    "\ndone. Existing rows were left alone, bar the ideas and settings listed above; only missing ones were inserted.",
  );

  if (skipped.length > 0) {
    console.log(
      [
        "",
        `Nothing was written for: ${skipped.join(", ")}.`,
        "",
        "Every row in those tables conflicted with one already there. That is",
        "normal when restoring over live data, and a problem if you expected",
        "them back — a row recreated by hand with a new id still conflicts on",
        "email or on a composite unique, so the backup's version is dropped.",
        "Check those tables before assuming the restore finished the job.",
      ].join("\n"),
    );
  }
  console.log("");
}

/**
 * The photo file: each photo whose equipment or stock item is here, inserted
 * where missing. A photo whose item is not here is named and skipped — its
 * row would fail its foreign key — and so is a second main photo for an item
 * that already has one. Operators are pointed as in the main file.
 */
async function restorePhotos(db: ReturnType<typeof drizzle<typeof schema>>, path: string, write: boolean, restoring = new Set<string>()) {
  const file = JSON.parse(readFileSync(path, "utf8")) as { kind?: string; format: number; exportedAt: string; target: string; operators?: Operator[]; photos: PhotoFileRow[] };
  if (file.kind !== "photos") fail(`${path} is not a photo file. The photos are in the file ending .photos.json.`);
  if (file.format !== PHOTO_BACKUP_FORMAT) fail(`That photo file is format ${file.format}; this script understands format ${PHOTO_BACKUP_FORMAT}.`);

  const [equipment, stock, here] = await Promise.all([
    db.select({ id: schema.equipmentItems.id }).from(schema.equipmentItems),
    db.select({ id: schema.stockItems.id }).from(schema.stockItems),
    db.select({ id: schema.users.id, email: schema.users.email }).from(schema.users),
  ]);
  const items = new Set([...equipment.map((row) => row.id), ...stock.map((row) => row.id), ...restoring]);
  const rows = file.photos.filter((photo) => items.has(photo.equipmentItemId ?? photo.stockItemId ?? ""));
  const data = { itemPhotos: rows as unknown as Record<string, unknown>[] };
  const operators = planOperatorIds(data, { itemPhotos: ["createdByUserId"] }, file.operators ?? [], here);

  if (!write) {
    console.log(`\nphotos:  ${path}, taken ${file.exportedAt} from ${file.target}`);
    console.log(`would upsert:\n  ${"itemPhotos".padEnd(22)} ${rows.length}`);
    const orphans = file.photos.length - rows.length;
    if (orphans > 0) console.log(`\n${orphans} photo(s) belong to an item not here, and would be skipped. Restore the main file first.`);
    for (const change of operators.changes) console.log(`  ${change.column.padEnd(40)} ${change.moved} moved to the same email's new id, ${change.cleared} cleared`);
    return;
  }

  let written = 0;
  for (let start = 0; start < rows.length; start += 5) {
    const chunk = rows.slice(start, start + 5).map(photoFromFile);
    const inserted = await db.insert(schema.itemPhotos).values(chunk).onConflictDoNothing().returning({ id: schema.itemPhotos.id });
    written += inserted.length;
  }
  const missed = rows.length - written;
  console.log(`  ${"itemPhotos".padEnd(22)} ${String(written).padStart(5)} written${missed > 0 ? `, ${missed} already present` : ""}`);
}

/** The documents' history: whole versions by id, inserted where missing; nothing references them. */
async function restoreVersions(db: ReturnType<typeof drizzle<typeof schema>>, path: string, write: boolean) {
  const file = JSON.parse(readFileSync(path, "utf8")) as { kind?: string; format: number; exportedAt: string; target: string; versions: VersionFileRow[] };
  if (file.kind !== "versions") fail(`${path} is not a version file. The documents' history is in the file ending .versions.json.`);
  if (file.format !== VERSION_BACKUP_FORMAT) fail(`That version file is format ${file.format}; this script understands format ${VERSION_BACKUP_FORMAT}.`);

  if (!write) {
    console.log(`\nversions: ${path}, taken ${file.exportedAt} from ${file.target}`);
    console.log(`would upsert:\n  ${"syncedDocumentVersions".padEnd(22)} ${file.versions.length}`);
    return;
  }

  let written = 0;
  for (let start = 0; start < file.versions.length; start += 5) {
    const chunk = file.versions.slice(start, start + 5).map((row) => ({ ...row, driveModifiedAt: row.driveModifiedAt ? new Date(row.driveModifiedAt) : null, syncedAt: new Date(row.syncedAt) }));
    const inserted = await db.insert(schema.syncedDocumentVersions).values(chunk).onConflictDoNothing().returning({ id: schema.syncedDocumentVersions.id });
    written += inserted.length;
  }
  const missed = file.versions.length - written;
  console.log(`  ${"syncedDocumentVersions".padEnd(22)} ${String(written).padStart(5)} written${missed > 0 ? `, ${missed} already present` : ""}`);
}

const ISO =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

function reviveDates(row: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    out[key] = typeof value === "string" && ISO.test(value) ? new Date(value) : value;
  }
  return out;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
