"use client";

import * as React from "react";

import type { BrotherScore } from "@/lib/brother-score";
import { cn } from "@/lib/utils";

/**
 * The score, as a number.
 *
 * Deliberately not the accent colour and deliberately not a bar. It is
 * advisory — it sorts a list and never assigns anyone — and painting it green
 * or drawing it as a filled track would give it the weight of a decision the
 * app has not made. A bar would also imply 100 is reachable; it means best in
 * the chapter on every component at once, which nobody ever is.
 */
export function ScoreValue({
  score,
  className,
}: {
  score: number | null;
  className?: string;
}) {
  if (score === null) {
    return (
      <span
        className={cn("data text-text-tertiary", className)}
        title="Nothing to score him on yet."
      >
        —
      </span>
    );
  }
  return (
    <span className={cn("data tabular-nums text-text", className)}>{score}</span>
  );
}

/**
 * Why he is ranked where he is.
 *
 * The Manual's hierarchy is public, so the arithmetic should be too: what
 * counted, what he did, and what each part put on the board. Points add to the
 * score, which makes the redistribution legible without explaining the formula.
 */
export function ScoreBreakdown({
  score,
  className,
}: {
  score: BrotherScore;
  className?: string;
}) {
  if (score.score === null) {
    return (
      <p className={cn("text-footnote text-text-secondary", className)}>
        Nothing to score him on yet. Rate his competency, or run an event.
      </p>
    );
  }

  return (
    <div className={cn("space-y-3", className)}>
      <div>
        <div className="flex items-baseline justify-between border-b border-hairline pb-1.5">
          <span className="section-header">Counted</span>
          <span className="section-header">Points</span>
        </div>
        <dl className="mt-1.5 space-y-1">
          {score.components.map((component) => (
            <div
              key={component.key}
              className="flex items-baseline gap-3 text-footnote"
            >
              <dt className="shrink-0 text-text-secondary">
                {component.label}
              </dt>
              <dd className="data min-w-0 flex-1 truncate text-text-tertiary">
                {component.raw}
              </dd>
              <dd className="data w-10 shrink-0 text-right tabular-nums text-text">
                {component.points.toFixed(1)}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      {score.missing.length > 0 ? (
        <div className="border-t border-hairline pt-2">
          <dl className="space-y-1">
            {score.missing.map((item) => (
              <div key={item.key} className="text-footnote">
                <dt className="inline text-text-secondary">{item.label}: </dt>
                <dd className="inline text-text-tertiary">{item.reason}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-caption text-text-tertiary">
            Its weight is spread across the rest rather than counted as zero.
          </p>
        </div>
      ) : null}
    </div>
  );
}
