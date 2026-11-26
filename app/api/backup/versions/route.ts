import { versionBackupHead, versionBackupPage } from "@/lib/backup";
import { requireAdmin } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * One page of the documents' history, for Settings → Backup: the versions after
 * `after`, and the file's head with the first page. A page, not the whole
 * history, because a response is capped at 4.5 MB on Vercel and a Manual
 * version is the whole Manual; the page joins the pages into one file. Reads
 * only; ADMIN only.
 */
export async function GET(request: Request) {
  await requireAdmin();
  const url = new URL(request.url);
  const after = url.searchParams.get("after");
  if (after !== null && !/^[a-z0-9]{8,40}$/.test(after)) return Response.json({ error: "Bad page." }, { status: 400 });
  const page = await versionBackupPage(after);
  const head = after ? null : versionBackupHead(process.env.VERCEL_ENV ?? "local", url.host);
  return Response.json({ head, ...page }, { headers: { "Cache-Control": "no-store" } });
}
