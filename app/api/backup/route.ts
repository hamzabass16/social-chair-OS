import { backupFilename, buildBackup, recordBackup } from "@/lib/backup";
import { BACKUP_RESPONSE_CAP_BYTES, withinResponseCap } from "@/lib/backup-tables";
import { requireAdmin } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * The backup, downloaded by whoever clicked.
 *
 * **POST, reached from a plain `<form method="post">` and no JavaScript.** The
 * standing rule is that any browser API which can be permission-denied needs a
 * fallback to what is already on screen; a scripted download — Blob, object
 * URL, synthetic click — is exactly that kind of API, and there is no sensible
 * fallback for a file too large to put on screen. A form submission is a
 * navigation. It cannot be blocked, it works with JavaScript off, and the
 * browser's own download UI takes it from there.
 *
 * POST rather than GET because it writes `lastBackupAt`, and because the
 * session cookie is SameSite=Lax — which means a cross-site POST arrives with
 * no cookie and fails the admin check on its own. The Origin check below is
 * belt and braces for that.
 *
 * The next chair will not run `npm run db:export`. He will click a button, and
 * only if something tells him to — hence the dashboard nudge this feeds.
 */
export async function POST(request: Request) {
  const operator = await requireAdmin();

  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return new Response("Cross-origin request refused.", { status: 403 });
  }

  const host = new URL(request.url).host;
  /*
   * Straight from VERCEL_ENV, so a preview deployment's file says "preview"
   * rather than something generic. `db:restore` prints a note when a file is
   * restored into a different environment than it came from, and that note is
   * only useful if the name is honest.
   */
  const target = process.env.VERCEL_ENV ?? "local";

  const payload = await buildBackup(target, host);

  /*
   * Serialise before recording. If this throws, no backup happened, and
   * marking it first would have silenced the nudge for thirty days on a file
   * that never reached anyone. Compact: pretty-printing doubled the size, and
   * the file is read by `db:restore`, not by a person.
   */
  const body = JSON.stringify(payload);

  /*
   * Vercel serves one response up to 4.5 MB. Past it the button gave Vercel's
   * own error page, and the nudge stayed. Refused here instead, with what to
   * do, and nothing recorded: a backup nobody received does not count.
   */
  const bytes = Buffer.byteLength(body);
  if (!withinResponseCap(bytes)) {
    return new Response(
      `The backup has grown to ${(bytes / 1_048_576).toFixed(1)} MB, past the ${(BACKUP_RESPONSE_CAP_BYTES / 1_048_576).toFixed(1)} MB one download can carry. Nothing was downloaded, and the backup date was not recorded. Take it from a terminal instead, which has no such limit: npm run db:export -- --env=production. Then tell the technical steward: the app's backup needs paging, like its photos and document history.`,
      { status: 413, headers: { "content-type": "text/plain; charset=utf-8" } },
    );
  }

  /*
   * `recordBackup` returns false when there is no settings row, and the file
   * downloads perfectly either way — which is the trap. The nudge would keep
   * asking, `/more/backup` would keep reading "Never", and `db:migrate` would
   * refuse every future migration until somebody reached for --skip-backup.
   * A backup nobody can prove they took disarms the guard it exists to feed,
   * so this fails the request rather than handing over a file that does not
   * count.
   */
  if (!(await recordBackup(operator.email ?? null))) {
    return new Response(
      "The backup was built but could not be recorded, because this database has no chapter settings row. Nothing was downloaded — a backup that does not count would leave the migration guard disarmed. Sign in as an admin to bootstrap settings, or use: npm run db:export -- --env=<target>",
      { status: 500, headers: { "content-type": "text/plain; charset=utf-8" } },
    );
  }

  return new Response(body, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${backupFilename(target)}"`,
      "content-length": String(bytes),
      "cache-control": "no-store",
    },
  });
}
