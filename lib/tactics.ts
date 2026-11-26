/*
 * Tactics: a promo or a trick tried at one party, written down as a bet before
 * doors open and judged after, so the next chairs inherit what worked and what
 * did not. This module is the maths: the readout against the baseline events,
 * the cost, whether the target was met, and the log's running record. Pure,
 * with no database import, so the event page, the Analytics log and
 * `npm run check:tactics` share one rule.
 */
import { EVENT_CLOCK, resolveDueAt } from "@/lib/timeline";

export const TACTIC_TYPES = {
  FREE_ENTRY: "Free entry",
  DISCOUNT: "Discount",
  EARLY_BIRD: "Early-bird",
  DRINK_DEAL: "Drink deal",
  OTHER: "Other",
} as const;
export type TacticType = keyof typeof TACTIC_TYPES;
export const TACTIC_TYPE_KEYS = Object.keys(TACTIC_TYPES) as [TacticType, ...TacticType[]];

export const TARGETS = { GIRLS: "Girls", GUYS: "Guys", EVERYONE: "Everyone" } as const;
export type Target = keyof typeof TARGETS;
export const TARGET_KEYS = Object.keys(TARGETS) as [Target, ...Target[]];

export const VERDICTS = { WORKED: "Worked", DIDNT_WORK: "Didn't work", UNCLEAR: "Unclear" } as const;
export type Verdict = keyof typeof VERDICTS;
export const VERDICT_KEYS = Object.keys(VERDICTS) as [Verdict, ...Verdict[]];

/** What the hypothesis promises to move, read from the event's figures after the party. */
export const TARGET_METRICS = {
  invites: { label: "Sign-ups", shape: "count", approval: false },
  approved: { label: "Approved headcount", shape: "count", approval: true },
  girls: { label: "Approved girls", shape: "count", approval: true },
  guys: { label: "Approved guys", shape: "count", approval: true },
  ratio: { label: "Girl to guy", shape: "ratio", approval: true },
  revenue: { label: "Revenue", shape: "money", approval: true },
  attended: { label: "Attended", shape: "count", approval: false },
} as const;
export type TargetMetric = keyof typeof TARGET_METRICS;
export const TARGET_METRIC_KEYS = Object.keys(TARGET_METRICS) as [TargetMetric, ...TargetMetric[]];

/** A threshold the figure must reach, or a lift on the baseline average, in percent. */
export const TARGET_KINDS = { AT_LEAST: "at least", LIFT_PERCENT: "up on the baseline by" } as const;
export type TargetKind = keyof typeof TARGET_KINDS;
export const TARGET_KIND_KEYS = Object.keys(TARGET_KINDS) as [TargetKind, ...TargetKind[]];

/** The most baseline events a tactic compares against. */
export const BASELINE_MAX = 6;
/** The default: the last completed events of the same type before this one. */
export const BASELINE_DEFAULT = 3;

export type FlaggableKey = TargetMetric | "freeEntries";

/** One event's figures as the readout needs them. Null is "not recorded", never zero. */
export type TacticFigures = {
  id: string;
  name: string;
  date: string;
  invites: number | null;
  approved: number | null;
  girls: number | null;
  guys: number | null;
  ratio: number | null;
  /** Confirmed revenue, plus walk-in where it is recorded; null when confirmed is not. */
  revenue: number | null;
  /** Walk-in revenue is not recorded, so `revenue` is confirmed only. */
  revenuePartial: boolean;
  /** Whole only: a half-entered hand count or a disputed scanner figure is null here. */
  attended: number | null;
  freeEntries: number | null;
  /** Each figure's own data-quality flag, as the event page resolves it. A flagged figure is never compared or averaged. */
  flagged: Partial<Record<FlaggableKey, boolean>>;
};

/** A figure is flagged on its own, or because the approval figures it derives from are. */
export function isFlagged(event: TacticFigures, key: FlaggableKey) {
  if (event.flagged[key]) return true;
  return key !== "freeEntries" && TARGET_METRICS[key].approval && Boolean(event.flagged.approved);
}

export type TacticBet = {
  type: TacticType;
  target: Target;
  cap: number | null;
  costPerUse: number | null;
  targetMetric: TargetMetric;
  targetKind: TargetKind;
  targetValue: number;
};

export type Comparison = {
  key: TargetMetric;
  label: string;
  event: number | null;
  /** The mean over the usable baseline events, or null when none has the figure. */
  baseline: number | null;
  baselineEvents: number;
  /** (event − baseline) ÷ baseline, as a fraction; null without both. */
  lift: number | null;
  /** Revenue only: where walk-in revenue is not recorded, so the figure is confirmed only. */
  partial: { event: boolean; baselineEvents: number } | null;
};

export type Readout = {
  comparisons: Comparison[];
  /** What the tactic cost: free entries × cost per use, or the cap as an estimate. */
  cost: { value: number; estimated: boolean; note: string } | null;
  /** Why there is no cost figure. */
  costNote: string | null;
  /** Revenue less the cost; an estimate when the cost is one. */
  netRevenue: { value: number; estimated: boolean } | null;
  target: { sentence: string; actual: number | null; met: boolean | null; note: string };
  /** A sentence when the figures cannot carry a verdict, so the chair is pointed at UNCLEAR rather than guessing. */
  suggestUnclear: string | null;
};

const mean = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);

const usable = (key: TargetMetric, event: TacticFigures) => (isFlagged(event, key) ? null : event[key]);

/** The baseline mean for one metric: a flagged figure is left out, never averaged. */
export function baselineMean(key: TargetMetric, baseline: TacticFigures[]) {
  const values = baseline.map((event) => usable(key, event)).filter((value): value is number => value !== null);
  return { value: mean(values), events: values.length };
}

export function compare(key: TargetMetric, event: TacticFigures, baseline: TacticFigures[]): Comparison {
  const value = usable(key, event);
  const base = baselineMean(key, baseline);
  const partial =
    key === "revenue"
      ? { event: value !== null && event.revenuePartial, baselineEvents: baseline.filter((entry) => usable(key, entry) !== null && entry.revenuePartial).length }
      : null;
  return {
    key,
    label: TARGET_METRICS[key].label,
    event: value,
    baseline: base.value,
    baselineEvents: base.events,
    lift: value !== null && base.value !== null && base.value !== 0 ? (value - base.value) / base.value : null,
    partial: partial && (partial.event || partial.baselineEvents > 0) ? partial : null,
  };
}

/** "Confirmed only for this event and 2 baseline events: walk-in revenue not entered." */
export function describePartial(comparison: Comparison) {
  if (!comparison.partial) return null;
  const where = [comparison.partial.event ? "this event" : null, comparison.partial.baselineEvents > 0 ? `${comparison.partial.baselineEvents} baseline ${comparison.partial.baselineEvents === 1 ? "event" : "events"}` : null].filter(Boolean);
  return `Confirmed only for ${where.join(" and ")}: walk-in revenue not entered.`;
}

/** "Girl to guy at least 1.2", "Sign-ups up on the baseline by 20%". */
export function describeTarget(bet: Pick<TacticBet, "targetMetric" | "targetKind" | "targetValue">) {
  const wanted = bet.targetKind === "LIFT_PERCENT" ? `${formatNumber(bet.targetValue)}%` : formatMetric(bet.targetMetric, bet.targetValue);
  return `${TARGET_METRICS[bet.targetMetric].label} ${TARGET_KINDS[bet.targetKind]} ${wanted}`;
}

/**
 * The readout after the party. Every figure names its basis, a missing one
 * stays missing, and a target that cannot be judged says so instead of being
 * called met or missed.
 */
export function readout(bet: TacticBet, event: TacticFigures, baseline: TacticFigures[]): Readout {
  const comparisons = (["invites", "girls", "guys", "ratio", "revenue", "attended"] as const).map((key) => compare(key, event, baseline));

  let cost: Readout["cost"] = null;
  let costNote: string | null = null;
  const freeEntries = isFlagged(event, "freeEntries") ? null : event.freeEntries;
  if (bet.costPerUse === null) {
    costNote = "No cost per use was recorded, so the cost cannot be worked out.";
  } else if (freeEntries !== null) {
    cost = { value: freeEntries * bet.costPerUse, estimated: false, note: `${formatNumber(freeEntries)} free entries × ${formatMetric("revenue", bet.costPerUse)}` };
  } else if (bet.cap !== null) {
    cost = { value: bet.cap * bet.costPerUse, estimated: true, note: `An estimate: the cap of ${formatNumber(bet.cap)} × ${formatMetric("revenue", bet.costPerUse)}. Enter free entries under Correct figures for the real cost.` };
  } else {
    costNote = "Free entries are not entered and the tactic has no cap, so the cost cannot be worked out.";
  }

  const revenue = compare("revenue", event, baseline).event;
  const netRevenue = revenue !== null && cost !== null ? { value: revenue - cost.value, estimated: cost.estimated } : null;

  const targeted = compare(bet.targetMetric, event, baseline);
  const sentence = describeTarget(bet);
  const partialNote = describePartial(targeted);
  let target: Readout["target"];
  if (targeted.event === null) {
    target = { sentence, actual: null, met: null, note: `${TARGET_METRICS[bet.targetMetric].label} is not recorded for this event${isFlagged(event, bet.targetMetric) ? ", or is flagged as unreliable" : ""}.` };
  } else if (bet.targetKind === "AT_LEAST") {
    const met = targeted.event >= bet.targetValue;
    target = { sentence, actual: targeted.event, met, note: `${formatMetric(bet.targetMetric, targeted.event)} against ${formatMetric(bet.targetMetric, bet.targetValue)} wanted.${partialNote ? ` ${partialNote}` : ""}` };
  } else if (targeted.lift === null) {
    target = { sentence, actual: targeted.event, met: null, note: "No baseline event has this figure, so the lift cannot be worked out." };
  } else {
    const lift = targeted.lift * 100;
    target = { sentence, actual: targeted.event, met: lift >= bet.targetValue, note: `${formatPercent(targeted.lift)} on the baseline of ${formatMetric(bet.targetMetric, targeted.baseline!)} over ${targeted.baselineEvents} ${targeted.baselineEvents === 1 ? "event" : "events"}, against ${formatNumber(bet.targetValue)}% wanted.${partialNote ? ` ${partialNote}` : ""}` };
  }

  const missing: string[] = [];
  if (bet.type === "FREE_ENTRY" && freeEntries === null) missing.push("free entries");
  if (bet.targetMetric === "attended" && event.attended === null) missing.push("attended");
  const suggestUnclear =
    target.met === null
      ? `The target cannot be judged: ${target.note.replace(/\.$/, "")}. Record it as unclear rather than guess.`
      : missing.length > 0
        ? `The door figures are missing (${missing.join(", ")}): enter them under Correct figures, or record the verdict as unclear rather than guess.`
        : null;

  return { comparisons, cost, costNote, netRevenue, target, suggestUnclear };
}

/** The last completed events of the same type before this one, newest first. */
export function pickBaseline<T extends { id: string; date: string; type: string; status: string }>(event: { id: string; date: string; type: string }, candidates: T[], count = BASELINE_DEFAULT): T[] {
  return candidates
    .filter((candidate) => candidate.id !== event.id && candidate.status === "COMPLETE" && candidate.type === event.type && candidate.date < event.date)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, count);
}

/** The girls' or guys' price from the event's own snapshotted tariff, for a free entry; nothing otherwise. */
export function defaultCostPerUse(type: TacticType, target: Target, rules: { appliesToField: string; unitPrice: number }[]) {
  if (type !== "FREE_ENTRY") return null;
  const field = target === "GUYS" ? "guys" : "girls";
  return rules.find((rule) => rule.appliesToField === field)?.unitPrice ?? null;
}

/** When doors open: the event's own time, or the standard clock for its type, which always has one. */
export function doorsOpenAt(event: { date: string; type: "PARTY" | "DARTY"; doorsOpen: Date | null }) {
  return event.doorsOpen ?? resolveDueAt(event.date, 0, EVENT_CLOCK[event.type].doorsOpen)!;
}

/** The hypothesis and baseline lock once doors open, so the bet cannot be rewritten after the result is known. */
export function tacticLocked(event: { date: string; type: "PARTY" | "DARTY"; doorsOpen: Date | null }, now: Date = new Date()) {
  return now.getTime() >= doorsOpenAt(event).getTime();
}

/** A tactic written down after doors opened was not a bet set in advance; the log says so. */
export function recordedAfterDoors(createdAt: Date, event: { date: string; type: "PARTY" | "DARTY"; doorsOpen: Date | null }) {
  return createdAt.getTime() >= doorsOpenAt(event).getTime();
}

export type LogEntry = { type: TacticType; verdict: Verdict | null; lift: number | null };

export type TypeRecord = {
  type: TacticType;
  label: string;
  total: number;
  worked: number;
  didntWork: number;
  unclear: number;
  undecided: number;
  /** The mean lift on each tactic's own target metric, over the decided ones that have one. */
  averageLift: number | null;
};

/** The running record per type: "Free entry: 2 worked, 1 unclear". Failures stay in on purpose. */
export function summariseLog(entries: LogEntry[]): TypeRecord[] {
  return TACTIC_TYPE_KEYS.map((type) => {
    const mine = entries.filter((entry) => entry.type === type);
    const lifts = mine.filter((entry) => entry.verdict !== null && entry.lift !== null).map((entry) => entry.lift as number);
    return {
      type,
      label: TACTIC_TYPES[type],
      total: mine.length,
      worked: mine.filter((entry) => entry.verdict === "WORKED").length,
      didntWork: mine.filter((entry) => entry.verdict === "DIDNT_WORK").length,
      unclear: mine.filter((entry) => entry.verdict === "UNCLEAR").length,
      undecided: mine.filter((entry) => entry.verdict === null).length,
      averageLift: mean(lifts),
    };
  }).filter((record) => record.total > 0);
}

/** "2 worked, 1 unclear": the counts alone, for a row whose label is the type. */
export function recordCounts(record: TypeRecord) {
  return [
    record.worked ? `${record.worked} worked` : null,
    record.didntWork ? `${record.didntWork} didn't` : null,
    record.unclear ? `${record.unclear} unclear` : null,
    record.undecided ? `${record.undecided} not yet judged` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

export function recordSentence(record: TypeRecord) {
  return `${record.label}: ${recordCounts(record)}`;
}

/* ── Formatting ── */

export function formatNumber(value: number) {
  return Math.abs(value) >= 100 ? Math.round(value).toLocaleString("en-US") : String(Math.round(value * 100) / 100);
}

export function formatMetric(key: TargetMetric, value: number | null) {
  if (value === null) return "—";
  const shape = TARGET_METRICS[key].shape;
  if (shape === "ratio") return `${value.toFixed(2)}:1`;
  if (shape === "money") return `$${Math.round(value).toLocaleString("en-US")}`;
  return formatNumber(value);
}

/** A lift as "+18%" or "−5%". */
export function formatPercent(fraction: number | null) {
  if (fraction === null) return "—";
  const percent = Math.round(fraction * 100);
  return `${percent > 0 ? "+" : percent < 0 ? "−" : ""}${Math.abs(percent)}%`;
}
