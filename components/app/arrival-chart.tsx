"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/*
 * How invites arrive, T−14 to T−0: every past event as a quiet line, their
 * median dashed, and — on a live event — this event bold with the forecast
 * range shaded from today to doors.
 *
 * Two panels on one x axis, running total above and each day's arrivals below,
 * the pattern the event page's invite curve set: a total and a daily count have
 * no common scale. Only `--accent-text` carries the subject; past events are
 * context and wear the muted ink, the median a dashed line so it never depends
 * on colour. Text is HTML, so it does not shrink with the viewBox on a phone.
 */

export type ArrivalSeries = {
  id: string;
  name: string;
  date: string;
  /** Index 0 is T−14, the last is T−0 (or today, for a live event). */
  cumulative: number[];
  daily: number[];
  final: number;
};

export type Band = { daysBefore: number; low: number; high: number }[];
export type Marker = { daysBefore: number; label: string };

const W = 640;
const DAYS = 15;
const TOP_H = 150;
const BAR_H = 56;
const INSET = 6;

const xOf = (daysBefore: number) => INSET + ((14 - daysBefore) / (DAYS - 1)) * (W - INSET * 2);

function median(values: number[]) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const pathOf = (values: number[], y: (v: number) => number) =>
  values.map((value, index) => `${index ? "L" : "M"}${xOf(14 - index).toFixed(1)},${y(value).toFixed(1)}`).join(" ");

function columnPath(x: number, y: number, width: number, height: number) {
  const r = Math.min(4, width / 2, height);
  return `M${x},${y + height} V${y + r} Q${x},${y} ${x + r},${y} H${x + width - r} Q${x + width},${y} ${x + width},${y + r} V${y + height} Z`;
}

export function ArrivalChart({
  past,
  current,
  band,
  markers = [],
  percent = false,
  caption,
  summary,
  className,
}: {
  past: ArrivalSeries[];
  /** The live event, or one past event picked out; drawn bold. */
  current?: ArrivalSeries | null;
  band?: Band;
  markers?: Marker[];
  /** Share of each event's final total instead of headcount. */
  percent?: boolean;
  caption: string;
  /** One plain sentence above the chart. */
  summary?: string | null;
  className?: string;
}) {
  const [hover, setHover] = React.useState<number | null>(null);
  const plotRef = React.useRef<HTMLDivElement>(null);

  const scale = (series: ArrivalSeries) => (value: number) => (percent ? (series.final ? value / series.final : 0) : value);
  const pastCum = past.map((series) => series.cumulative.map(scale(series)));
  const pastDaily = past.map((series) => series.daily.map(scale(series)));
  const medianCum = Array.from({ length: DAYS }, (_, i) => median(pastCum.map((values) => values[i]).filter((v) => v !== undefined)) ?? 0);
  const medianDaily = Array.from({ length: DAYS }, (_, i) => median(pastDaily.map((values) => values[i]).filter((v) => v !== undefined)) ?? 0);
  const currentCum = current ? current.cumulative.map(scale(current)) : null;
  const currentDaily = current ? current.daily.map(scale(current)) : null;

  const top = Math.max(1e-9, ...pastCum.flat(), ...(currentCum ?? []), ...(band ?? []).map((b) => b.high));
  const y = (value: number) => TOP_H - 2 - (value / top) * (TOP_H - 12);
  const daily = currentDaily ?? medianDaily;
  const peak = Math.max(1e-9, ...daily);
  const fmt = (value: number) => (percent ? `${Math.round(value * 100)}%` : Math.round(value).toLocaleString());

  const bandPath =
    band && band.length > 1
      ? `${band.map((b, i) => `${i ? "L" : "M"}${xOf(b.daysBefore).toFixed(1)},${y(b.high).toFixed(1)}`).join(" ")} ${[...band]
          .reverse()
          .map((b) => `L${xOf(b.daysBefore).toFixed(1)},${y(b.low).toFixed(1)}`)
          .join(" ")} Z`
      : null;

  const slot = (W - INSET * 2) / (DAYS - 1);
  const barWidth = Math.max(3, Math.min(24, slot - 2));

  function onMove(event: React.PointerEvent) {
    const box = plotRef.current?.getBoundingClientRect();
    if (!box) return;
    const ratio = (event.clientX - box.left) / box.width;
    setHover(Math.max(0, Math.min(DAYS - 1, Math.round(ratio * (DAYS - 1)))));
  }

  const h = hover;
  const hoverDay = h === null ? null : 14 - h;
  const values = h === null ? [] : pastCum.map((vals) => vals[h]).filter((v): v is number => v !== undefined);
  const bandAt = hoverDay === null ? undefined : band?.find((b) => b.daysBefore === hoverDay);

  const legend = [
    ...(current ? [{ key: "current", label: current.name, swatch: "h-[3px] bg-[var(--accent-text)]" }] : []),
    ...(past.length > 1 ? [{ key: "median", label: `Median of ${past.length} past`, swatch: "h-0 border-t-2 border-dashed border-text-secondary" }] : []),
    ...(past.length > 0 ? [{ key: "past", label: past.length === 1 ? past[0].name : "Past events", swatch: "h-px bg-text-tertiary" }] : []),
    ...(bandPath ? [{ key: "band", label: "Forecast range", swatch: "h-2 bg-[var(--accent-text)]/20" }] : []),
  ];

  return (
    <figure className={cn("px-4 py-3", className)}>
      <figcaption className="mb-1">
        <span className="section-header">{caption}</span>
        {summary ? <span className="mt-1 block text-subhead text-text">{summary}</span> : null}
      </figcaption>

      <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-caption text-text-secondary" aria-label="Legend">
        {legend.map((item) => (
          <li key={item.key} className="flex items-center gap-1.5">
            <span aria-hidden className={cn("inline-block w-4 rounded-full", item.swatch)} />
            {item.label}
          </li>
        ))}
      </ul>

      <div
        ref={plotRef}
        className="relative touch-pan-y rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text"
        tabIndex={0}
        role="group"
        aria-label={`${caption}. Use the left and right arrow keys to step through the days.`}
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
        onBlur={() => setHover(null)}
        onKeyDown={(event) => {
          const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
          if (event.key === "Home" || event.key === "End") {
            event.preventDefault();
            setHover(event.key === "Home" ? 0 : DAYS - 1);
          } else if (step) {
            event.preventDefault();
            setHover((current) => Math.max(0, Math.min(DAYS - 1, (current ?? (step > 0 ? -1 : DAYS)) + step)));
          } else if (event.key === "Escape") setHover(null);
        }}
      >
        <span className="data pointer-events-none absolute left-0 top-0 text-caption text-text-tertiary">{fmt(top)}</span>
        <svg
          viewBox={`0 0 ${W} ${TOP_H}`}
          preserveAspectRatio="none"
          className="h-[150px] w-full"
          role="img"
          aria-label={`${caption}: running total from T−14 to T−0${current ? `, ${current.name} against ${past.length} past events` : ""}.`}
        >
          {bandPath ? <path d={bandPath} className="fill-[var(--accent-text)]" opacity={0.14} /> : null}
          {pastCum.map((vals, i) => (
            <path key={past[i].id} d={pathOf(vals, y)} fill="none" className="stroke-text-tertiary" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          {past.length > 1 ? (
            <path d={pathOf(medianCum, y)} fill="none" className="stroke-text-secondary" strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
          ) : null}
          {currentCum ? (
            <path d={pathOf(currentCum, y)} fill="none" className="stroke-[var(--accent-text)]" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          ) : null}
          {markers.map((marker, i) => (
            <line key={i} x1={xOf(marker.daysBefore)} x2={xOf(marker.daysBefore)} y1={0} y2={TOP_H} className="stroke-text-secondary" strokeWidth={1} strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
          ))}
          {h !== null ? <line x1={xOf(hoverDay!)} x2={xOf(hoverDay!)} y1={0} y2={TOP_H} className="stroke-text-secondary" strokeWidth={1} vectorEffect="non-scaling-stroke" /> : null}
          {currentCum && currentCum.length ? (
            <circle
              cx={xOf(14 - (currentCum.length - 1))}
              cy={y(currentCum[currentCum.length - 1])}
              r={4}
              className="fill-[var(--accent-text)] stroke-surface"
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
        </svg>

        {markers.length ? (
          <div className="pointer-events-none relative h-5">
            {markers.map((marker, i) => (
              <span
                key={i}
                className="absolute -translate-x-1/2 whitespace-nowrap text-caption text-text-secondary"
                style={{ left: `${(xOf(marker.daysBefore) / W) * 100}%` }}
                title={marker.label}
              >
                ▲
              </span>
            ))}
          </div>
        ) : null}

        <p className="section-header mb-1 mt-3">{currentDaily ? `${current!.name}, each day` : "Median, each day"}</p>
        <svg viewBox={`0 0 ${W} ${BAR_H}`} preserveAspectRatio="none" className="h-[56px] w-full" role="img" aria-label="Arrivals each day.">
          {daily.map((value, i) => {
            const height = (value / peak) * (BAR_H - 2);
            if (height <= 0) return null;
            const x = xOf(14 - i) - barWidth / 2;
            return <path key={i} d={columnPath(x, BAR_H - height, barWidth, height)} className={currentDaily ? "fill-[var(--accent-text)]" : "fill-text-tertiary"} opacity={h === i || h === null ? 1 : 0.5} />;
          })}
        </svg>

        {h !== null ? (
          <div
            role="status"
            className="pointer-events-none absolute top-6 z-10 w-max max-w-[14rem] rounded-control border border-hairline bg-bg px-3 py-2 text-caption shadow-lg"
            style={h > DAYS / 2 ? { right: `${100 - (xOf(hoverDay!) / W) * 100 + 2}%` } : { left: `${(xOf(hoverDay!) / W) * 100 + 2}%` }}
          >
            <p className="data font-medium text-text">T−{hoverDay}</p>
            {currentCum && h < currentCum.length ? (
              <p className="text-text">
                {current!.name}: <span className="data">{fmt(currentCum[h])}</span>
                {currentDaily ? <span className="text-text-secondary"> (+{fmt(currentDaily[h])})</span> : null}
              </p>
            ) : null}
            {values.length > 1 ? (
              <p className="text-text-secondary">
                Median <span className="data text-text">{fmt(medianCum[h])}</span> · range <span className="data">{fmt(Math.min(...values))}–{fmt(Math.max(...values))}</span>
              </p>
            ) : values.length === 1 ? (
              <p className="text-text-secondary">
                {past[0].name}: <span className="data text-text">{fmt(values[0])}</span>
              </p>
            ) : null}
            {bandAt ? (
              <p className="text-text-secondary">
                Forecast <span className="data text-text">{fmt(bandAt.low)}–{fmt(bandAt.high)}</span>
              </p>
            ) : null}
            {markers
              .filter((marker) => Math.round(marker.daysBefore) === hoverDay)
              .map((marker, i) => (
                <p key={i} className="text-text-secondary">▲ {marker.label}</p>
              ))}
          </div>
        ) : null}
      </div>

      {markers.length ? (
        <p className="mt-2 text-footnote text-text-secondary">
          <span aria-hidden>▲ </span>Posts: {markers.map((marker) => `${marker.label} (T−${Math.round(marker.daysBefore)})`).join("; ")}
        </p>
      ) : null}

      <div className="mt-1.5 flex justify-between text-caption text-text-tertiary">
        <span className="data">T−14</span>
        <span className="data">T−7</span>
        <span className="data">T−0</span>
      </div>

      <details className="mt-3">
        <summary className="flex min-h-11 cursor-pointer items-center text-footnote text-text-secondary hover:text-text">Table view</summary>
        <div className="overflow-x-auto">
          <table className="mt-2 w-full text-footnote">
            <thead>
              <tr className="text-text-tertiary">
                <th scope="col" className="py-1 text-left font-medium">Day</th>
                {current ? <th scope="col" className="py-1 text-right font-medium">{current.name}</th> : null}
                {past.length > 1 ? <th scope="col" className="py-1 text-right font-medium">Median</th> : null}
                {past.map((series) => (
                  <th key={series.id} scope="col" className="py-1 text-right font-medium">{series.name}</th>
                ))}
              </tr>
            </thead>
            <tbody className="data tabular-nums">
              {Array.from({ length: DAYS }, (_, i) => (
                <tr key={i} className="border-t border-hairline">
                  <td className="py-1">T−{14 - i}</td>
                  {current ? <td className="py-1 text-right">{currentCum && i < currentCum.length ? fmt(currentCum[i]) : ""}</td> : null}
                  {past.length > 1 ? <td className="py-1 text-right">{fmt(medianCum[i])}</td> : null}
                  {pastCum.map((vals, j) => (
                    <td key={past[j].id} className="py-1 text-right text-text-secondary">{fmt(vals[i] ?? 0)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
