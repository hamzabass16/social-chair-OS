"use client";

import { Check, ChevronDown, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import { setViewedEvent } from "@/app/actions/event";
import { Button } from "@/components/ui/button";
import { ListButtonRow } from "@/components/ui/list";
import { Sheet } from "@/components/ui/sheet";
import { cn, haptic } from "@/lib/utils";

export type EventOption = {
  id: string;
  name: string;
  date: string;
  type: "PARTY" | "DARTY";
};

/** Sits beside the term selector. Without it, every screen below Dashboard
 *  dead-ends on "no event selected". */
export function EventSelector({
  events,
  viewedEventId,
  canCreate,
  fullWidth,
}: {
  events: EventOption[];
  viewedEventId: string | null;
  canCreate: boolean;
  fullWidth?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const viewed = events.find((event) => event.id === viewedEventId);

  function choose(id: string) {
    haptic();
    setOpen(false);
    startTransition(() => {
      void setViewedEvent(id);
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={pending}
        className={cn(
          "flex items-center gap-1 rounded-md text-footnote transition-colors disabled:opacity-50",
          viewed ? "text-text-secondary" : "text-accent-text",
          fullWidth
            ? "w-full justify-between border border-hairline bg-surface-2 px-3 py-2 hover:border-text-tertiary hover:text-text"
            : "px-2 py-1 active:bg-surface-2",
        )}
      >
        <span className="truncate">{viewed ? viewed.name : "No event"}</span>
        <ChevronDown className="size-3.5 shrink-0" aria-hidden />
      </button>

      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Event"
        description={
          events.length > 0
            ? "Everything below the dashboard is scoped to this event."
            : undefined
        }
        footer={
          canCreate ? (
            <Button
              className="w-full"
              onClick={() => {
                setOpen(false);
                router.push("/events/new");
              }}
            >
              <Plus className="size-4" aria-hidden />
              Create event
            </Button>
          ) : undefined
        }
      >
        {events.length === 0 ? (
          <p className="px-1 py-6 text-center text-subhead text-text-secondary">
            {canCreate
              ? "No events in this term yet."
              : "No events recorded for this term."}
          </p>
        ) : (
          <div className="list-card overflow-hidden rounded-card bg-surface-2">
            {events.map((event) => (
              <ListButtonRow
                key={event.id}
                label={event.name}
                detail={`${event.date} · ${event.type === "PARTY" ? "Party" : "Darty"}`}
                selected={event.id === viewedEventId}
                onClick={() => choose(event.id)}
                value={
                  event.id === viewedEventId ? (
                    <Check className="size-4 text-accent-text" aria-hidden />
                  ) : undefined
                }
              />
            ))}
          </div>
        )}
      </Sheet>
    </>
  );
}
