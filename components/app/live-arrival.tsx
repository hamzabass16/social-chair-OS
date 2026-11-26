import { format, parseISO } from "date-fns";

import { ArrivalChart } from "@/components/app/arrival-chart";
import { forecastBand, liveSentence, project, settledSoFar, seriesOf } from "@/lib/arrival";
import { loadLiveArrival, loadPastArrivals, loadPosts, markersFor } from "@/lib/arrival-data";

/**
 * A live event against history: this event bold up to today, past events
 * muted with their median, and the forecast range shaded to doors. Every line
 * comes through `arrivalCurve`, so the live one cannot be counted differently.
 */
export async function LiveArrival({
  event,
  className,
}: {
  event: { id: string; name: string; date: string; type: "PARTY" | "DARTY" };
  className?: string;
}) {
  const [history, live, posts] = await Promise.all([loadPastArrivals(), loadLiveArrival(event), loadPosts(event.id)]);
  const markers = markersFor(event, posts);

  if (!live.open) {
    return (
      <p className={`px-4 py-3 text-subhead text-text-secondary ${className ?? ""}`}>
        Forecast starts when invites open on {format(parseISO(live.invitesOpen), "EEEE d MMMM")}.
      </p>
    );
  }
  if (live.daysOut === null) return null;

  // Parties are compared with parties, darties with darties.
  const past = history.filter((entry) => entry.type === event.type).map((entry) => entry.curve);
  const soFar = live.curve.total;
  const settled = settledSoFar(live.curve, live.daysOut);
  const projection = past.length >= 2 && settled !== null ? project(past, settled, live.daysOut + 1) : null;
  const band =
    projection && projection.low !== null && projection.high !== null && live.daysOut <= 14
      ? forecastBand(past, soFar, live.daysOut, projection.low, projection.high)
      : undefined;

  return (
    <ArrivalChart
      className={className}
      caption="Invites against past events"
      summary={liveSentence(event.name, soFar, live.daysOut, past)}
      current={{ id: event.id, name: event.name, date: event.date, ...seriesOf(live.curve, "invites") }}
      past={history.map((entry) => ({ id: entry.id, name: entry.name, date: entry.date, ...seriesOf(entry.curve, "invites") }))}
      band={band}
      markers={markers}
    />
  );
}

/** A past event's run-up, bold, against every other past event. */
export async function PastEventArrival({ eventId, className }: { eventId: string; className?: string }) {
  const [history, posts] = await Promise.all([loadPastArrivals(), loadPosts(eventId)]);
  const own = history.find((entry) => entry.id === eventId);
  if (!own) {
    return <p className={`px-4 py-8 text-center text-subhead text-text-secondary ${className ?? ""}`}>No submission times in this import, so there is no curve to draw.</p>;
  }
  const others = history.filter((entry) => entry.id !== eventId);
  const lateShare = own.curve.finalInvites
    ? Math.round((own.curve.points.filter((p) => p.daysBefore <= 1).reduce((sum, p) => sum + p.invites, 0) / own.curve.finalInvites) * 100)
    : 0;
  return (
    <ArrivalChart
      className={className}
      caption="Invites over the run-up"
      summary={`${own.curve.finalInvites.toLocaleString()} invites by doors, ${lateShare}% in the final 48 hours.`}
      current={{ id: own.id, name: own.name, date: own.date, ...seriesOf(own.curve, "invites") }}
      past={others.map((entry) => ({ id: entry.id, name: entry.name, date: entry.date, ...seriesOf(entry.curve, "invites") }))}
      markers={markersFor(own, posts)}
    />
  );
}
