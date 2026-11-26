import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import {
  eventMetricOverrides,
  eventMetrics,
  type EventMetrics,
  type MetricKey,
} from "@/lib/db/schema";
import type { ComputedMetrics } from "@/lib/ingest/metrics";

/**
 * One figure, and where it came from.
 *
 * Every number the event page shows passes through here, because "263 approved"
 * and "263 approved, entered by hand after the export turned out to be another
 * event's" are different claims and the page must not present them identically.
 */
export type Provenance = "IMPORTED" | "RECORDED" | "MANUAL";

export type ResolvedMetric = {
  key: MetricKey;
  value: number | null;
  source: Provenance;
  /** What the data said, when a person has overridden it. */
  supersededValue: number | null;
  setBy: string | null;
  setAt: Date | null;
  reason: string | null;
  /** The event's data-quality note applies to this figure. */
  flagged: boolean;
};

export type ResolvedMetrics = {
  byKey: Partial<Record<MetricKey, ResolvedMetric>>;
  note: string | null;
  affects: MetricKey[];
  /**
   * Overrides whose figure disagrees with what the latest import computed. The
   * page surfaces these rather than resolving them: a re-import may be the
   * correction, or it may be the same bad export again.
   */
  conflicts: ResolvedMetric[];
};

export async function loadMetricOverrides(eventId: string) {
  return db.query.eventMetricOverrides.findMany({
    where: eq(eventMetricOverrides.eventId, eventId),
    with: { setBy: { columns: { name: true, email: true } } },
  });
}

type OverrideRow = Awaited<ReturnType<typeof loadMetricOverrides>>[number];

/**
 * Layers a chair's assertions over the computed record.
 *
 * Order is deliberate: computed figures are the base, an override replaces one
 * of them and keeps what it replaced, and the data-quality note marks whichever
 * figures it names regardless of which layer supplied them — a flag on a bad
 * import stays visible right up until someone corrects that specific figure.
 */
export function resolveMetrics({
  computed,
  stored,
  overrides,
}: {
  computed: ComputedMetrics | null;
  stored: EventMetrics | null | undefined;
  overrides: OverrideRow[];
}): ResolvedMetrics {
  const note = stored?.dataQualityNote ?? null;
  const affects = ((stored?.dataQualityAffects ?? []) as MetricKey[]).filter(
    Boolean,
  );

  const base: Partial<Record<MetricKey, number | null>> = {
    totalInvites: computed?.totalInvites ?? num(stored?.totalInvites),
    approvedGuests: computed?.approvedGuests ?? num(stored?.approvedGuests),
    approvedRevenue: computed?.approvedRevenue ?? num(stored?.approvedRevenue),
    submittedRevenue:
      computed?.submittedRevenue ?? num(stored?.submittedRevenue),
    walkInRevenue: num(stored?.walkInRevenue),
    totalExpenses: num(stored?.totalExpenses),
    girls: computed?.girls ?? num(stored?.girls),
    guys: computed?.guys ?? num(stored?.guys),
    // The door counts have no computed layer: an override is the only source,
    // so until one is entered the figure is "not recorded", never zero.
    doorGirls: null,
    doorGuys: null,
    sororityGirls: null,
    freeEntries: null,
  };

  const baseSource: Provenance = stored?.computedFrom ? "IMPORTED" : "RECORDED";

  /*
   * Girls and guys are *approved* headcounts, so a note that flags the
   * approvals flags them too, whether or not it names them. The Halloween Night and
   * Masquerade note listed their quotient, `ratio`, but not the operands —
   * so both events showed a clean headcount built from a duplicated approval
   * column, and anything summing headcounts (analytics' composition) took it
   * at its word. Fixed here, where every reader of a metric comes through.
   */
  const approvalsFlagged = affects.includes("approvedGuests");
  const fromApprovals = (key: MetricKey) =>
    approvalsFlagged && (key === "girls" || key === "guys");

  const byKey: Partial<Record<MetricKey, ResolvedMetric>> = {};
  for (const [key, value] of Object.entries(base) as [
    MetricKey,
    number | null,
  ][]) {
    byKey[key] = {
      key,
      value,
      source: baseSource,
      supersededValue: null,
      setBy: null,
      setAt: null,
      reason: null,
      flagged: affects.includes(key) || fromApprovals(key),
    };
  }

  const conflicts: ResolvedMetric[] = [];
  for (const override of overrides) {
    const key = override.metric as MetricKey;
    const computedValue = base[key] ?? null;
    const value = Number(override.value);
    const resolved: ResolvedMetric = {
      key,
      value,
      source: "MANUAL",
      supersededValue: computedValue,
      setBy: override.setBy?.name ?? override.setBy?.email ?? null,
      setAt: override.setAt,
      reason: override.reason,
      // A corrected figure is no longer the unreliable one. Showing "Unreliable"
      // beside "entered by Alex" states two contradictory things about the same
      // number; the correction is the remedy the note was asking for.
      flagged: false,
    };
    byKey[key] = resolved;
    if (computedValue !== null && !nearlyEqual(computedValue, value)) {
      conflicts.push(resolved);
    }
  }

  // Ratios follow their operands, so they are derived after overrides land
  // rather than before — correcting the headcount corrects the ratio.
  const girls = byKey.girls?.value ?? null;
  const guys = byKey.guys?.value ?? null;
  const invites = byKey.totalInvites?.value ?? null;
  const approved = byKey.approvedGuests?.value ?? null;

  byKey.ratio = derived(
    "ratio",
    girls !== null && guys ? girls / guys : null,
    byKey.girls?.source === "MANUAL" || byKey.guys?.source === "MANUAL"
      ? "MANUAL"
      : baseSource,
    affects,
  );
  byKey.approvalRate = derived(
    "approvalRate",
    approved !== null && invites ? approved / invites : null,
    byKey.approvedGuests?.source === "MANUAL" ||
      byKey.totalInvites?.source === "MANUAL"
      ? "MANUAL"
      : baseSource,
    affects,
  );
  byKey.automationRate = derived(
    "automationRate",
    computed?.automationRate ?? null,
    baseSource,
    affects,
  );

  return {
    byKey,
    note,
    affects,
    conflicts,
  };
}

function derived(
  key: MetricKey,
  value: number | null,
  source: Provenance,
  affects: MetricKey[],
): ResolvedMetric {
  return {
    key,
    value,
    source,
    supersededValue: null,
    setBy: null,
    setAt: null,
    reason: null,
    // A quotient inherits its operands' standing: once both are asserted by a
    // person, the ratio built from them is no longer the suspect one either.
    flagged: affects.includes(key) && source !== "MANUAL",
  };
}

function num(value: string | number | null | undefined) {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Money is stored to two decimals, so exact equality is the wrong test. */
function nearlyEqual(a: number, b: number) {
  return Math.abs(a - b) < 0.005;
}

/** Human labels, used by the flag, the override editor, and the conflict panel. */
export const METRIC_LABELS: Record<MetricKey, string> = {
  totalInvites: "Invites",
  approvedGuests: "Approved guests",
  approvedRevenue: "Approved revenue",
  submittedRevenue: "Submitted revenue",
  walkInRevenue: "Walk-in revenue",
  totalExpenses: "Expenses",
  girls: "Girls",
  guys: "Guys",
  doorGirls: "Door girls",
  doorGuys: "Door guys",
  sororityGirls: "Sorority girls",
  freeEntries: "Free entries",
  ratio: "Girl to guy",
  approvalRate: "Approval rate",
  automationRate: "Automation rate",
};

/** Whether a metric reads as money, a count, or a rate — for formatting. */
export function metricShape(key: MetricKey) {
  if (key === "ratio" || key === "approvalRate" || key === "automationRate") {
    return "rate" as const;
  }
  if (key.toLowerCase().includes("revenue") || key === "totalExpenses") {
    return "money" as const;
  }
  return "count" as const;
}

export async function clearComputedMetrics(eventId: string) {
  await db
    .update(eventMetrics)
    .set({ computedFrom: null, computedAt: null })
    .where(eq(eventMetrics.eventId, eventId));
}
