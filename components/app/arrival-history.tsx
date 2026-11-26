"use client";

import * as React from "react";

import { ArrivalChart, type ArrivalSeries, type Marker } from "@/components/app/arrival-chart";
import { Segmented } from "@/components/ui/segmented";

type Line = { cumulative: number[]; daily: number[]; final: number };

export type PastArrivalView = {
  id: string;
  name: string;
  date: string;
  approvalReliable: boolean;
  approvalBasis: "submitted" | "decided" | "mixed" | null;
  paidKnown: boolean;
  invites: Line;
  approved: Line;
  paid: Line;
  markers: Marker[];
};

type Measure = "invites" | "approved" | "paid";

const BASIS = {
  submitted: "by the day they submitted",
  decided: "by the day they were approved",
  mixed: "by approval day where triaged in the app, submission day otherwise",
} as const;

const field = "min-h-11 w-full rounded-control border border-hairline bg-bg px-3 text-body focus-visible:border-accent focus-visible:outline-none";

/**
 * Every past event's run-up, T−14 to T−0: one at a time, or all overlaid
 * with their median, as headcount or as a share of each event's final total.
 */
export function ArrivalHistory({ events }: { events: PastArrivalView[] }) {
  const [focus, setFocus] = React.useState("all");
  const [measure, setMeasure] = React.useState<Measure>("invites");
  const [percent, setPercent] = React.useState<"count" | "share">("share");

  const eligible = events.filter((event) => (measure === "approved" ? event.approvalReliable : measure === "paid" ? event.paidKnown : true));
  const series = (event: PastArrivalView): ArrivalSeries => ({ id: event.id, name: event.name, date: event.date, ...event[measure] });
  const one = focus === "all" ? null : eligible.find((event) => event.id === focus) ?? null;
  const left = events.filter((event) => !eligible.includes(event));

  const measures = [
    { value: "invites" as const, label: "Invites" },
    { value: "approved" as const, label: "Approved" },
    ...(events.some((event) => event.paidKnown) ? [{ value: "paid" as const, label: "Paid" }] : []),
  ];
  const bases = [...new Set(eligible.map((event) => event.approvalBasis).filter((basis): basis is keyof typeof BASIS => basis !== null))];

  return (
    <>
      <div className="grid gap-3 px-4 pt-3 lg:grid-cols-3">
        <label className="grid gap-1 text-footnote text-text-secondary">
          Events
          <select className={field} value={focus} onChange={(e) => setFocus(e.target.value)}>
            <option value="all">All, overlaid, with their median</option>
            {eligible.map((event) => (
              <option key={event.id} value={event.id}>
                {event.name}
              </option>
            ))}
          </select>
        </label>
        <div className="grid gap-1 text-footnote text-text-secondary">
          Measure
          <Segmented label="Measure" value={measure} onChange={(value) => { setMeasure(value); setFocus("all"); }} options={measures} />
        </div>
        <div className="grid gap-1 text-footnote text-text-secondary">
          Scale
          <Segmented
            label="Scale"
            value={percent}
            onChange={setPercent}
            options={[
              { value: "share", label: "% of final" },
              { value: "count", label: "Headcount" },
            ]}
          />
        </div>
      </div>

      {eligible.length === 0 ? (
        <p className="px-4 py-6 text-subhead text-text-secondary">
          {measure === "paid" ? "Payment times arrive with the ticketing system. Until then, historical approval stands in for payment." : "No event has reliable approval figures yet."}
        </p>
      ) : (
        <ArrivalChart
          caption={`${measure === "invites" ? "Invites" : measure === "approved" ? "Approved guests" : "Paid guests"}, ${percent === "share" ? "share of final" : "headcount"}`}
          past={one ? [] : eligible.map(series)}
          current={one ? series(one) : null}
          markers={one?.markers ?? []}
          percent={percent === "share"}
          summary={
            one
              ? `${one.name}: ${one[measure].final.toLocaleString()} by doors.`
              : `${eligible.length} past ${eligible.length === 1 ? "event" : "events"}. ${percent === "share" ? "As a share of each event's final total, so events of different sizes compare." : "In headcount."}`
          }
        />
      )}

      <p className="px-4 pb-3 text-footnote text-text-secondary">
        {measure === "approved"
          ? `Approved guests ${bases.length === 1 ? BASIS[bases[0]] : "timed per event: by approval day where triaged in the app, by submission day otherwise"}. Historically the app knows when approved guests submitted, not when they were approved.${left.length ? ` Left out, approval figures flagged: ${left.map((e) => e.name).join(", ")}.` : ""}`
          : measure === "paid"
            ? "Paid guests by the day payment was confirmed."
            : `Headcount by the day each group submitted, in house time. Every event with guest data counts${events.some((e) => !e.approvalReliable) ? ", including those whose approval figures are flagged: submission times are not approval figures" : ""}.`}
        {measure !== "paid" && !events.some((e) => e.paidKnown) ? " Payment times arrive with the ticketing system; until then, historical approval stood in for payment." : ""}
      </p>
    </>
  );
}
