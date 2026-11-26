import { asc } from "drizzle-orm";

import { DEFAULT_WEIGHTS } from "@/lib/brother-score";
import {
  cohortLabel,
  loadRanking,
  parseScope,
  scopeLabel,
} from "@/lib/brother-ranking";
import { db } from "@/lib/db";
import { brothers } from "@/lib/db/schema";
import { requireOperator } from "@/lib/session";
import { loadTermContext } from "@/lib/terms";

import { BrothersScreen } from "./brothers-screen";

export const metadata = { title: "Brothers" };

export default async function BrothersPage({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string }>;
}) {
  const user = await requireOperator();
  const [{ scope: requested }, { activeTerm }] = await Promise.all([
    searchParams,
    loadTermContext(),
  ]);

  /*
   * The scope lives in the URL rather than in state: it is the one control on
   * this screen worth being able to send to somebody, and it survives the
   * refresh that follows every edit.
   */
  const scope = parseScope(requested, activeTerm?.id ?? null);

  const [roster, ranking] = await Promise.all([
    db.query.brothers.findMany({ orderBy: [asc(brothers.name)] }),
    loadRanking(scope),
  ]);

  return (
    <BrothersScreen
      // Listed is scored: the view shows exactly its cohort — active brothers,
      // or everyone in All time.
      roster={roster
        .filter((brother) => ranking.members.has(brother.id))
        .map((brother) => ({
          ...brother,
          score: ranking.scores.get(brother.id) ?? null,
        }))}
      canEdit={user.role === "ADMIN"}
      weights={ranking.weights}
      usingDefaultWeights={ranking.usingDefaults}
      defaultWeights={DEFAULT_WEIGHTS}
      scope={requested ?? "TERM"}
      scopeLabel={scopeLabel(scope)}
      cohortNote={cohortLabel(ranking)}
      totals={{
        active: roster.filter((b) => b.active).length,
        inactive: roster.filter((b) => !b.active).length,
      }}
      outOfView={roster.length - ranking.members.size}
      eventCount={ranking.eventCount}
      unreliable={ranking.unreliable}
    />
  );
}
