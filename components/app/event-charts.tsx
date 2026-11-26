import { PenLine, TriangleAlert } from "lucide-react";
import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Charts, drawn by hand.
 *
 * No chart library. Two figures are needed, both are small, and both have to
 * obey a design system a general-purpose library would fight: graphite and
 * vellum, one green accent, hairline rules, never a blue. Inline SVG also
 * renders on the server, so an event page ships no charting JavaScript.
 *
 * Three rules here came out of running the palette validator rather than
 * judging by eye, against the app's own dark surface (#1e2126):
 *
 * - `--accent-text` (#6aa985) clears 3:1 and is the only colour allowed to
 *   carry data.
 * - `--accent` (#1e5b3e) is 2.02:1 — fine as a 10% area wash, never as a mark.
 * - `--hairline` (#2f343c) is 1.29:1, so it cannot carry data at all. The daily
 *   columns were drawn in it in the first draft and would have been close to
 *   invisible.
 *
 * All text is HTML around the SVG rather than `<text>` inside it: a viewBox that
 * scales from 1440px to 375px scales its labels with it, and 11px type becomes
 * 6px on the phone — which is where this is read at 9:45 PM. Values are never
 * gated behind a hover, so every figure carries a table view.
 */

/* ── Comparison ──────────────────────────────────────────────────────────── */

export type ComparisonRow = {
  label: string;
  sublabel?: string;
  value: number;
  /** The event being viewed. Drawn in the accent; everything else is context. */
  current?: boolean;
};

/**
 * This event against its nearest comparables and the term average.
 *
 * Emphasis rather than categorical: one bar is the subject and the rest are
 * context, so one hue plus grey says it and eight hues would bury it. Bars are
 * HTML — one dimension, they wrap and truncate like text, and a screen reader
 * gets a labelled list instead of a shape.
 */
export function ComparisonBars({
  title,
  rows,
  format,
  className,
}: {
  title: string;
  rows: ComparisonRow[];
  format: (value: number) => string;
  className?: string;
}) {
  const max = Math.max(...rows.map((row) => row.value), 1);

  return (
    <figure className={cn("px-4 py-3", className)}>
      <figcaption className="section-header mb-3">{title}</figcaption>
      <ul className="space-y-2.5">
        {rows.map((row) => (
          <li key={`${row.label}-${row.sublabel ?? ""}`}>
            <div className="flex items-baseline justify-between gap-3">
              <span
                className={cn(
                  "min-w-0 truncate text-subhead",
                  row.current ? "text-text" : "text-text-secondary",
                )}
              >
                {row.label}
                {row.sublabel ? (
                  <span className="ml-2 text-caption text-text-tertiary">
                    {row.sublabel}
                  </span>
                ) : null}
              </span>
              <span
                className={cn(
                  "data shrink-0 text-subhead tabular-nums",
                  row.current ? "text-text" : "text-text-secondary",
                )}
              >
                {format(row.value)}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
              <div
                className={cn(
                  "h-full rounded-full",
                  // Context bars use a text token rather than the hairline:
                  // hairline is 1.29:1 on this surface and would disappear.
                  row.current ? "bg-[var(--accent-text)]" : "bg-text-tertiary",
                )}
                style={{ width: `${Math.max(2, (row.value / max) * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/* ── Headline figures ────────────────────────────────────────────────────── */

/**
 * A stat tile. `large` marks the one figure a view leads with — exactly one per
 * page. Proportional figures, not tabular: equal-width digits make a number like
 * 121 look loose at display size. Tabular belongs in the columns below.
 */
export function StatBlock({
  label,
  value,
  detail,
  tone,
  large,
  unreliable,
  manual,
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: "accent" | "warn";
  large?: boolean;
  /** The event's data-quality note names this figure. */
  unreliable?: boolean;
  /** A chair asserted this figure; the line says who and when. */
  manual?: string;
}) {
  return (
    <div className="px-4 py-3">
      <div className="flex items-baseline gap-2">
        <p className="section-header">{label}</p>
        {unreliable ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-warn/15 px-1.5 py-0.5 text-caption font-medium text-warn">
            <TriangleAlert className="size-3" aria-hidden />
            Unreliable
          </span>
        ) : null}
      </div>
      <p
        className={cn(
          "data mt-1",
          large ? "text-large-title" : "text-title-2",
          tone === "accent"
            ? "text-accent-text"
            : tone === "warn"
              ? "text-warn"
              : "text-text",
        )}
      >
        {value}
      </p>
      {detail ? (
        <p className="mt-0.5 text-footnote text-text-secondary">{detail}</p>
      ) : null}
      {manual ? (
        <p className="mt-0.5 flex items-center gap-1 text-footnote text-accent-text">
          <PenLine className="size-3 shrink-0" aria-hidden />
          {manual}
        </p>
      ) : null}
    </div>
  );
}
