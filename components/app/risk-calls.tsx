import * as React from "react";

import { GUESTS_MAY_LEAVE } from "@/lib/seed-data/risk-calls";
import type { RiskCall } from "@/lib/risk-calls";

/**
 * The three calls with their actions, as Br. Risk briefs them. Cover Cover Cover
 * always carries "guests may leave at any time", by key, so no rewording drops it.
 */
export function RiskCallList({
  calls,
  after,
}: {
  calls: RiskCall[];
  /** Rendered under a call, by key: the Code Red follow-up. */
  after?: Partial<Record<string, React.ReactNode>>;
}) {
  return (
    <dl className="list-card overflow-hidden rounded-card bg-surface">
      {calls.map((call) => (
        <div key={call.key} className="px-4 py-3">
          <dt className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-body font-semibold">{call.call}</span>
            <span className="text-footnote text-text-secondary">{call.meaning}</span>
          </dt>
          <dd className="mt-1 text-subhead text-text-secondary">
            {call.action}
            {/* In full ink: the one line that must never be skimmed past. */}
            {call.key === "POLICE" ? <span className="text-text"> {GUESTS_MAY_LEAVE}</span> : null}
          </dd>
          {after?.[call.key] ? <dd>{after[call.key]}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
