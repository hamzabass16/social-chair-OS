"use client";

import { PenLine, RotateCcw, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import {
  clearMetricOverride,
  setMetricOverride,
} from "@/app/(app)/events/[id]/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { ListSection } from "@/components/ui/list";
import { Sheet } from "@/components/ui/sheet";
import { cn, haptic } from "@/lib/utils";

/**
 * Stating what a figure really was, when the data cannot.
 *
 * Per field rather than per record: approved revenue is often known from the
 * bank while the approval count is not, and forcing a chair to retype six
 * figures to correct one is how a correction turns into six new errors.
 *
 * Overrides never disappear on re-import. The importer rewrites the computed
 * record beneath them and, where the two now disagree, the event page says so
 * and leaves the choice to a person.
 */

export type OverrideGroup = "Guest list" | "At the door";

/** What each group of fields is, and the one sentence it needs. */
const GROUP_FOOTER: Record<OverrideGroup, string> = {
  "Guest list": "A corrected figure shows who entered it and when, wherever it appears.",
  "At the door": "From the door clicker, after doors close. Sorority girls are counted apart from door girls and from free entries, so a promo's cost never includes them; enter 0 when there were none.",
};

export type OverrideField = {
  key: string;
  label: string;
  /** Which list the field sits in: a correction to the guest list's figures, or a count from the door. */
  group: OverrideGroup;
  shape: "count" | "money";
  /** What the import computed, for the "back to computed" comparison. */
  computed: number | null;
  /** The current override, if there is one. */
  manual: number | null;
  reason: string | null;
  setBy: string | null;
  setAt: string | null;
};

export function MetricOverrides({
  open,
  onOpenChange,
  eventId,
  fields,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: string;
  fields: OverrideField[];
}) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<string | null>(null);
  const [value, setValue] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // In the fields' own order, grouped: the guest list's corrections first, then
  // the door counts, so a count from the clicker never reads as a correction.
  const groups = (Object.keys(GROUP_FOOTER) as OverrideGroup[])
    .map((group) => [group, fields.filter((field) => field.group === group)] as const)
    .filter(([, members]) => members.length > 0);

  function start(field: OverrideField) {
    setEditing(field.key);
    setValue(field.manual !== null ? String(field.manual) : "");
    setReason(field.reason ?? "");
    setError(null);
  }

  async function save(field: OverrideField) {
    const parsed = Number(value.trim());
    if (value.trim() === "" || !Number.isFinite(parsed) || parsed < 0) {
      setError("That is not a figure.");
      return;
    }
    setBusy(true);
    try {
      const result = await setMetricOverride(
        eventId,
        field.key,
        parsed,
        reason.trim() || null,
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      haptic();
      setEditing(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function revert(field: OverrideField) {
    setBusy(true);
    try {
      // `save()` twelve lines above reads its result; this did not, so a
      // refused revert closed the editor and left the correction applied while
      // looking like it had been undone.
      const result = await clearMetricOverride(eventId, field.key);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      haptic();
      setEditing(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const format = (field: OverrideField, figure: number | null) => {
    if (figure === null) return "—";
    return field.shape === "money"
      ? `$${Math.round(figure).toLocaleString()}`
      : figure.toLocaleString();
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setEditing(null);
      }}
      title="Correct the figures"
      description="For events where the export is missing, failed, or wrong, and for what the door clicker counted. Corrections survive re-importing."
    >
      {groups.map(([group, members]) => (
      <ListSection key={group} header={group} footer={GROUP_FOOTER[group]}>
        {members.map((field) => {
          const isEditing = editing === field.key;
          const overridden = field.manual !== null;

          return (
            <div key={field.key} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-body">{field.label}</span>
                <span className="flex items-baseline gap-2">
                  <span
                    className={cn(
                      "data text-subhead",
                      overridden ? "text-accent-text" : "text-text-secondary",
                    )}
                  >
                    {format(field, overridden ? field.manual : field.computed)}
                  </span>
                  {isEditing ? null : (
                    <button
                      type="button"
                      onClick={() => start(field)}
                      aria-label={`Correct ${field.label}`}
                      className="text-footnote text-accent-text hover:underline"
                    >
                      {overridden ? "Change" : "Correct"}
                    </button>
                  )}
                </span>
              </div>

              {overridden && !isEditing ? (
                <p className="mt-1 flex items-start gap-1.5 text-footnote text-text-secondary">
                  <PenLine className="mt-0.5 size-3 shrink-0" aria-hidden />
                  <span>
                    {field.reason ? `${field.reason}. ` : ""}
                    Entered by {field.setBy ?? "an operator"}
                    {field.setAt ? `, ${field.setAt}` : ""}
                    {field.computed !== null
                      ? `. The import computed ${format(field, field.computed)}.`
                      : "."}
                  </span>
                </p>
              ) : null}

              {isEditing ? (
                <div className="mt-2 space-y-2 rounded-card bg-surface-2 py-1">
                  <Field
                    label={field.shape === "money" ? "Amount" : "Count"}
                    inputMode="decimal"
                    autoFocus
                    value={value}
                    onChange={(changeEvent) => setValue(changeEvent.target.value)}
                  />
                  <Field
                    label="Because"
                    value={reason}
                    onChange={(changeEvent) =>
                      setReason(changeEvent.target.value)
                    }
                    placeholder="Where this figure came from"
                  />
                  <div className="flex flex-wrap gap-2 px-4 pt-1 pb-2">
                    <Button size="sm" onClick={() => save(field)} loading={busy}>
                      Save
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditing(null)}
                    >
                      Cancel
                    </Button>
                    {overridden ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => revert(field)}
                        loading={busy}
                      >
                        <RotateCcw className="size-3.5" aria-hidden />
                        Back to computed
                      </Button>
                    ) : null}
                  </div>
                  {error ? (
                    <p className="px-4 pb-2 text-footnote text-danger">
                      {error}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </ListSection>
      ))}
    </Sheet>
  );
}

/**
 * Shown when a re-import disagrees with a figure a chair asserted.
 *
 * Never resolved automatically in either direction. The new import might be the
 * correction, or it might be the same bad export a second time, and only a
 * person knows which.
 */
export function OverrideConflicts({
  conflicts,
  onReview,
}: {
  conflicts: { label: string; manual: string; computed: string }[];
  onReview: () => void;
}) {
  if (conflicts.length === 0) return null;

  return (
    <div className="flex gap-3 rounded-card border border-warn/40 bg-warn/10 px-4 py-3">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
      <div className="min-w-0 flex-1 text-subhead">
        <p className="font-medium">
          The last import disagrees with {conflicts.length} corrected figure
          {conflicts.length === 1 ? "" : "s"}
        </p>
        <ul className="mt-1 space-y-0.5 text-footnote text-text-secondary">
          {conflicts.map((row) => (
            <li key={row.label}>
              {row.label}: yours {row.manual}, the import {row.computed}
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={onReview}
          className="mt-2 text-footnote text-accent-text hover:underline"
        >
          Review them
        </button>
      </div>
    </div>
  );
}
