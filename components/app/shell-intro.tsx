import { readFileSync } from "node:fs";
import { join } from "node:path";

import { and, desc, eq, gt, isNull, or } from "drizzle-orm";

import { OnboardingTour, type TourChanges, type TourVariant } from "@/components/app/onboarding-tour";
import { CHANGELOG_FILE, entriesSince, parseChangelog } from "@/lib/changelog";
import { db } from "@/lib/db";
import { syncChanges, users } from "@/lib/db/schema";
import { requireOperator } from "@/lib/session";
import { houseTime } from "@/lib/timeline";
import { seenTourVersion, TOUR_VERSION } from "@/lib/tour";

/** Read on every page: a missing file must never take the app down, only the list. */
function changelog() {
  try {
    return parseChangelog(readFileSync(join(process.cwd(), CHANGELOG_FILE), "utf8"));
  } catch {
    return [];
  }
}

/**
 * Which introduction an operator gets, suspended beside the shell so it never
 * delays a page: a new chair the tour, a viewer the read-only tour, and a
 * returning chair what changed since he last looked — the app's changes and
 * the Manual's Change Log entries recorded since.
 */
export async function ShellIntro() {
  const user = await requireOperator();
  const row = user.id === "preview" ? null : await db.query.users.findFirst({ where: eq(users.id, user.id), columns: { onboardedAt: true, changesSeenAt: true, tourVersion: true } });
  // Anyone who has not taken the current tour gets it, once: a first sign-in, or an older version.
  const toured = user.id === "preview" || seenTourVersion(row ?? null) >= TOUR_VERSION;
  const since = row?.changesSeenAt ?? row?.onboardedAt ?? null;

  const all = changelog();
  // A change closed as the first alignment was bookkeeping, not a change anyone made.
  const real = or(isNull(syncChanges.closedAs), eq(syncChanges.closedAs, "LOGGED"));
  const manualRows = await db.query.syncChanges.findMany({
    where: since ? and(real, gt(syncChanges.createdAt, since)) : real,
    orderBy: [desc(syncChanges.createdAt)],
    limit: since ? 20 : 8,
  });
  const changes: TourChanges = {
    // With nothing seen yet, a replay shows the latest few; otherwise what shipped after the last visit.
    app: since ? entriesSince(all, houseTime(since, "yyyy-MM-dd")) : all.slice(0, 8),
    manual: manualRows.map((change) => ({ date: houseTime(change.createdAt, "yyyy-MM-dd"), summary: change.summary, reason: change.reason, by: change.operatorName || "—" })),
  };

  // The local smoke run signs in as a real operator: no intro over its pictures, though ?tour= still replays one.
  const automatic = !process.env.SMOKE_OPERATOR_EMAIL;
  const variant: TourVariant | null = !automatic ? null : !toured ? (user.role === "ADMIN" ? "new" : "viewer") : since && (changes.app.length || changes.manual.length) ? "returning" : null;
  return <OnboardingTour variant={variant} changes={changes} />;
}
