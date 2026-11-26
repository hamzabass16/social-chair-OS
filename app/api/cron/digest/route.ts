import { refuseUnlessCron } from "@/lib/cron-auth";
import { loadRunwayTasks, loadUnimported } from "@/lib/dashboard";
import { buildDigest } from "@/lib/digest";
import { sendToAdmins } from "@/lib/push";
import { consumeRateLimit, releaseRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * The daily digest: 12:00 UTC, 8:00 AM at the house in summer time, 7:00 AM in
 * winter. One push to every ADMIN device, and only when there is something to
 * do — see `lib/digest.ts`.
 *
 * Once a day and no more, by design of the free plan: Hobby runs each cron at
 * most daily, somewhere within the scheduled hour. There are no intraday
 * reminders because there is nothing to fire them.
 *
 * Guarded like the Drive sync — the secret, then a limit of one per 20 hours,
 * which is also what stops a cron delivered twice from notifying twice. A run
 * that reaches no device gives the limit back, answers 502 so the failure
 * shows in Vercel's cron log, and can be run again the same day.
 */
export async function GET(request: Request) {
  const refused = refuseUnlessCron(request);
  if (refused) return refused;

  const limit = await consumeRateLimit({ key: "digest:cron", limit: 1, windowSeconds: 20 * 60 * 60 });
  if (!limit.allowed) return Response.json({ status: "already_sent" }, { status: 429 });

  const [tasks, unimported] = await Promise.all([loadRunwayTasks(), loadUnimported()]);
  const digest = buildDigest({
    tasks,
    unimported: unimported.map(({ id, name, date }) => ({ id, name, date })),
  });
  if (!digest) return Response.json({ status: "nothing_to_say" });

  const outcome = await sendToAdmins(digest);
  if (!outcome.configured) {
    await releaseRateLimit("digest:cron");
    return Response.json({ status: "not_configured" }, { status: 503 });
  }
  if (outcome.sent === 0 && outcome.failed > 0) {
    await releaseRateLimit("digest:cron");
    return Response.json({ status: "failed", sent: 0, failed: outcome.failed }, { status: 502 });
  }
  // Counts only: which devices exist is nobody's business but the chair's.
  return Response.json({ status: "sent", sent: outcome.sent, removed: outcome.removed, failed: outcome.failed });
}
