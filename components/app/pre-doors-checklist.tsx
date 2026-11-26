"use client";

import { Check, CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { setPreDoorsCheck } from "@/app/(app)/doors/actions";
import { Button } from "@/components/ui/button";
import { ListButtonRow, ListSection } from "@/components/ui/list";
import { Sheet } from "@/components/ui/sheet";
import type { PreDoorsState } from "@/lib/pre-doors";
import { houseTime } from "@/lib/timeline";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

type Item = PreDoorsState["items"][number];

/**
 * The pre-doors checklist. Used one-handed, in a dark house, at 9:45 PM.
 *
 * - **Every row is the target**, full width and at least 64px tall, not a small
 *   checkbox beside the text.
 * - **State is never colour alone.** Done rows carry a check glyph, the brother,
 *   and the time; the readiness banner carries an icon and a sentence.
 * - **Detail text wraps.** A truncated egress instruction is one the reader
 *   cannot tell was cut.
 */
export function PreDoorsChecklist({
  eventId,
  state,
  readOnly,
}: {
  eventId: string;
  state: PreDoorsState;
  readOnly: boolean;
}) {
  const action = useAction();
  const [open, setOpen] = React.useState<Item | null>(null);

  const remaining = state.total - state.done;

  function attribute(item: Item, brotherId: string | null) {
    void action.run(() => setPreDoorsCheck(eventId, item.key, brotherId), {
      onSuccess: () => setOpen(null),
    });
  }

  const onTonight = state.brothers.filter((brother) => brother.onTonight);
  const everyoneElse = state.brothers.filter((brother) => !brother.onTonight);

  return (
    <>
      <section
        aria-live="polite"
        className={cn(
          "mb-8 flex items-start gap-3 rounded-card px-4 py-4",
          state.ready ? "bg-ok/15" : "bg-danger/15",
        )}
      >
        {/* Status hue on the glyph and the large title only. At 15px the count
            in that hue measured 3.45:1 on its own tint; text tokens pass. */}
        {state.ready ? (
          <CircleCheck className="mt-0.5 size-6 shrink-0 text-ok" aria-hidden />
        ) : (
          <CircleAlert className="mt-0.5 size-6 shrink-0 text-danger" aria-hidden />
        )}
        <div>
          <p
            className={cn(
              "text-title-3 font-semibold",
              state.ready ? "text-ok" : "text-danger",
            )}
          >
            {state.ready ? "Ready for doors." : "Not ready for doors."}
          </p>
          <p className="data mt-0.5 text-subhead text-text-secondary">
            {state.done} of {state.total} done
            {remaining > 0 ? ` · ${remaining} to go` : ""}
          </p>
        </div>
      </section>

      {action.error ? (
        <p
          role="alert"
          className="mb-6 flex gap-2 rounded-card border border-danger/40 bg-danger/10 px-4 py-3 text-subhead text-danger"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {action.error}
        </p>
      ) : null}

      <ListSection
        header="Before doors"
        footer={
          readOnly
            ? "Read-only. Past terms and viewer accounts see the record, not the controls."
            : "Tap a check to name the brother who did it. Tap a done check to change or clear it."
        }
      >
        {state.items.map((item) => (
          <button
            key={item.key}
            type="button"
            disabled={readOnly || action.pending}
            onClick={() => setOpen(item)}
            aria-label={
              item.done
                ? `${item.title}. Done by ${item.brotherName}. Change or clear.`
                : `${item.title}. Not done. Name who did it.`
            }
            className="flex min-h-16 w-full items-start gap-3 px-4 py-3 text-left transition-colors duration-100 active:bg-surface-2 disabled:active:bg-transparent"
          >
            <span
              aria-hidden
              className={cn(
                "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border-2",
                item.done ? "border-ok bg-ok text-bg" : "border-text-tertiary",
              )}
            >
              {item.done ? <Check className="size-4" strokeWidth={3} /> : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-body font-medium">{item.title}</span>
                {item.time ? (
                  <span className="data shrink-0 text-footnote text-text-secondary">
                    {item.time}
                  </span>
                ) : null}
              </span>
              <span className="mt-0.5 block text-footnote text-text-secondary">
                {item.detail}
              </span>
              {item.done && item.checkedAt ? (
                <span className="data mt-1 block text-footnote text-text-secondary">
                  {item.brotherName} · {houseTime(item.checkedAt, "h:mm a")}
                </span>
              ) : item.owner ? (
                <span className="mt-1 block text-footnote text-text-secondary">
                  {item.owner}
                </span>
              ) : null}
            </span>
          </button>
        ))}

        {/* Derived, never ticked: the builder already knows this. Hidden for this event, it is gone. */}
        {state.roster.hidden ? null : (
        <div className="flex min-h-16 items-start gap-3 px-4 py-3">
          <span
            aria-hidden
            className={cn(
              "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border-2",
              state.roster.complete ? "border-ok bg-ok text-bg" : "border-text-tertiary",
            )}
          >
            {state.roster.complete ? <Check className="size-4" strokeWidth={3} /> : null}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-body font-medium">Roster 100% filled</span>
              <span className="data shrink-0 text-footnote text-text-secondary">
                {state.roster.filled}/{state.roster.required}
              </span>
            </span>
            <span className="mt-0.5 block text-footnote text-text-secondary">
              {state.roster.required === 0
                ? "No posts on this event yet."
                : state.roster.complete
                  ? "Every post, every shift. Read from the roster, not ticked."
                  : `${state.roster.required - state.roster.filled} slots open. Read from the roster, not ticked.`}
            </span>
            {!state.roster.complete ? (
              <Link
                href="/roster"
                className="mt-1 inline-flex min-h-11 items-center text-footnote text-accent-text"
              >
                Open the roster
              </Link>
            ) : null}
          </span>
        </div>
        )}
      </ListSection>

      <Sheet
        open={open !== null}
        onOpenChange={(next) => (next ? null : setOpen(null))}
        title={open?.title ?? ""}
        description={
          open?.done
            ? `Done by ${open.brotherName}${open.checkedAt ? ` at ${houseTime(open.checkedAt, "h:mm a")}` : ""}. Name someone else, or clear it.`
            : "Who did it?"
        }
        footer={
          open?.done ? (
            <Button
              variant="danger"
              size="lg"
              disabled={action.pending}
              onClick={() => attribute(open, null)}
            >
              Clear this check
            </Button>
          ) : null
        }
      >
        {open ? (
          <>
            {onTonight.length > 0 ? (
              <ListSection header="On tonight's roster">
                {onTonight.map((brother) => (
                  <ListButtonRow
                    key={brother.id}
                    label={brother.name}
                    selected={open.brotherName === brother.name}
                    onClick={() => attribute(open, brother.id)}
                  />
                ))}
              </ListSection>
            ) : null}
            <ListSection header={onTonight.length > 0 ? "Everyone else" : "Brothers"}>
              {everyoneElse.map((brother) => (
                <ListButtonRow
                  key={brother.id}
                  label={brother.name}
                  selected={open.brotherName === brother.name}
                  onClick={() => attribute(open, brother.id)}
                />
              ))}
            </ListSection>
          </>
        ) : null}
      </Sheet>
    </>
  );
}
