"use client";

import { RotateCcw, Upload } from "lucide-react";
import * as React from "react";

import { discardImport } from "@/app/(app)/events/[id]/actions";
import { ImportResults } from "@/components/app/import-results";
import { Button } from "@/components/ui/button";
import { useAction } from "@/lib/use-action";

/**
 * The import controls. Split out so the event page itself stays a server
 * component and ships no JavaScript for the figures or the charts.
 */
export function EventResultsActions({
  eventId,
  hasImport,
  guestCount,
  label,
}: {
  eventId: string;
  hasImport: boolean;
  guestCount: number;
  label?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const action = useAction();

  /*
   * The confirm stays open on a failure.
   *
   * It used to buzz, close, and refresh regardless, so a refused discard read
   * as a completed one and every guest row was still there. Closing is the
   * success gesture; a message that has to survive the close is a message
   * nobody reads.
   */
  async function discard() {
    setBusy(true);
    try {
      await action.run(() => discardImport(eventId), {
        onSuccess: () => setConfirming(false),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setOpen(true)}>
          <Upload className="size-4" aria-hidden />
          {label ?? (hasImport ? "Import again" : "Import results")}
        </Button>

        {guestCount > 0 ? (
          confirming ? (
            <div className="flex items-center gap-2">
              <Button variant="danger" onClick={discard} loading={busy}>
                Discard {guestCount.toLocaleString()} rows
              </Button>
              <Button variant="ghost" onClick={() => setConfirming(false)}>
                Keep
              </Button>
            </div>
          ) : (
            <Button variant="secondary" onClick={() => setConfirming(true)}>
              <RotateCcw className="size-4" aria-hidden />
              Discard import
            </Button>
          )
        ) : null}
      </div>

      {action.error ? (
        <p
          role="alert"
          className="mt-3 rounded-card border border-danger/40 bg-danger/10 px-4 py-3 text-subhead text-danger"
        >
          {action.error}
        </p>
      ) : null}

      <ImportResults
        open={open}
        onOpenChange={setOpen}
        eventId={eventId}
        hasImport={hasImport}
      />
    </>
  );
}
