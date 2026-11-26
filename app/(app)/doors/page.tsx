import { DoorOpen } from "lucide-react";

import { AppHeader } from "@/components/app/app-header";
import { NoEventSelected } from "@/components/app/no-event";
import { PreDoorsChecklist } from "@/components/app/pre-doors-checklist";
import { PreDoorsEditor } from "@/components/app/pre-doors-editor";
import { PageBody } from "@/components/ui/page-body";
import { loadEventContext } from "@/lib/event-context";
import { loadPreDoors } from "@/lib/pre-doors";
import { requireOperator } from "@/lib/session";

export const metadata = { title: "Pre-doors" };

export default async function PreDoorsPage() {
  const user = await requireOperator();
  const { events, viewedEvent, readOnly } = await loadEventContext();
  const state = viewedEvent ? await loadPreDoors(viewedEvent.id) : null;

  return (
    <>
      <AppHeader
        title="Pre-doors"
        subtitle={viewedEvent ? viewedEvent.name : undefined}
      />
      <PageBody>
        {viewedEvent && state ? (
          <>
            <PreDoorsChecklist eventId={viewedEvent.id} state={state} readOnly={readOnly || user.role !== "ADMIN"} />
            {!readOnly && user.role === "ADMIN" ? <PreDoorsEditor eventId={viewedEvent.id} state={state} /> : null}
          </>
        ) : (
          <NoEventSelected
            icon={DoorOpen}
            what="The pre-doors checklist"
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
        )}
      </PageBody>
    </>
  );
}
