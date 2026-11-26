import "server-only";

import { loadCompleteEvents, resolveEvent } from "@/lib/analytics";
import {
  DEFAULTS,
  SERVINGS_PER_BATCH,
  SERVINGS_PER_GUEST_DEFAULT,
} from "@/lib/beverage";
import { loadPacingForecast } from "@/lib/pacing";

type Floors = "ONE" | "TWO";

export type GuestDefault = {
  value: number;
  low: number | null;
  high: number | null;
  source: "FORECAST" | "HISTORY" | "MANUAL";
  /** Shown under the field: where the number came from, always. */
  label: string;
  reset: string;
};

const floorWord = (floors: Floors) => (floors === "ONE" ? "one-floor" : "two-floor");

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * The expected-guests default, for both floor counts — the page needs both
 * when no event is selected and the chair picks floors. **Never empty, and it
 * always says where it came from.** In order:
 *
 * 1. **The forecast**, for the selected event: its projected invites × the
 *    pooled approval rate of past events with clean approval figures. The
 *    forecast projects invites, not approved guests, and the label says so.
 *    It projects from invites so far, so an event with nothing in yet would
 *    project zero — treated as no forecast, not as a forecast of zero.
 * 2. **History**: the median approved guests of completed events with the same
 *    floor count, flagged figures excluded.
 * 3. **The Manual**: its batch default for the floors, worked back to guests.
 *    Today this is the one-floor answer — the only one-floor event is
 *    Masquerade, whose approval figures are flagged.
 */
export async function loadGuestDefaults(
  event: { id: string; date: string; floors: Floors; type: "PARTY" | "DARTY" } | null,
): Promise<Record<Floors, GuestDefault>> {
  const complete = await loadCompleteEvents();
  const history = await Promise.all(
    complete.map(async (e) => {
      const { metric } = await resolveEvent(e);
      return { name: e.name, floors: e.floors, approved: metric("approvedGuests"), invited: metric("totalInvites") };
    }),
  );
  const clean = history.filter(
    (h) => h.approved.value !== null && !h.approved.flagged && h.invited.value && !h.invited.flagged,
  );
  const invited = clean.reduce((n, h) => n + (h.invited.value ?? 0), 0);
  const rate = invited > 0 ? clean.reduce((n, h) => n + (h.approved.value ?? 0), 0) / invited : null;

  const fromHistory = (floors: Floors): GuestDefault => {
    const same = clean.filter((h) => h.floors === floors);
    if (same.length > 0) {
      const value = Math.round(median(same.map((h) => h.approved.value!)));
      return {
        value,
        low: null,
        high: null,
        source: "HISTORY",
        label: `Based on past ${floorWord(floors)} events: median approved guests of ${same.map((h) => h.name).join(" and ")}.`,
        reset: "Reset to past events",
      };
    }
    const batches = DEFAULTS[floors].batches;
    return {
      value: Math.round((batches * SERVINGS_PER_BATCH) / SERVINGS_PER_GUEST_DEFAULT),
      low: null,
      high: null,
      source: "MANUAL",
      label: `No completed ${floorWord(floors)} event has reliable approval figures, so this is the Manual's ${batches} batches worked back to guests.`,
      reset: "Reset to the Manual",
    };
  };

  const result = { ONE: fromHistory("ONE"), TWO: fromHistory("TWO") };

  if (event && rate !== null) {
    const forecast = await loadPacingForecast(event);
    if (forecast.projected !== null && forecast.soFar > 0) {
      const scale = (n: number | null) => (n === null ? null : Math.round(n * rate));
      const value = scale(forecast.projected)!;
      const low = scale(forecast.projectedLow);
      const high = scale(forecast.projectedHigh);
      result[event.floors] = {
        value,
        low,
        high,
        source: "FORECAST",
        label: `From forecast: ${value}${low !== null && high !== null ? ` (range ${low}–${high})` : ""} — ${forecast.projected} projected invites × ${Math.round(rate * 100)}% approval. ${forecast.caveat}`,
        reset: "Reset to forecast",
      };
    }
  }

  return result;
}

/**
 * Expected walk-ins. Zero until the scanner reports who actually came.
 *
 * The seam: once check-ins exist, this is where a measured show rate — walk-ins
 * as a share of approved guests at comparable past events — replaces the zero.
 * The page already adds walk-ins to the guest count; only this default changes.
 */
export function walkInDefault(): { value: number; label: string } {
  return { value: 0, label: "Not counted in approved guests. Door data will set this default once the scanner reports." };
}
