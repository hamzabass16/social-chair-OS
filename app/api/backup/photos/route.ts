import { photoBackupHead, photoBackupPage } from "@/lib/backup";
import { requireAdmin } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * One page of the photo file, for Settings → Backup: the photos after `after`,
 * and the file's head with the first page. A page, not the whole file, because
 * a response is capped at 4.5 MB on Vercel and a house's photos are more than
 * that; the page joins the pages into one file. Reads only; ADMIN only.
 */
export async function GET(request: Request) {
  await requireAdmin();
  const url = new URL(request.url);
  const after = url.searchParams.get("after");
  if (after !== null && !/^[a-z0-9]{8,40}$/.test(after)) return Response.json({ error: "Bad page." }, { status: 400 });
  const page = await photoBackupPage(after);
  const head = after ? null : await photoBackupHead(process.env.VERCEL_ENV ?? "local", url.host);
  return Response.json({ head, ...page }, { headers: { "Cache-Control": "no-store" } });
}
