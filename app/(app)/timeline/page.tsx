import { asc, eq } from "drizzle-orm";
import { CalendarClock } from "lucide-react";

import { AppHeader } from "@/components/app/app-header";
import { NoEventSelected } from "@/components/app/no-event";
import { TimelineOverview } from "@/components/app/timeline-overview";
import { PageBody } from "@/components/ui/page-body";
import { db } from "@/lib/db";
import { tasks } from "@/lib/db/schema";
import { loadEventContext } from "@/lib/event-context";
import { requireOperator } from "@/lib/session";

export const metadata = { title: "Timeline" };

export default async function TimelinePage() {
  const user = await requireOperator();
  const { events, viewedEvent, readOnly } = await loadEventContext();

  if (!viewedEvent) {
    return (
      <>
        <AppHeader title="Timeline" />
        <PageBody>
          <NoEventSelected
            icon={CalendarClock}
            what="The T−14 timeline"
            events={events.map((event) => ({
              id: event.id,
              name: event.name,
              date: event.date,
              type: event.type,
            }))}
            viewedEventId={null}
            canCreate={user.role === "ADMIN" && !readOnly}
            readOnly={readOnly}
          />
        </PageBody>
      </>
    );
  }

  const eventTasks = await db.query.tasks.findMany({
    where: eq(tasks.eventId, viewedEvent.id),
    orderBy: [asc(tasks.dayOffset), asc(tasks.sortOrder)],
  });

  return (
    <>
      <AppHeader
        title="Timeline"
        subtitle={`${viewedEvent.name} · ${viewedEvent.type === "PARTY" ? "Party" : "Darty"}`}
      />
      <PageBody>
        <TimelineOverview
          eventDate={viewedEvent.date}
          tasks={eventTasks.map((task) => ({
            id: task.id,
            dayOffset: task.dayOffset,
            done: task.done,
            isHardDeadline: task.isHardDeadline,
            isProvisional: task.isProvisional,
          }))}
        />
      </PageBody>
    </>
  );
}
