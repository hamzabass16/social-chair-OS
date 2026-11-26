import "server-only";

import { medianFractions, project, settledSoFar } from "@/lib/arrival";
import { loadLiveArrival, loadPastArrivals } from "@/lib/arrival-data";

/**
 * Where this event is against the ones before it.
 *
 * **Every past event with guest data counts.** The curve is built from
 * submission times and headcounts, which no approval flag touches — a copied
 * approval column says nothing about when people submitted. Only the step that
 * turns projected invites into projected *approved* guests
 * (`lib/beverage-defaults.ts`) leaves flagged approval figures out.
 *
 * The live event and the past ones come through the same `arrivalCurve`, so a
 * partial mid-week import projects from exactly what has arrived so far.
 *
 * The caveat is returned with the projection rather than left in a document:
 * a chair who trusts a projection built on three events over-buys, and the
 * number that is wrong is a keg order.
 */

export type PacingPoint = {
  daysBefore: number;
  /** Median share of the final total that had arrived by this day. */
  medianFraction: number;
  minFraction: number;
  maxFraction: number;
};

export type PacingForecast = {
  curve: PacingPoint[];
  /** Past events with timestamped guest data. */
  sampleSize: number;
  daysOut: number | null;
  /** Invites in so far for the event being forecast. */
  soFar: number;
  projected: number | null;
  /** The range the sample actually spans, not a false precision. */
  projectedLow: number | null;
  projectedHigh: number | null;
  /** YYYY-MM-DD the ticket form goes live. */
  invitesOpen: string;
  open: boolean;
  /** One sentence saying how far to trust the number. */
  caveat: string;
};

/** Below this the projection is arithmetic on noise and is not shown at all. */
const MIN_SAMPLE = 2;
const TRUSTED_SAMPLE = 5;

export async function loadPacingForecast(
  event: { id: string; date: string; type: "PARTY" | "DARTY" },
): Promise<PacingForecast> {
  // Only events that have happened: an upcoming one's partial list is not a final total.
  const [history, live] = await Promise.all([loadPastArrivals(), loadLiveArrival(event)]);
  const curve = medianFractions(history.map((past) => past.curve)).map((point) => ({
    daysBefore: point.daysBefore,
    medianFraction: point.median,
    minFraction: point.min,
    maxFraction: point.max,
  }));

  const soFar = live.curve.total;
  // Parties are compared with parties, darties with darties.
  const past = history.filter((entry) => entry.type === event.type).map((entry) => entry.curve);
  const settled = live.daysOut !== null ? settledSoFar(live.curve, live.daysOut) : null;
  const projection = live.open && past.length >= MIN_SAMPLE && settled !== null ? project(past, settled, live.daysOut! + 1) : null;

  return {
    curve,
    sampleSize: history.length,
    daysOut: live.daysOut,
    soFar,
    projected: projection?.projected ?? null,
    projectedLow: projection?.low ?? null,
    projectedHigh: projection?.high ?? null,
    invitesOpen: live.invitesOpen,
    open: live.open,
    caveat: describeConfidence(history.length),
  };
}

/**
 * How far to trust it, in one sentence, shown next to the number. Blunt on
 * purpose: "directional at best" is more useful to someone about to order kegs
 * than a confidence interval they will not read.
 */
function describeConfidence(sample: number) {
  if (sample === 0) return "No past event has timestamped submissions yet.";
  if (sample < MIN_SAMPLE) return "One past event to compare against. Too few to project from — this is history, not a forecast.";
  if (sample < TRUSTED_SAMPLE) return `Built on ${sample} past events. Directional at best — treat the range, not the middle, as the answer.`;
  return `Built on ${sample} past events.`;
}
