import "server-only";

import { and, desc, eq, inArray, lte, ne } from "drizzle-orm";

import {
  DEFAULT_WEIGHTS,
  normaliseWeights,
  scoreCohort,
  type BrotherScore,
  type ScoreInput,
  type ScoreWeights,
} from "@/lib/brother-score";
import { db } from "@/lib/db";
import { eventMetrics, events, guests } from "@/lib/db/schema";
import { houseDay } from "@/lib/timeline";

/**
 * How far back the computed half of the score looks.
 *
 * The term is the default because a brother's invite count from two years ago
 * should not decide who works the door tonight.
 */
export type ScoreScope =
  | { kind: "TERM"; termId: string | null }
  | { kind: "RECENT"; events: number }
  | { kind: "ALL" };

export const DEFAULT_RECENT = 3;

export function parseScope(value: string | undefined, termId: string | null): ScoreScope {
  if (value === "ALL") return { kind: "ALL" };
  if (value?.startsWith("RECENT")) {
    const count = Number(value.slice("RECENT".length)) || DEFAULT_RECENT;
    return { kind: "RECENT", events: count };
  }
  return { kind: "TERM", termId };
}

export function scopeLabel(scope: ScoreScope) {
  if (scope.kind === "ALL") return "All time";
  if (scope.kind === "RECENT") return `Last ${scope.events} events`;
  return "This term";
}

/**
 * Who a score is normalised against. Max-normalisation means the cohort changes
 * everyone's score, so it has to match the population being compared.
 *
 * - **ACTIVE** — ranking who is available. A graduated brother's 240 invites
 *   would compress every active score and lose resolution among the people who
 *   can actually be assigned.
 * - **EVERYONE** — All Time is a historical comparison, so the historical
 *   maximum is the right denominator, and a graduated brother's contribution is
 *   what the scope exists to show. Zeroing or dropping him erased it.
 */
export type Cohort = "ACTIVE" | "EVERYONE";

/**
 * This term and Last N events rank the brothers who are here now, so both are
 * **ACTIVE** — a graduated brother never appears in them, even if he invited
 * guests to an event inside the window. All time is **EVERYONE**.
 *
 * The cohort is also who is *listed*. Scoring one population and listing
 * another is how inactive brothers ended up in This term, unscored.
 */
export function cohortFor(scope: ScoreScope): Cohort {
  return scope.kind === "ALL" ? "EVERYONE" : "ACTIVE";
}

/**
 * The same brother legitimately scores differently in different views, which
 * reads as a bug unless the view says what it compared him with.
 */
export function cohortLabel(ranking: Pick<Ranking, "cohort" | "cohortSize" | "inactiveInCohort">) {
  if (ranking.cohort === "ACTIVE") return `Scored against the ${ranking.cohortSize} active brothers.`;
  return `Scored against all ${ranking.cohortSize} brothers, ${ranking.inactiveInCohort} of them inactive.`;
}

export type Ranking = {
  scores: Map<string, BrotherScore>;
  cohort: Cohort;
  /** Who is in the view: listed and scored. The two must be the same set. */
  members: Set<string>;
  cohortSize: number;
  inactiveInCohort: number;
  weights: ScoreWeights;
  /** True when nobody has tuned the weights and the Manual's defaults are in use. */
  usingDefaults: boolean;
  scope: ScoreScope;
  /** Events the computed components were read from. */
  eventCount: number;
  /**
   * Events in scope whose numbers are known to be unreliable. Flagged rather
   * than excluded, the same as everywhere else the historical exports are used.
   */
  unreliable: { name: string; note: string }[];
};

/**
 * Score the roster.
 *
 * Two of the five components are somebody's judgement and live on the brother
 * row; three are counted from guests, over whichever events the scope selects.
 */
export async function loadRanking(
  scope: ScoreScope,
  cohort: Cohort = cohortFor(scope),
): Promise<Ranking> {
  const chapter = await db.query.settings.findFirst({
    columns: { rosterWeights: true },
  });
  const { weights } = normaliseWeights(chapter?.rosterWeights ?? {});
  const usingDefaults = !chapter?.rosterWeights;

  const inScope = await eventsInScope(scope);
  const eventIds = inScope.map((event) => event.id);

  const everyone = await db.query.brothers.findMany({
    columns: { id: true, competency: true, voluntaryHelp: true, active: true },
  });
  const members = new Set(
    everyone.filter((b) => cohort === "EVERYONE" || b.active).map((b) => b.id),
  );
  const roster = everyone.filter((b) => members.has(b.id));

  /*
   * Rejections are excluded but pending rows are not: a submission awaiting a
   * decision is still someone the brother brought in, and the alternative
   * would make a brother's rank move every time the chair works the queue.
   *
   * Revenue counts confirmed money only. An unpaid submission is a debt, and
   * the unpaid list already exists to chase it.
   */
  const tally = new Map<
    string,
    { invites: number; revenue: number; girls: number; guys: number }
  >();

  if (eventIds.length > 0) {
    const rows = await db
      .select({
        brotherId: guests.inviterBrotherId,
        guys: guests.guys,
        girls: guests.girls,
        amountPaid: guests.amountPaid,
        paymentConfirmed: guests.paymentConfirmed,
      })
      .from(guests)
      .where(
        and(inArray(guests.eventId, eventIds), ne(guests.status, "REJECTED")),
      );

    for (const row of rows) {
      if (!row.brotherId) continue;
      const found = tally.get(row.brotherId) ?? {
        invites: 0,
        revenue: 0,
        girls: 0,
        guys: 0,
      };
      found.invites += row.guys + row.girls;
      found.girls += row.girls;
      found.guys += row.guys;
      if (row.paymentConfirmed) found.revenue += Number(row.amountPaid ?? 0);
      tally.set(row.brotherId, found);
    }
  }

  const inputs: ScoreInput[] = roster.map((brother) => {
    const counted = tally.get(brother.id);
    return {
      id: brother.id,
      competency: brother.competency,
      voluntaryHelp: brother.voluntaryHelp,
      invites: counted?.invites ?? 0,
      revenue: counted?.revenue ?? 0,
      girls: counted?.girls ?? 0,
      guys: counted?.guys ?? 0,
    };
  });

  return {
    scores: scoreCohort(inputs, weights),
    cohort,
    members,
    cohortSize: roster.length,
    inactiveInCohort: roster.filter((brother) => !brother.active).length,
    weights,
    usingDefaults,
    scope,
    eventCount: eventIds.length,
    unreliable: await unreliableIn(eventIds),
  };
}

async function eventsInScope(scope: ScoreScope) {
  const shape = { columns: { id: true, name: true } } as const;
  if (scope.kind === "TERM") {
    if (!scope.termId) return [];
    return db.query.events.findMany({ where: eq(events.termId, scope.termId), ...shape });
  }
  if (scope.kind === "RECENT") {
    // Events that have happened. Taking the latest by date alone counted a
    // planned event next month as one of the "last three".
    return db.query.events.findMany({
      where: lte(events.date, houseDay()),
      orderBy: [desc(events.date)],
      limit: scope.events,
      ...shape,
    });
  }
  return db.query.events.findMany(shape);
}

/**
 * One historical export carries an approval column copied from another, so anything
 * derived from a decision on it is untrustworthy. Invite counts survive that
 * — they come from the submission, not the decision — but the chair should
 * still be told which events are behind a number before ranking people by it.
 */
async function unreliableIn(eventIds: string[]) {
  if (eventIds.length === 0) return [];
  const rows = await db
    .select({
      name: events.name,
      note: eventMetrics.dataQualityNote,
      affects: eventMetrics.dataQualityAffects,
    })
    .from(eventMetrics)
    .innerJoin(events, eq(events.id, eventMetrics.eventId))
    .where(inArray(eventMetrics.eventId, eventIds));

  // Unreliable means flagged figures. A note that names none is information.
  return rows
    .filter((row) => row.note && (row.affects ?? []).length > 0)
    .map((row) => ({ name: row.name, note: row.note! }));
}

export { DEFAULT_WEIGHTS };
