import "server-only";

import { asc, eq, getTableColumns, getTableName, gt, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";

import { BACKUP_TABLES, type BackupTable, PHOTO_BACKUP_FORMAT, type PhotoFileRow, photoToFile, VERSION_BACKUP_FORMAT } from "@/lib/backup-tables";
import { db as appDb } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { settings } from "@/lib/db/schema";

/**
 * Which database to act on.
 *
 * The app always means its own; `db:export` means whichever `--env` names, and
 * that cannot be arranged by assigning `process.env.DATABASE_URL` because
 * `lib/db` reads it at module scope, before any statement in the script runs.
 * Module-scope side effects have already caused three bugs in this repository,
 * so the client is passed rather than swapped underneath.
 */
type Client = typeof appDb;

/**
 * The backup, in one place.
 *
 * Two things produce a backup — the button in Settings and `npm run db:export`
 * — and they must produce the *same file*. Keeping the payload here rather than
 * in the script is the only thing preventing the terminal path and the button
 * from quietly diverging into two formats, one of which `db:restore` would then
 * refuse or, worse, half-accept.
 */

/**
 * Bumped whenever the shape changes, so restore can refuse politely. Adding a
 * table is not a change of shape: restore reads a missing key as no rows, so an
 * older file still restores. Renaming or removing one is.
 */
export const BACKUP_FORMAT = 1;

/**
 * Everything here is a decision somebody made, not data that can be re-derived
 * from a file in `context/`.
 */
export async function buildBackup(
  target: string,
  host: string,
  db: Client = appDb,
) {
  /*
   * The procedure is backup *then* migrate, so this runs against the schema as
   * it was before the migration. A table the migration has not created yet made
   * the whole export throw — at the one moment a backup matters most, on the
   * first run after pulling code that adds a table. A table that does not exist
   * holds nothing to lose, so it exports as empty. Every table goes through
   * this, because the next migration to add one would hit the same trap.
   *
   * The same holds for a column: a migration that adds one to an existing table
   * made the export select a column that was not there yet, and fail. So each
   * table reads only the columns the database has, keyed as the schema names
   * them. A column the migration has not added holds nothing to lose either.
   */
  const columns = (
    await db.execute(
      sql`select table_name, column_name from information_schema.columns where table_schema = 'public'`,
    )
  ).rows as { table_name: string; column_name: string }[];
  const present = new Set(columns.map((row) => row.table_name));
  const have = new Set(columns.map((row) => `${row.table_name}.${row.column_name}`));

  const read = (table: PgTable): Promise<Record<string, unknown>[]> => {
    const name = getTableName(table);
    if (!present.has(name)) return Promise.resolve([]);
    const pick = Object.fromEntries(
      Object.entries(getTableColumns(table)).filter(([, column]) => have.has(`${name}.${column.name}`)),
    );
    return db.select(pick).from(table);
  };

  // Why each table is here, and each other table is not: `lib/backup-tables.ts`.
  const tables = schema as unknown as Record<BackupTable, PgTable>;
  const rows = await Promise.all(BACKUP_TABLES.map((name) => read(tables[name])));

  // Two tables left out whole, and what of them a restore still needs: each
  // operator's id and email, so a row naming one can find the same person in
  // the target (`planOperatorIds`); and the settings row's chair's decisions.
  const [operators, [house]] = await Promise.all([
    db.select({ id: schema.users.id, email: schema.users.email }).from(schema.users),
    db
      .select({
        houseName: settings.houseName,
        houseCapacity: settings.houseCapacity,
        rosterWeights: settings.rosterWeights,
      })
      .from(settings)
      .limit(1),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    target,
    host,
    format: BACKUP_FORMAT,
    operators,
    settings: house ?? null,
    data: Object.fromEntries(BACKUP_TABLES.map((name, i) => [name, rows[i]])) as Record<
      BackupTable,
      Record<string, unknown>[]
    >,
  };
}

export type Backup = Awaited<ReturnType<typeof buildBackup>>;

/** Photos per page of the photo file: at about 330 KB of base64 each, a page stays well under a response's 4.5 MB. */
export const PHOTO_PAGE = 10;

/**
 * One page of the photo file, by id: the photos after `after`, and where the
 * next page starts, or null at the end. A table the migration has not created
 * yet holds nothing to lose, as in `buildBackup`.
 */
export async function photoBackupPage(after: string | null, db: Client = appDb, limit = PHOTO_PAGE) {
  const exists = await db.execute(sql`select to_regclass('public.item_photo') as t`);
  if (!(exists.rows[0] as { t: string | null }).t) return { photos: [] as PhotoFileRow[], next: null };
  const rows = await db
    .select()
    .from(schema.itemPhotos)
    .where(after ? gt(schema.itemPhotos.id, after) : undefined)
    .orderBy(asc(schema.itemPhotos.id))
    .limit(limit);
  return { photos: rows.map(photoToFile), next: rows.length === limit ? rows[rows.length - 1].id : null };
}

/** The photo file's head: what the main file's head says, and each operator's id and email for the restore. */
export async function photoBackupHead(target: string, host: string, db: Client = appDb) {
  const operators = await db.select({ id: schema.users.id, email: schema.users.email }).from(schema.users);
  return { exportedAt: new Date().toISOString(), target, host, kind: "photos" as const, format: PHOTO_BACKUP_FORMAT, operators };
}

/** The main file's name with `.photos` before `.json`, so the two sort side by side. */
export const photoBackupFilename = (target: string, at = new Date()) => backupFilename(target, at).replace(/\.json$/, ".photos.json");

/** A document version as its file holds it: the text, and the times as ISO text. */
export type VersionFileRow = {
  id: string;
  slug: string;
  content: string;
  contentHash: string;
  driveModifiedAt: string | null;
  syncedAt: string;
};

/** Versions per page of the version file: a Manual version is ~80–120 KB, so a page stays far under a response's cap. */
export const VERSION_PAGE = 8;

/**
 * One page of the version file, by id: the versions after `after`, and where
 * the next page starts, or null at the end. A table the migration has not
 * created yet holds nothing to lose, as in `buildBackup`.
 */
export async function versionBackupPage(after: string | null, db: Client = appDb, limit = VERSION_PAGE) {
  const exists = await db.execute(sql`select to_regclass('public.synced_document_version') as t`);
  if (!(exists.rows[0] as { t: string | null }).t) return { versions: [] as VersionFileRow[], next: null };
  const rows = await db
    .select()
    .from(schema.syncedDocumentVersions)
    .where(after ? gt(schema.syncedDocumentVersions.id, after) : undefined)
    .orderBy(asc(schema.syncedDocumentVersions.id))
    .limit(limit);
  const versions: VersionFileRow[] = rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    content: row.content,
    contentHash: row.contentHash,
    driveModifiedAt: row.driveModifiedAt?.toISOString() ?? null,
    syncedAt: row.syncedAt.toISOString(),
  }));
  return { versions, next: rows.length === limit ? rows[rows.length - 1].id : null };
}

/** The version file's head: what the main file's head says. No operator is named in a version. */
export function versionBackupHead(target: string, host: string) {
  return { exportedAt: new Date().toISOString(), target, host, kind: "versions" as const, format: VERSION_BACKUP_FORMAT };
}

/** How many versions there are, for the Backup page. */
export async function countVersions(db: Client = appDb) {
  const exists = await db.execute(sql`select to_regclass('public.synced_document_version') as t`);
  if (!(exists.rows[0] as { t: string | null }).t) return { versions: 0, bytes: 0 };
  const [row] = (await db.execute(sql`select count(*)::int as versions, coalesce(sum(length(content)), 0)::bigint as bytes from synced_document_version`)).rows as { versions: number; bytes: string | number }[];
  return { versions: Number(row?.versions ?? 0), bytes: Number(row?.bytes ?? 0) };
}

/** The main file's name with `.versions` before `.json`. */
export const versionBackupFilename = (target: string, at = new Date()) => backupFilename(target, at).replace(/\.json$/, ".versions.json");

export function backupFilename(target: string, at = new Date()) {
  return `${target}-${at.toISOString().replace(/[:.]/g, "-").slice(0, 19)}.json`;
}

/**
 * Record that a backup was taken.
 *
 * **Called only after the payload is in hand.** Marking first and serialising
 * second would let a failed export silence the nudge for thirty days, which is
 * the exact failure this whole feature exists to prevent.
 */
export async function recordBackup(email: string | null, db: Client = appDb) {
  const chapter = await db.query.settings.findFirst({ columns: { id: true } });
  if (!chapter) return false;

  await db
    .update(settings)
    .set({ lastBackupAt: new Date(), lastBackupBy: email })
    .where(eq(settings.id, chapter.id));
  return true;
}

export type BackupStanding = {
  lastBackupAt: Date | null;
  lastBackupBy: string | null;
  /** When the schema the backup was taken against last changed. */
  schemaChangedAt: Date | null;
  /** Stale because nothing has ever been taken. */
  never: boolean;
  /** Stale because the schema moved since. The urgent case. */
  behindSchema: boolean;
  /** Stale because it is simply old. */
  olderThanDays: number | null;
  due: boolean;
};

/** A backup older than this is due, regardless of whether anything changed. */
export const BACKUP_MAX_AGE_DAYS = 30;

/**
 * Is a backup due?
 *
 * Two triggers, and the second matters more than the first. Age is a reminder;
 * **a schema change since the last backup means the only copy of the data
 * predates the shape it is now in** — precisely when a restore is hardest.
 *
 * `schemaChangedAt` comes from the newest row in Drizzle's migration table,
 * whose `created_at` is the migration's authored timestamp rather than the
 * moment it was applied. That is the right number anyway: it identifies the
 * schema version, which is what a backup is or is not current with.
 */
export async function loadBackupStanding(
  db: Client = appDb,
): Promise<BackupStanding> {
  const [chapter, migrations] = await Promise.all([
    db.query.settings.findFirst({
      columns: { lastBackupAt: true, lastBackupBy: true },
    }),
    db.execute(
      sql`select max(created_at) as latest from drizzle.__drizzle_migrations`,
    ),
  ]);

  const raw = (migrations.rows[0] as { latest: string | number | null })?.latest;
  const schemaChangedAt =
    raw === null || raw === undefined ? null : new Date(Number(raw));

  const lastBackupAt = chapter?.lastBackupAt ?? null;
  const never = lastBackupAt === null;

  const behindSchema =
    !never &&
    schemaChangedAt !== null &&
    lastBackupAt.getTime() < schemaChangedAt.getTime();

  const olderThanDays = never
    ? null
    : Math.floor((Date.now() - lastBackupAt.getTime()) / 86_400_000);

  return {
    lastBackupAt,
    lastBackupBy: chapter?.lastBackupBy ?? null,
    schemaChangedAt,
    never,
    behindSchema,
    olderThanDays,
    due:
      never || behindSchema || (olderThanDays ?? 0) >= BACKUP_MAX_AGE_DAYS,
  };
}
