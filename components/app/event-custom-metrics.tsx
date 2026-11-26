import { TriangleAlert } from "lucide-react";

import { ListRow, ListSection } from "@/components/ui/list";
import { loadEventFigures, type EventRow } from "@/lib/analytics";
import { computeMetrics, loadCustomMetrics } from "@/lib/custom-metrics";

/** The chair's own metrics for this event, each with its reason when it is a dash. */
export async function EventCustomMetrics({ event }: { event: EventRow }) {
  const metrics = await loadCustomMetrics();
  if (metrics.length === 0) return null;
  const figures = await loadEventFigures(event);
  const rows = computeMetrics(metrics, [figures]);
  return (
    <ListSection header="Custom metrics" footer="Defined under Analytics → Custom metrics.">
      {rows.map(({ metric, byEvent }) => {
        const cell = byEvent.get(figures.id)!;
        return (
          <ListRow
            key={metric.id}
            label={metric.name}
            detail={cell.reason ?? (cell.flagged ? "Built from a figure under this event's data-quality note." : undefined)}
            value={
              cell.flagged ? (
                <span className="inline-flex items-center gap-1">
                  <TriangleAlert className="size-3.5 text-warn" aria-hidden />
                  {cell.display}
                  <span className="sr-only"> (unreliable)</span>
                </span>
              ) : (
                cell.display
              )
            }
          />
        );
      })}
    </ListSection>
  );
}
