"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import { checkManualAction, syncNow, type ManualCheckResult } from "@/app/(app)/reference/actions";
import { Button } from "@/components/ui/button";
import { useAction } from "@/lib/use-action";

/**
 * A small line at the top of the ideas board, Sync review and the handover:
 * the page has already rendered from the copy the app holds, and this asks
 * Drive in the background whether the Manual changed since. When it did, the
 * page refreshes itself. `canSync` adds the Sync now button.
 */
export function ManualCheck({ canSync }: { canSync: boolean }) {
  const router = useRouter();
  const [result, setResult] = React.useState<ManualCheckResult | "checking">("checking");
  const sync = useAction();

  React.useEffect(() => {
    let live = true;
    checkManualAction()
      .then((outcome) => {
        if (!live) return;
        setResult(outcome);
        if (outcome.status === "updated") router.refresh();
      })
      .catch((thrown) => {
        console.error("Manual check failed", thrown);
        if (live) setResult({ status: "failed" });
      });
    return () => {
      live = false;
    };
  }, [router]);

  const line =
    result === "checking"
      ? "Checking the Manual…"
      : result.status === "updated"
        ? "The Manual changed: brought up to date."
        : result.status === "failed"
          ? `Could not reach the Manual in Drive, so this is the last copy.${result.error ? ` ${result.error}` : ""}`
          : result.status === "busy"
            ? "A sync is running: this is the last copy until it lands."
            : "The Manual is up to date.";

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 px-4 lg:px-0">
      <p role="status" aria-live="polite" className={`min-w-0 flex-1 text-footnote ${result !== "checking" && result.status === "failed" ? "text-warn" : "text-text-secondary"}`}>
        {line}
      </p>
      {canSync ? (
        <Button variant="ghost" size="sm" className="min-h-11" loading={sync.pending} onClick={() => sync.run(() => syncNow())}>
          <RefreshCw className="size-4" aria-hidden />
          Sync now
        </Button>
      ) : null}
      {sync.error ? <p role="alert" className="w-full text-footnote text-danger">{sync.error}</p> : null}
    </div>
  );
}
