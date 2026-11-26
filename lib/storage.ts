/*
 * How full the database is. Photos are the one thing in it that grows by
 * hundreds of kilobytes at a time, so the chair is told well before the free
 * plan's ceiling, not at it. Pure.
 */

/**
 * Neon's free plan: 0.5 GB of storage per project, shared by every branch.
 * Neon counts the root branch (production) at its logical size, and each other
 * branch at what it has changed since it was branched, capped at its own size:
 * so the preview branch, restored into or run against, can add up to a second
 * copy. The app can only measure the branch it runs on, which is the
 * production figure; the note beside it says what else counts. If the plan
 * changes, change this line.
 */
export const FREE_DATABASE_BYTES = 512 * 1024 * 1024;

/** What the figure leaves out, said beside it wherever it is shown. */
export const STORAGE_NOTE =
  "That is this branch. Neon's limit is the project's, and the preview branch adds what it has changed since it was branched, up to its own size; the project's total is on the Neon console.";

/**
 * Warn at 50%: the preview branch can be as large again, and at about 250 KB a
 * photo that still leaves room for hundreds more.
 */
export const WARN_SHARE = 0.5;
/** And plainly at 80%. */
export const FULL_SHARE = 0.8;

export function storageStanding(databaseBytes: number) {
  const share = databaseBytes / FREE_DATABASE_BYTES;
  return { share, level: share >= FULL_SHARE ? ("full" as const) : share >= WARN_SHARE ? ("warn" as const) : ("ok" as const) };
}

/** "240 KB", "12.4 MB": the units a chair reads. */
export function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(0, Math.round(bytes / 1024))} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb < 100 ? mb.toFixed(1) : Math.round(mb)} MB`;
}
