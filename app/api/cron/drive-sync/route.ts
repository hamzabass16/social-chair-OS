import { refuseUnlessCron } from "@/lib/cron-auth";
import { syncAllDocuments } from "@/lib/drive-sync";
import { consumeRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
// A full sync is five documents, each a metadata call and possibly an export.
export const maxDuration = 60;

/**
 * The scheduled Drive sync.
 *
 * Reachable from the internet, so it is guarded three ways.
 *
 * **The secret**, in constant time and failing closed — see `lib/cron-auth.ts`.
 *
 * **Rate limited, and single-flight.** The limiter caps how often a valid
 * caller can make the app spend Google quota; the lock in `lib/drive-sync.ts`
 * means two runs can never write documents at once, however they arrive.
 *
 * The response carries counts only. Per-document errors are already written
 * to the database for the banner, and a cron response is not the place to
 * repeat them.
 */
export async function GET(request: Request) {
  const refused = refuseUnlessCron(request);
  if (refused) return refused;

  const limit = await consumeRateLimit({
    key: "drive-sync:cron",
    limit: 6,
    windowSeconds: 60 * 60,
  });
  if (!limit.allowed) {
    return Response.json({ status: "rate_limited" }, { status: 429 });
  }

  const outcome = await syncAllDocuments();
  if (outcome.status === "busy") {
    // Another run holds the lock. Not an error: it is doing this job.
    return Response.json({ status: "busy" }, { status: 409 });
  }

  return Response.json({
    status: outcome.failed.length === 0 ? "ok" : "partial",
    updated: outcome.updated.length,
    unchanged: outcome.unchanged.length,
    failed: outcome.failed.length,
  });
}
