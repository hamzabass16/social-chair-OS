"use client";

import { PenLine } from "lucide-react";
import * as React from "react";

import {
  MetricOverrides,
  OverrideConflicts,
  type OverrideField,
} from "@/components/app/metric-overrides";
import { Button } from "@/components/ui/button";

/**
 * Holds the open state for the corrections sheet, so the event page stays a
 * server component. The conflict banner and the "Correct figures" button both
 * open the same sheet — a conflict is not a separate flow, it is a reason to
 * visit the one that already exists.
 */
export function MetricConflicts({
  eventId,
  readOnly,
  conflicts,
  fields,
}: {
  eventId: string;
  readOnly: boolean;
  conflicts: { label: string; manual: string; computed: string }[];
  fields: OverrideField[];
}) {
  const [open, setOpen] = React.useState(false);
  if (readOnly) return null;

  return (
    <>
      <OverrideConflicts conflicts={conflicts} onReview={() => setOpen(true)} />
      <MetricOverrides
        open={open}
        onOpenChange={setOpen}
        eventId={eventId}
        fields={fields}
      />
    </>
  );
}

/** The standalone entry point, shown beside the import controls. */
export function CorrectFiguresButton({
  eventId,
  fields,
}: {
  eventId: string;
  fields: OverrideField[];
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <PenLine className="size-4" aria-hidden />
        Correct figures
      </Button>
      <MetricOverrides
        open={open}
        onOpenChange={setOpen}
        eventId={eventId}
        fields={fields}
      />
    </>
  );
}
