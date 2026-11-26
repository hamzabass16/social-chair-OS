import { CalendarPlus, CalendarX } from "lucide-react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";

import { EventSelector, type EventOption } from "@/components/app/event-selector";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

/**
 * The shared way out of an event-scoped screen with no event. Offers the
 * picker and the create action in the empty state itself, rather than leaving
 * the chair to find the header.
 */
export function NoEventSelected({
  icon = CalendarX,
  what,
  events,
  viewedEventId,
  canCreate,
  readOnly,
}: {
  icon?: LucideIcon;
  /** What this screen would show, e.g. "The T−14 timeline". */
  what: string;
  events: EventOption[];
  viewedEventId: string | null;
  canCreate: boolean;
  readOnly: boolean;
}) {
  if (events.length === 0) {
    return (
      <EmptyState
        icon={CalendarPlus}
        title={readOnly ? "No events recorded for this term." : "No events in this term yet."}
        instruction={
          readOnly
            ? `${what} is generated per event. This term has none on record.`
            : `${what} is generated when an event is created.`
        }
        action={
          canCreate ? (
            <Button asChild>
              <Link href="/events/new">Create event</Link>
            </Button>
          ) : null
        }
      />
    );
  }

  return (
    <EmptyState
      icon={icon}
      title="No event selected."
      instruction={`${what} is scoped to one event. Choose one, or create another.`}
      action={
        <div className="flex w-full max-w-xs flex-col gap-2">
          <EventSelector
            events={events}
            viewedEventId={viewedEventId}
            canCreate={canCreate}
            fullWidth
          />
          {canCreate ? (
            <Button variant="secondary" asChild>
              <Link href="/events/new">Create event</Link>
            </Button>
          ) : null}
        </div>
      }
    />
  );
}
