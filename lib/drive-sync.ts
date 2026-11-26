import "server-only";

import { createHash } from "node:crypto";

import { and, desc, eq, isNull, lt, or, sql } from "drizzle-orm";

import { cleanDriveExport } from "@/lib/clean-drive-export";
import { CHECK_EVERY_MS, driveChanged } from "@/lib/manual-check";
import { db } from "@/lib/db";
import { followGreens } from "@/lib/greens";
import { followManual } from "@/lib/manual-follow";
import { validateBeverageSync } from "@/lib/beverage-doc";
import { reconcileIdeas } from "@/lib/ideas";
import { externalAccounts, settings, syncedDocumentVersions, syncedDocuments } from "@/lib/db/schema";
import { DRIVE_READONLY, getAccessToken, SyncError } from "@/lib/google-auth";
import { DRIVE_FOLDERS, driveFolderUrl, REFERENCE_DOCS, type DriveFolderSlug, type ReferenceDoc } from "@/lib/reference/documents";

/**
 * Only documents whose repository copy is a faithful mirror. The Greens is
 * excluded by design — see `syncFromDrive` in `lib/reference/documents.ts`.
 */
const SYNCED_DOCS = REFERENCE_DOCS.filter((doc) => doc.syncFromDrive);

/**
 * Pulls the reference documents from Drive into `synced_documents`.
 *
 * Read-only by construction: the token is scoped to `drive.readonly`, and the
 * service account is a Viewer on the Social Chair folder. It can export a
 * document and read its modification time, and that is all.
 *
 * Three rules shape everything below.
 *
 * 1. **A failed document keeps its last good copy.** Only a fetch that parsed
 *    cleanly replaces `content`. A failure writes `lastError` and moves on, so
 *    the Reference section serves the previous version and the staleness
 *    banner says why. An event with no Manual two days out is the failure to
 *    design against.
 * 2. **One sync at a time.** The cron and a chair pressing "Sync now" in the
 *    same minute would otherwise write the same rows concurrently.
 * 3. **Errors are sentences.** What reaches `lastError` is written for the
 *    chair. Exceptions, Google response bodies, and the key never do.
 */

/** A lock older than this belonged to a sync that died; it may be taken. */
const LOCK_TTL_MINUTES = 5;

/**
 * Drive file ids are 25-44 URL-safe characters. Checked even though today they
 * are hardcoded in `lib/reference/documents.ts`: the id is interpolated into a
 * request path, and if it ever moves to configuration this is the difference
 * between fetching a document and fetching whatever someone typed.
 */
const DRIVE_FILE_ID = /^[A-Za-z0-9_-]{20,64}$/;

/**
 * Below this, an export is treated as broken rather than as a very short
 * document. A threshold cannot tell "short by design" from "cleared by
 * accident"; this only catches an export that is empty or nearly so.
 */
const MIN_CONTENT_LENGTH = 150;

export type SyncOutcome =
  | { status: "busy" }
  | {
      status: "done";
      updated: string[];
      unchanged: string[];
      failed: { slug: string; error: string }[];
    };

/**
 * Takes the lock in one atomic conditional update, which is safe on the Neon
 * HTTP driver without transactions: either this statement set the timestamp and
 * the row came back, or somebody else holds it and nothing came back.
 */
async function acquireLock() {
  const taken = await db
    .update(settings)
    .set({ driveSyncLockedAt: new Date() })
    .where(
      or(
        isNull(settings.driveSyncLockedAt),
        lt(
          settings.driveSyncLockedAt,
          sql`now() - (${LOCK_TTL_MINUTES} * interval '1 minute')`,
        ),
      ),
    )
    .returning({ id: settings.id });
  return taken.length > 0;
}

async function releaseLock() {
  await db.update(settings).set({ driveSyncLockedAt: null });
}

export async function syncAllDocuments(): Promise<SyncOutcome> {
  if (!(await acquireLock())) return { status: "busy" };

  const updated: string[] = [];
  const unchanged: string[] = [];
  const failed: { slug: string; error: string }[] = [];

  try {
    let token: string;
    try {
      token = await getAccessToken(DRIVE_READONLY);
    } catch (error) {
      // Signing in failed, so every document failed the same way. Recorded
      // against each, so the banner on every Reference page can say so.
      const message = describe(error);
      for (const doc of SYNCED_DOCS) {
        await recordFailure(doc.slug, message);
        failed.push({ slug: doc.slug, error: message });
      }
      return { status: "done", updated, unchanged, failed };
    }

    const docs = await effectiveDocs();
    const folder = await folderId();
    for (const doc of docs) {
      try {
        await checkReplacement(doc, token, folder);
        const changed = await syncOne(doc, token);
        (changed ? updated : unchanged).push(doc.slug);
      } catch (error) {
        const message = describe(error);
        await recordFailure(doc.slug, message);
        failed.push({ slug: doc.slug, error: message });
      }
    }

    return { status: "done", updated, unchanged, failed };
  } finally {
    await releaseLock();
  }
}

/**
 * Opening the ideas board, Sync review or the handover asks this: has the
 * Manual changed in Drive since the copy the app holds? At most once every
 * five minutes across every operator (one conditional update takes the turn,
 * like the sync lock), and it exports, stores and reconciles the board only
 * when Drive's modified time moved. The page never waits on it: it is called
 * after the page has rendered.
 */
export async function checkManual(): Promise<{ status: "recent" | "busy" | "unchanged" | "updated" | "failed"; error?: string }> {
  const turn = await db
    .update(settings)
    .set({ manualCheckedAt: new Date() })
    .where(or(isNull(settings.manualCheckedAt), lt(settings.manualCheckedAt, sql`now() - (${CHECK_EVERY_MS / 60000} * interval '1 minute')`)))
    .returning({ id: settings.id });
  if (turn.length === 0) return { status: "recent" };
  if (!(await acquireLock())) return { status: "busy" };
  try {
    const token = await getAccessToken(DRIVE_READONLY);
    const manual = (await effectiveDocs()).find((doc) => doc.slug === "manual");
    if (!manual) return { status: "unchanged" };
    return { status: (await syncOne(manual, token)) ? "updated" : "unchanged" };
  } catch (error) {
    const message = describe(error);
    await recordFailure("manual", message);
    return { status: "failed", error: message };
  } finally {
    await releaseLock();
  }
}

/** The linked folders with their ids from Settings → Documents; a folder not set yet has none. */
export async function driveFolders() {
  const rows = await db.query.documentSettings.findMany();
  return DRIVE_FOLDERS.map((folder) => {
    const id = rows.find((row) => row.slug === folder.slug)?.driveFileId ?? null;
    return { ...folder, folderId: id, url: id ? driveFolderUrl(id) : null };
  });
}

/** One linked folder's link, or null until it is set in Settings → Documents. */
export async function driveFolderLink(slug: DriveFolderSlug) {
  return (await driveFolders()).find((folder) => folder.slug === slug)?.url ?? null;
}

/**
 * The synced documents with any Drive id changed in Settings → Documents. A
 * replaced document is a setting, not a code change.
 */
export async function effectiveDocs(): Promise<ReferenceDoc[]> {
  const overrides = await db.query.documentSettings.findMany();
  const byslug = new Map(overrides.map((row) => [row.slug, row.driveFileId]));
  return SYNCED_DOCS.map((doc) => ({ ...doc, driveFileId: byslug.get(doc.slug) ?? doc.driveFileId }));
}

/** The Social Chair folder, from the Drive account's link in Settings → Accounts. */
async function folderId() {
  const drive = await db.query.externalAccounts.findFirst({ where: eq(externalAccounts.seedKey, "drive") });
  return drive?.url?.match(/folders\/([A-Za-z0-9_-]{20,64})/)?.[1] ?? null;
}

/**
 * The silent case, closed: a document trashed or moved out of the folder, or a
 * newer document with the same title beside it, leaves the app reading the
 * old copy with nothing wrong on screen. Recorded, and shown as an alert with
 * the id to switch to.
 */
async function checkReplacement(doc: ReferenceDoc, token: string, folder: string | null) {
  let replacementFileId: string | null = null;
  let replacementReason: string | null = null;
  try {
    const meta = await drive<{ name?: string; trashed?: boolean; parents?: string[]; modifiedTime?: string }>(
      `https://www.googleapis.com/drive/v3/files/${doc.driveFileId}?fields=name,trashed,parents,modifiedTime&supportsAllDrives=true`,
      token,
      doc,
    );
    if (meta.trashed) replacementReason = `${doc.title} is in the Drive trash.`;
    else if (folder && meta.parents && !meta.parents.includes(folder)) replacementReason = `${doc.title} has been moved out of the Social Chair folder.`;
    if (folder && meta.name) {
      const q = `'${folder}' in parents and name = '${meta.name.replace(/['\\]/g, "\\$&")}' and trashed = false and mimeType = 'application/vnd.google-apps.document'`;
      const list = await drive<{ files?: { id: string; modifiedTime: string }[] }>(
        `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc&supportsAllDrives=true&includeItemsFromAllDrives=true`,
        token,
        doc,
      );
      const newer = (list.files ?? []).find((file) => file.id !== doc.driveFileId && (!meta.modifiedTime || file.modifiedTime > meta.modifiedTime));
      if (newer) {
        replacementFileId = newer.id;
        replacementReason = replacementReason ?? `A newer document named “${meta.name}” is in the folder.`;
      }
    }
  } catch (thrown) {
    // The sync itself reports an unreachable document; this check only adds to it, and says why it stopped.
    console.error(`Replacement check for ${doc.slug} failed`, thrown);
    return;
  }
  await db
    .insert(syncedDocuments)
    .values({ slug: doc.slug, replacementFileId, replacementReason })
    .onConflictDoUpdate({ target: syncedDocuments.slug, set: { replacementFileId, replacementReason } });
}

/** Returns true when the stored copy was replaced. */
async function syncOne(doc: ReferenceDoc, token: string) {
  if (!DRIVE_FILE_ID.test(doc.driveFileId)) {
    throw new SyncError(
      `${doc.title} is configured with a Drive id that is not a valid Drive id, so it was not fetched.`,
      `invalid drive id for ${doc.slug}`,
    );
  }

  const existing = await db.query.syncedDocuments.findFirst({
    where: eq(syncedDocuments.slug, doc.slug),
  });

  const meta = await drive<{ modifiedTime?: string; mimeType?: string }>(
    `https://www.googleapis.com/drive/v3/files/${doc.driveFileId}?fields=modifiedTime,mimeType`,
    token,
    doc,
  );

  if (meta.mimeType !== "application/vnd.google-apps.document") {
    throw new SyncError(
      `${doc.title} in Drive is no longer a Google Doc, so it cannot be exported as text.`,
      `unexpected mimeType for ${doc.slug}`,
    );
  }

  const modifiedAt = meta.modifiedTime ? new Date(meta.modifiedTime) : null;

  // Unchanged since the stored copy: skip the export, just note the attempt.
  if (existing?.content && !driveChanged({ hasContent: true, driveModifiedAt: existing.driveModifiedAt }, modifiedAt)) {
    await db
      .update(syncedDocuments)
      .set({ lastAttemptAt: new Date(), lastError: null })
      .where(eq(syncedDocuments.slug, doc.slug));
    await reconcileIfBehind(doc, existing.content, existing.contentHash ?? contentHash(existing.content), existing.ideasReconciledHash);
    return false;
  }

  const raw = await driveText(
    `https://www.googleapis.com/drive/v3/files/${doc.driveFileId}/export?mimeType=text/markdown`,
    token,
    doc,
  );
  const content = withoutEmbeddedImages(cleanDriveExport(raw));

  /*
   * A short or empty export is not a short document. Replacing a good copy
   * with it is exactly the failure rule 1 exists to prevent, so it is refused
   * and the previous version stays.
   */
  if (content.trim().length < MIN_CONTENT_LENGTH) {
    throw new SyncError(
      `${doc.title} came back from Drive nearly empty, so the previous copy was kept. Check the document has not been cleared.`,
      `short export for ${doc.slug}: ${content.length} chars`,
    );
  }

  /*
   * The Greens: the export becomes entries an ADMIN approves, and is never
   * stored, versioned or rendered — the unfiltered list stays in Drive.
   */
  if (doc.storeContent === false) {
    try {
      await followGreens(content, doc.title);
    } catch (thrown) {
      const reason = thrown instanceof Error ? thrown.message : "The Greens could not be read.";
      throw new SyncError(reason, `greens: ${reason}`);
    }
    const at = new Date();
    const hash = contentHash(content);
    const values = { content: null, contentHash: hash, driveModifiedAt: modifiedAt, syncedAt: at, lastAttemptAt: at, lastError: null };
    await db.insert(syncedDocuments).values({ slug: doc.slug, ...values }).onConflictDoUpdate({ target: syncedDocuments.slug, set: values });
    return existing?.contentHash !== hash;
  }

  // The Beverage doc feeds every price the calculator shows: it must parse before it replaces the last good copy.
  if (doc.slug === "beverage") {
    const valid = validateBeverageSync(content);
    if (!valid.ok) throw new SyncError(`${doc.title}: ${valid.reason}`, `beverage parse: ${valid.reason}`);
  }

  const now = new Date();
  const hash = contentHash(content);

  /*
   * Touched, not changed. Drive's modifiedTime moves on an open, a comment, a
   * typo fixed and put back; the text is what matters. The new modifiedTime is
   * kept so the next run skips the export, and nothing else moves — the copy,
   * "last changed", the history, and the ideas board stay as they are.
   */
  if (existing?.content && existing.contentHash === hash) {
    await db
      .update(syncedDocuments)
      .set({ driveModifiedAt: modifiedAt, lastAttemptAt: now, lastError: null })
      .where(eq(syncedDocuments.slug, doc.slug));
    await reconcileIfBehind(doc, content, hash, existing.ideasReconciledHash);
    return false;
  }

  const values = {
    content,
    contentHash: hash,
    contentChangedAt: now,
    driveModifiedAt: modifiedAt,
    syncedAt: now,
    lastAttemptAt: now,
    lastError: null,
  };
  await db
    .insert(syncedDocuments)
    .values({ slug: doc.slug, ...values })
    .onConflictDoUpdate({ target: syncedDocuments.slug, set: values });
  // Every text the document has had, so the next chair can read what it said.
  await db.insert(syncedDocumentVersions).values({
    slug: doc.slug,
    content,
    contentHash: hash,
    driveModifiedAt: modifiedAt,
    syncedAt: now,
  });

  await reconcileIfBehind(doc, content, hash, existing?.ideasReconciledHash ?? null);
  return true;
}

/**
 * The Manual carries the Footprints table, so the ideas board follows it. The
 * board is brought in line with the stored text whenever it is behind — not
 * only when the text changes — so a reconcile that failed is retried on every
 * sync instead of waiting for the next edit. Its outcome is recorded either
 * way: a refusal or an error is shown on the board, and the board keeps its
 * last state. Reconciling is idempotent, so a run cut off half way is
 * completed by the next.
 */
async function reconcileIfBehind(
  doc: ReferenceDoc,
  content: string,
  hash: string,
  reconciledHash: string | null,
) {
  if (doc.slug !== "manual") return;
  // The sections still seeded from code. Cheap,
  // idempotent, and run every time so a failure is retried like the ideas.
  try {
    await followManual(content);
  } catch (thrown) {
    console.error("Following the Manual failed", thrown);
  }
  if (reconciledHash === hash) return;
  let error: string | null = null;
  try {
    const result = await reconcileIdeas(content);
    if (!result.ok) error = result.reason;
  } catch (thrown) {
    console.error("Ideas reconcile failed", thrown);
    error = "The ideas board could not be brought in line with the Manual. It keeps its last state, and the next sync tries again.";
  }
  await db
    .update(syncedDocuments)
    .set(error ? { ideasError: error } : { ideasError: null, ideasReconciledHash: hash })
    .where(eq(syncedDocuments.slug, doc.slug));
}

/**
 * Drops images embedded in the export.
 *
 * Google's markdown export inlines every image as a base64 data URI. For the
 * Manual that is seven PNGs and 844 KB of its 905 KB — against a repository
 * mirror of 64 KB that never had them. Kept, every open of the Manual on a
 * phone would download most of a megabyte of inline image data that cannot be
 * cached apart from the page, on the one screen used in a crowded house at
 * night.
 *
 * **A weight decision, not a security one.** Raster data URIs pass the render
 * allowlist and would display safely. This lives in the sync rather than in
 * `cleanDriveExport`, whose contract is to repair text and not remove content,
 * and the Reference page says images are in Drive. Reversing it is deleting
 * this call.
 */
function withoutEmbeddedImages(markdown: string) {
  return (
    markdown
      // Reference-style definitions: `[image1]: <data:image/png;base64,…>`
      .replace(/^\[[^\]]+\]:\s*<?data:[^\n]*$/gm, "")
      // Their uses, `![][image1]`, and any inline `![alt](data:…)`.
      .replace(/!\[[^\]]*\]\[[^\]]+\]/g, "")
      .replace(/!\[[^\]]*\]\(\s*data:[^)]*\)/g, "")
      // A heading that held only an image is now just markers. Drop the line
      // rather than render an empty heading into the table of contents.
      .replace(/^#{1,6}[\s*_]*$/gm, "")
      .replace(/\n{3,}/g, "\n\n")
  );
}

/** Records a failure without touching `content` — the last good copy stays. */
async function recordFailure(slug: string, message: string) {
  const now = new Date();
  await db
    .insert(syncedDocuments)
    .values({ slug, lastAttemptAt: now, lastError: message })
    .onConflictDoUpdate({
      target: syncedDocuments.slug,
      set: { lastAttemptAt: now, lastError: message },
    });
}

/**
 * The sentence for the banner. A `SyncError` already carries one; anything
 * else is an unexpected failure whose message is not trusted on screen, so it
 * gets a generic sentence and the detail goes to the log only.
 */
function describe(error: unknown) {
  if (error instanceof SyncError) {
    console.error("Drive sync:", error.logDetail ?? error.message);
    return error.message;
  }
  console.error(
    "Drive sync: unexpected failure —",
    error instanceof Error ? error.name : typeof error,
  );
  return "The sync failed for a reason it could not identify. The previous copy is still shown; the next sync will try again.";
}

async function request(url: string, token: string, doc: ReferenceDoc) {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store",
    });
  } catch {
    throw new SyncError(
      `Could not reach Google Drive for ${doc.title}. The next sync will try again.`,
      `drive unreachable for ${doc.slug}`,
    );
  }

  if (!response.ok) {
    // Status only. Drive's error body names the file and the account.
    const reason =
      response.status === 404
        ? `${doc.title} was not found in Drive. It may have been moved or deleted, or the folder is no longer shared with the service account.`
        : response.status === 403
          ? `The service account can no longer read ${doc.title}. Check the folder is still shared with it as Viewer.`
          : `Google Drive returned an error for ${doc.title}. The next sync will try again.`;
    throw new SyncError(reason, `drive ${response.status} for ${doc.slug}`);
  }
  return response;
}

async function drive<T>(url: string, token: string, doc: ReferenceDoc) {
  return (await (await request(url, token, doc)).json()) as T;
}

async function driveText(url: string, token: string, doc: ReferenceDoc) {
  return (await request(url, token, doc)).text();
}

/** SHA-256 of a document's text, hex. The same as Postgres' sha256 over UTF-8. */
export function contentHash(content: string) {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

/** A document's history, newest first, without the text. */
export async function loadDocumentVersions(slug: string) {
  return db
    .select({
      id: syncedDocumentVersions.id,
      contentHash: syncedDocumentVersions.contentHash,
      syncedAt: syncedDocumentVersions.syncedAt,
      driveModifiedAt: syncedDocumentVersions.driveModifiedAt,
    })
    .from(syncedDocumentVersions)
    .where(eq(syncedDocumentVersions.slug, slug))
    .orderBy(desc(syncedDocumentVersions.syncedAt));
}

/** One past version of a document, or undefined. */
export async function loadDocumentVersion(slug: string, id: string) {
  return db.query.syncedDocumentVersions.findFirst({
    where: and(eq(syncedDocumentVersions.slug, slug), eq(syncedDocumentVersions.id, id)),
  });
}


/** What the Reference section reads: the synced copy if there is a good one. */
export async function loadSyncedDocument(slug: string) {
  return db.query.syncedDocuments.findFirst({
    where: eq(syncedDocuments.slug, slug),
  });
}

export async function loadSyncStatus() {
  const rows = await db.query.syncedDocuments.findMany();
  return SYNCED_DOCS.map((doc) => {
    const row = rows.find((candidate) => candidate.slug === doc.slug);
    return {
      slug: doc.slug,
      title: doc.title,
      syncedAt: row?.syncedAt ?? null,
      lastAttemptAt: row?.lastAttemptAt ?? null,
      lastError: row?.lastError ?? null,
      // The Greens is synced without its text ever being kept: its sync time is the evidence.
      synced: Boolean(row?.syncedAt) && (Boolean(row?.content) || doc.storeContent === false),
    };
  });
}
