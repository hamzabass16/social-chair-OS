import { Download } from "lucide-react";
import { formatDistanceToNowStrict } from "date-fns";

import { AppHeader } from "@/components/app/app-header";
import { PagedBackup } from "@/components/app/paged-backup";
import { PageBody } from "@/components/ui/page-body";
import { ListRow, ListSection } from "@/components/ui/list";
import { BACKUP_MAX_AGE_DAYS, countVersions, loadBackupStanding, photoBackupFilename, versionBackupFilename } from "@/lib/backup";
import { photoStorage } from "@/lib/photos-data";
import { formatBytes } from "@/lib/storage";
import { requireAdmin } from "@/lib/session";

export const metadata = { title: "Backup" };

/**
 * ADMIN only, and deliberately one button.
 *
 * A Vercel Cron pushing this to Drive was the plan and is impossible: a service
 * account has no Drive storage of its own on a consumer Google account, and the
 * two documented escapes both need Workspace (see SPEC.md §10a). A stored user
 * credential would work and was rejected — it dies with its owner's attention,
 * which is the failure class this whole app is built against.
 *
 * So a person still clicks. What makes that survive handover is not discipline
 * but the nudge on the dashboard: the next chair will never run `db:export`,
 * and will click a button when something tells him to.
 */
export default async function BackupPage() {
  await requireAdmin();
  const [standing, storage, history] = await Promise.all([loadBackupStanding(), photoStorage(), countVersions()]);
  const target = process.env.VERCEL_ENV ?? "local";

  return (
    <>
      <AppHeader title="Backup" />
      <PageBody>
        <ListSection
          header="Last backup"
          footer={
            standing.never
              ? "Nothing has been downloaded yet."
              : standing.behindSchema
                ? "The schema has changed since this backup. Take another — a restore from a file that predates the current shape is the hardest kind."
                : `Due again after ${BACKUP_MAX_AGE_DAYS} days, or sooner if the schema changes.`
          }
        >
          <ListRow
            label="Taken"
            value={
              standing.lastBackupAt
                ? `${formatDistanceToNowStrict(standing.lastBackupAt)} ago`
                : "Never"
            }
          />
          {standing.lastBackupAt ? (
            <ListRow
              label="By"
              value={standing.lastBackupBy ?? "Terminal"}
            />
          ) : null}
        </ListSection>

        <ListSection
          header="Download"
          footer="Keep it somewhere that is not this app and not one laptop. Everything else in the database rebuilds from the repository; this is what does not."
        >
          <div className="px-4 py-4">
            {/*
              A real form, not a scripted download. A Blob plus a synthetic
              click can be blocked, and a backup file is far too large to fall
              back to putting on screen — so the download is a plain navigation
              that works with JavaScript off.
            */}
            <form method="post" action="/api/backup">
              <button
                type="submit"
                className="inline-flex min-h-[2.75rem] items-center gap-2 rounded-lg bg-accent px-4 text-body font-medium text-text transition-colors hover:bg-accent-pressed active:bg-accent-pressed"
              >
                <Download className="size-4" aria-hidden />
                Download backup
              </button>
            </form>
            <p className="mt-3 text-footnote text-text-secondary">
              Brothers, terms, the allowlist, access decisions, events and their
              AP password history, each event&apos;s posts, shifts and pricing,
              assignments, task completion, manual metric corrections, handover
              progress, pre-doors checks, chase ownership, the banned list, the
              stock and equipment, Summertime Planning, and the standards as
              edited in Settings → Standards.
            </p>
          </div>
        </ListSection>

        <ListSection
          header="Photos"
          footer="Photos are in a file of their own: they would make the main backup slow. They cannot be taken again once an item is gone, so download them with every backup and keep the two files together."
        >
          <p className="px-4 pt-3 text-footnote text-text-secondary">
            {storage.photos === 0 ? "No photos yet." : `${storage.photos} photo${storage.photos === 1 ? "" : "s"}, ${formatBytes(storage.photoBytes)}.`}
          </p>
          <PagedBackup endpoint="/api/backup/photos" rows="photos" count={storage.photos} filename={photoBackupFilename(target)} label="Download the photos" noun="photo" />
        </ListSection>

        <ListSection
          header="Document history"
          footer="Every version the Manual and the Beverage doc have had since the sync began. A version is the whole document, so the history is in a file of its own, fetched a page at a time; the main backup would have outgrown one download within a few years with it inside."
        >
          <p className="px-4 pt-3 text-footnote text-text-secondary">
            {history.versions === 0 ? "No versions yet." : `${history.versions} version${history.versions === 1 ? "" : "s"}, ${formatBytes(history.bytes)}.`}
          </p>
          <PagedBackup endpoint="/api/backup/versions" rows="versions" count={history.versions} filename={versionBackupFilename(target)} label="Download the document history" noun="document version" />
        </ListSection>

        <ListSection
          header="Putting one back"
          footer="Restore stays a terminal operation on purpose. Taking a backup should be one click; overwriting the database should not be."
        >
          <div className="px-4 py-4">
            <pre className="data overflow-x-auto text-footnote text-text-secondary">
              npm run db:restore -- --env=preview --file=&lt;file&gt; --photos=&lt;photos file&gt; --versions=&lt;versions file&gt;
            </pre>
            <p className="mt-3 text-footnote text-text-secondary">
              It reports what it would write and does nothing until you add
              <span className="data"> --yes</span>. Rows are matched by id and
              inserted only where missing, so anything created since the backup
              survives. Photos come back after the rest, for the items they
              belong to; the document history depends on nothing and can come
              back alone. Restore into preview and look at it first.
            </p>
          </div>
        </ListSection>
      </PageBody>
    </>
  );
}
