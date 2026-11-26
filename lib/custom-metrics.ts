import "server-only";

import { asc, isNull } from "drizzle-orm";

import type { EventFigures } from "@/lib/analytics";
import { attendanceNeedsAttention } from "@/lib/attendance";
import { db } from "@/lib/db";
import { customMetrics, type CustomMetric } from "@/lib/db/schema";
import { compile, evaluate, formatResult, termTotal, type Input, type Variable } from "@/lib/formula";

/** The live metrics, in the chair's order; retired ones only when asked. */
export function loadCustomMetrics(includeRetired = false) {
  return db.query.customMetrics.findMany({
    where: includeRetired ? undefined : isNull(customMetrics.retiredAt),
    orderBy: [asc(customMetrics.sortOrder), asc(customMetrics.createdAt)],
  });
}

const NOT_IMPORTED = "No guest list imported for this event.";
const NOT_RECORDED_AT_THE_DOOR = "Not recorded. Enter it under Correct figures after doors close.";

/** An event's figures as formula inputs, each missing one with its reason. */
export function inputsOf(event: EventFigures): Record<Variable, Input> {
  const cell = (m: { value: number | null; flagged: boolean } | null, reason: string): Input =>
    m && m.value !== null ? { value: m.value, flagged: m.flagged } : { value: null, flagged: m?.flagged ?? false, reason };
  return {
    invites: cell(event.invited, NOT_IMPORTED),
    submissions: event.submissions > 0 ? { value: event.submissions, flagged: false } : { value: null, flagged: false, reason: NOT_IMPORTED },
    approved: cell(event.approved, NOT_IMPORTED),
    girls: cell(event.girls, NOT_IMPORTED),
    guys: cell(event.guys, NOT_IMPORTED),
    paid: cell(event.paid, NOT_IMPORTED),
    // A half count, or a scanner figure the hand count disputes, is flagged: a
    // show-up rate built on it would look as sound as one on a full count.
    attended: event.attended === null ? { value: null, flagged: false, reason: "No scanner check-ins and no door count entered." } : { value: event.attended, flagged: attendanceNeedsAttention(event.attendance) },
    door_girls: cell(event.doorGirls, NOT_RECORDED_AT_THE_DOOR),
    door_guys: cell(event.doorGuys, NOT_RECORDED_AT_THE_DOOR),
    sorority_girls: cell(event.sororityGirls, NOT_RECORDED_AT_THE_DOOR),
    free_entries: cell(event.freeEntries, NOT_RECORDED_AT_THE_DOOR),
    unpaid_guests: cell(event.unpaidGuests, NOT_IMPORTED),
    unpaid_value: cell(event.owed, NOT_IMPORTED),
    submitted_revenue: cell(event.submittedRevenue, "No submitted revenue recorded."),
    revenue: cell(event.revenue, "No confirmed revenue recorded."),
    walk_in_revenue: cell(event.walkInRevenue, "No walk-in revenue recorded."),
    expenses: cell(event.expenses, "No expenses recorded."),
    floors: { value: event.floors === "TWO" ? 2 : 1, flagged: false },
  };
}

export type MetricCell = { display: string; flagged: boolean; reason: string | null };

/** Each metric for each event, and each metric's total over a set of events. */
export function computeMetrics(metrics: CustomMetric[], events: EventFigures[]) {
  const inputs = new Map(events.map((event) => [event.id, inputsOf(event)]));
  return metrics.map((metric) => {
    const compiled = compile(metric.formula);
    if (!compiled.ok) {
      const broken: MetricCell = { display: "—", flagged: false, reason: compiled.reason };
      return { metric, byEvent: new Map(events.map((event) => [event.id, broken])), total: { cell: broken, events: [] as string[] } };
    }
    const byEvent = new Map(
      events.map((event) => {
        const result = evaluate(compiled.tree, inputs.get(event.id)!);
        return [event.id, { display: formatResult(result, metric.format), flagged: result.flagged, reason: result.reason }] as const;
      }),
    );
    const total = termTotal(
      compiled.tree,
      compiled.variables,
      events.map((event) => ({ name: event.name, inputs: inputs.get(event.id)! })),
    );
    return { metric, byEvent, total: { cell: { display: formatResult(total.result, metric.format), flagged: false, reason: total.result.reason }, events: total.events } };
  });
}
