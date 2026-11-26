"use client";

import { TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import { deleteEvent, updateEvent } from "@/app/(app)/events/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { ListRow, ListSection } from "@/components/ui/list";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { haptic } from "@/lib/utils";

export type EditableEvent = {
  id: string;
  name: string;
  theme: string | null;
  date: string;
  type: "PARTY" | "DARTY";
  floors: "ONE" | "TWO";
  status: "PLANNED" | "LIVE" | "COMPLETE";
  /** What a delete takes with it. */
  counts: { tasks: number; shifts: number; jobPosts: number; pricingRules: number };
};

type Draft = {
  name: string;
  theme: string;
  date: string;
  floors: "ONE" | "TWO";
  status: "PLANNED" | "LIVE" | "COMPLETE";
};

export function EventEditor({
  event,
  onClose,
}: {
  event: EditableEvent | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const [saving, startSaving] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = React.useState(false);
  const [draft, setDraft] = React.useState<Draft>({
    name: "",
    theme: "",
    date: "",
    floors: "TWO",
    status: "PLANNED",
  });

  // Load the draft when a different event is opened.
  const openedId = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!event || openedId.current === event.id) return;
    openedId.current = event.id;
    setDraft({
      name: event.name,
      theme: event.theme ?? "",
      date: event.date,
      floors: event.floors,
      status: event.status,
    });
    setError(null);
    setConfirmingDelete(false);
  }, [event]);

  function close() {
    openedId.current = null;
    onClose();
  }

  function save() {
    if (!event) return;
    setError(null);
    startSaving(async () => {
      const result = await updateEvent(event.id, {
        name: draft.name,
        theme: draft.theme,
        date: draft.date,
        floors: draft.floors,
        status: draft.status,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      haptic();
      close();
      router.refresh();
    });
  }

  function remove() {
    if (!event) return;
    setError(null);
    startSaving(async () => {
      const result = await deleteEvent(event.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      haptic();
      close();
      router.refresh();
    });
  }

  const dateChanged = event !== null && draft.date !== event.date;

  return (
    <Sheet
      open={event !== null}
      onOpenChange={(open) => !open && close()}
      title={event?.name ?? "Event"}
      description={
        event
          ? `${event.type === "PARTY" ? "Party" : "Darty"} · type cannot be changed`
          : undefined
      }
      footer={
        confirmingDelete ? (
          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => setConfirmingDelete(false)}
              disabled={saving}
            >
              Keep
            </Button>
            <Button variant="danger" className="flex-1" onClick={remove} loading={saving}>
              Delete event
            </Button>
          </div>
        ) : (
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={close} disabled={saving}>
              Cancel
            </Button>
            <Button className="flex-1" onClick={save} loading={saving}>
              Save
            </Button>
          </div>
        )
      }
    >
      {confirmingDelete && event ? (
        <>
          <div className="flex gap-3 rounded-card border border-danger/40 bg-danger/10 px-4 py-3">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
            <div className="text-subhead">
              <p className="font-medium">
                Deleting {event.name} also deletes:
              </p>
              <ul className="data mt-2 space-y-0.5 text-footnote text-text-secondary">
                <li>{event.counts.tasks} timeline tasks, and their completion</li>
                <li>{event.counts.shifts} shifts</li>
                <li>{event.counts.jobPosts} snapshotted job posts</li>
                <li>{event.counts.pricingRules} snapshotted pricing rules</li>
              </ul>
              <p className="mt-2 text-footnote text-text-secondary">
                This cannot be undone.
              </p>
            </div>
          </div>
          {error ? (
            <p className="mt-4 px-1 text-subhead text-danger" role="alert">
              {error}
            </p>
          ) : null}
        </>
      ) : (
        <>
          <div className="list-card overflow-hidden rounded-card bg-surface-2">
            <Field
              label="Name"
              value={draft.name}
              onChange={(e) => setDraft((c) => ({ ...c, name: e.target.value }))}
            />
            <Field
              label="Theme"
              value={draft.theme}
              placeholder="Optional"
              onChange={(e) => setDraft((c) => ({ ...c, theme: e.target.value }))}
            />
            <Field
              label="Date"
              type="date"
              value={draft.date}
              onChange={(e) => setDraft((c) => ({ ...c, date: e.target.value }))}
            />
            <ListRow
              label="Floors"
              trailing={
                <Segmented
                  label="Floors"
                  value={draft.floors}
                  onChange={(value) => setDraft((c) => ({ ...c, floors: value }))}
                  options={[
                    { value: "ONE", label: "One" },
                    { value: "TWO", label: "Two" },
                  ]}
                  className="w-40"
                />
              }
            />
          </div>

          <ListSection
            className="mt-6"
            header="Status"
            footer={
              dateChanged
                ? "Moving the date shifts every T-date and the run sheet with it. Completed tasks stay completed."
                : undefined
            }
          >
            <ListRow
              label="Status"
              trailing={
                <Segmented
                  label="Status"
                  value={draft.status}
                  onChange={(value) => setDraft((c) => ({ ...c, status: value }))}
                  options={[
                    { value: "PLANNED", label: "Planned" },
                    { value: "LIVE", label: "Live" },
                    { value: "COMPLETE", label: "Done" },
                  ]}
                  className="w-56"
                />
              }
            />
          </ListSection>

          {error ? (
            <p className="mb-4 px-1 text-subhead text-danger" role="alert">
              {error}
            </p>
          ) : null}

          <Button
            variant="secondary"
            className="w-full text-danger"
            onClick={() => setConfirmingDelete(true)}
            disabled={saving}
          >
            Delete event
          </Button>
        </>
      )}
    </Sheet>
  );
}
