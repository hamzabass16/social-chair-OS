"use client";

import { RefreshCw, TriangleAlert } from "lucide-react";
import * as React from "react";

import { syncNow } from "@/app/(app)/reference/actions";
import { Button } from "@/components/ui/button";
import { ListSection } from "@/components/ui/list";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

export type SyncRow = {
  slug: string;
  title: string;
  /** "3 hours ago", computed on the server so it cannot mismatch on hydrate. */
  syncedLabel: string | null;
  /** The last attempt's failure, as a sentence. Null when it worked. */
  error: string | null;
};

/**
 * Where the documents stand against Drive.
 *
 * One row per document rather than one line for the batch, because failures
 * are per document: the Manual can fail on a revoked share while The Greens
 * syncs fine, and "some documents failed" tells the chair nothing to act on.
 * Each row's failure is the sentence the sync wrote for it.
 */
export function SyncPanel({
  rows,
  canSync,
}: {
  rows: SyncRow[];
  canSync: boolean;
}) {
  const action = useAction();
  const [summary, setSummary] = React.useState<string | null>(null);

  async function run() {
    setSummary(null);
    const result = await action.run(() => syncNow());
    if (result?.ok) setSummary(result.summary);
  }

  const failing = rows.filter((row) => row.error).length;

  return (
    <ListSection
      header="Drive sync"
      footer="Synced daily. The service account can read the folder and nothing else. A document that fails keeps its last good copy. The Greens' text is never kept: the app shows only the names an ADMIN approved."
    >
      {rows.map((row) => (
        <div key={row.slug} className="flex items-start gap-3 px-4 py-3">
          <span
            aria-hidden
            className={cn(
              "mt-1.5 size-2 shrink-0 rounded-full",
              row.error ? "bg-warn" : row.syncedLabel ? "bg-ok" : "bg-hairline",
            )}
          />
          <div className="min-w-0 flex-1">
            <p className="text-body">{row.title}</p>
            <p className="data mt-0.5 text-caption text-text-tertiary">
              {row.syncedLabel ? `Synced ${row.syncedLabel}` : "Not yet synced — showing the repository copy"}
            </p>
            {row.error ? (
              <p className="mt-1 text-footnote text-warn">{row.error}</p>
            ) : null}
          </div>
        </div>
      ))}

      {canSync ? (
        <div className="px-4 py-3">
          <Button
            size="sm"
            variant="secondary"
            onClick={run}
            loading={action.pending}
          >
            <RefreshCw className="size-4" aria-hidden />
            Sync now
          </Button>
          {summary ? (
            <p role="status" className="mt-2 text-footnote text-text-secondary">
              {summary}
            </p>
          ) : null}
          {action.error ? (
            <p
              role="alert"
              className="mt-2 flex gap-2 text-footnote text-danger"
            >
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {action.error}
            </p>
          ) : null}
          {failing > 0 && !summary ? (
            <p className="mt-2 text-footnote text-text-secondary">
              {failing} {failing === 1 ? "document is" : "documents are"} showing
              an older copy.
            </p>
          ) : null}
        </div>
      ) : null}
    </ListSection>
  );
}
