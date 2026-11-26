"use client";

import { Trash2 } from "lucide-react";
import * as React from "react";

import { addTask, deleteTask, editTask, type TaskInputValue } from "@/app/(app)/timeline/actions";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { TASK_LINKS, type TaskLink } from "@/lib/seed-data/task-templates";
import { offsetLabel } from "@/lib/timeline";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

export type EditableTask = {
  id: string;
  title: string;
  detail: string | null;
  dayOffset: number;
  timeOfDay: string | null;
  ownerId: string | null;
  isHardDeadline: boolean;
  isPost: boolean;
  link: string | null;
};

const LINK_LABELS: Record<TaskLink, string> = {
  "beverage-bulk": "Beverage: stock against the next two events",
  "beverage-plan": "Beverage: the plan",
  "stock-count": "Stock count",
  equipment: "Equipment",
};

/** T−14 to T+3. */
const OFFSETS = Array.from({ length: 18 }, (_, i) => i - 14);
const field = "min-h-11 w-full rounded-control border border-hairline bg-bg px-3 text-body focus-visible:border-accent focus-visible:outline-none";

/**
 * Add, edit, move or delete one of this event's tasks. Only this event's copy
 * changes: the runway standard and every other event are untouched.
 */
export function TaskEditorSheet({
  eventId,
  task,
  defaultOffset,
  roster,
  open,
  onOpenChange,
}: {
  eventId: string;
  /** Null adds a task. */
  task: EditableTask | null;
  defaultOffset: number;
  roster: { id: string; name: string }[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={task ? "Edit task" : "Add a task"} description="For this event only. The runway standard and other events are untouched.">
      {open ? <TaskEditorForm key={task?.id ?? "new"} eventId={eventId} task={task} defaultOffset={defaultOffset} roster={roster} onDone={() => onOpenChange(false)} /> : null}
    </Sheet>
  );
}

export function TaskEditorForm({
  eventId,
  task,
  defaultOffset,
  roster,
  onDone,
}: {
  eventId: string;
  task: EditableTask | null;
  defaultOffset: number;
  roster: { id: string; name: string }[];
  onDone: () => void;
}) {
  const action = useAction();
  const [value, setValue] = React.useState<TaskInputValue>({
    title: task?.title ?? "",
    detail: task?.detail ?? "",
    dayOffset: task?.dayOffset ?? defaultOffset,
    timeOfDay: task?.timeOfDay ?? null,
    ownerBrotherId: task?.ownerId ?? null,
    isHardDeadline: task?.isHardDeadline ?? false,
    isPost: task?.isPost ?? false,
    link: (task?.link as TaskLink | null) ?? null,
  });
  const set = (patch: Partial<TaskInputValue>) => setValue((current) => ({ ...current, ...patch }));
  const offsets = OFFSETS.includes(value.dayOffset) ? OFFSETS : [value.dayOffset, ...OFFSETS].sort((a, b) => a - b);

  return (
    <form
      className="grid gap-4 px-4 pb-4"
      onSubmit={(event) => {
        event.preventDefault();
        void action.run(() => (task ? editTask(task.id, value) : addTask(eventId, value)), { onSuccess: onDone });
      }}
    >
      {action.error ? (
        <p role="alert" className="text-subhead text-danger">
          {action.error}
        </p>
      ) : null}
      <label className="grid gap-1 text-footnote text-text-secondary">
        Task
        <input className={field} value={value.title} maxLength={200} required onChange={(e) => set({ title: e.target.value })} />
      </label>
      <label className="grid gap-1 text-footnote text-text-secondary">
        Detail
        <textarea className={cn(field, "min-h-20 py-2")} value={value.detail ?? ""} maxLength={1000} onChange={(e) => set({ detail: e.target.value })} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-footnote text-text-secondary">
          Day
          <select className={cn(field, "data")} value={value.dayOffset} onChange={(e) => set({ dayOffset: Number(e.target.value) })}>
            {offsets.map((offset) => (
              <option key={offset} value={offset}>
                {offsetLabel(offset)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-footnote text-text-secondary">
          Time, or blank for all day
          <input type="time" className={cn(field, "data")} value={value.timeOfDay ?? ""} onChange={(e) => set({ timeOfDay: e.target.value || null })} />
        </label>
      </div>
      <label className="grid gap-1 text-footnote text-text-secondary">
        Owner
        <select className={field} value={value.ownerBrotherId ?? ""} onChange={(e) => set({ ownerBrotherId: e.target.value || null })}>
          <option value="">Unassigned</option>
          {roster.map((brother) => (
            <option key={brother.id} value={brother.id}>
              Br. {brother.name}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-footnote text-text-secondary">
        Link to
        <select className={field} value={value.link ?? ""} onChange={(e) => set({ link: (e.target.value || null) as TaskLink | null })}>
          <option value="">Nothing</option>
          {TASK_LINKS.map((link) => (
            <option key={link} value={link}>
              {LINK_LABELS[link]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-h-11 items-center gap-3 text-body">
        <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={value.isHardDeadline} onChange={(e) => set({ isHardDeadline: e.target.checked })} />
        Hard deadline
      </label>
      <label className="flex min-h-11 items-center gap-3 text-body">
        <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={value.isPost} onChange={(e) => set({ isPost: e.target.checked })} />
        Publishes something: offer to log it as a post when ticked
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="min-h-11" disabled={action.pending}>
          {task ? "Save" : "Add task"}
        </Button>
        {task ? (
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 text-danger"
            disabled={action.pending}
            onClick={() => {
              if (window.confirm(`Delete “${task.title}” from this event? The runway standard keeps it.`)) void action.run(() => deleteTask(task.id), { onSuccess: onDone });
            }}
          >
            <Trash2 className="size-4" aria-hidden /> Delete
          </Button>
        ) : null}
      </div>
    </form>
  );
}
