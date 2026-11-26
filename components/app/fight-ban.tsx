"use client";

import { format, parseISO } from "date-fns";
import * as React from "react";

import { banAfterFight } from "@/app/(app)/timeline/actions";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useAction } from "@/lib/use-action";

/**
 * "Not readmitted" should survive past tonight. One line per person removed,
 * "Name" or "Name, email"; the reason is prefilled and editable.
 */
export function FightBan({ eventId, eventName, eventDate }: { eventId: string; eventName: string; eventDate: string }) {
  const [open, setOpen] = React.useState(false);
  const [lines, setLines] = React.useState("");
  const [reason, setReason] = React.useState(
    `Removed after a fight at ${eventName}, ${format(parseISO(eventDate), "d MMM yyyy")}. Not readmitted.`,
  );
  const save = useAction();

  const people = lines
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      // "Name, email" — but "Doe, Jane" is a name. Only a part with an @ is an email.
      const comma = line.lastIndexOf(",");
      const tail = comma === -1 ? "" : line.slice(comma + 1).trim();
      return tail.includes("@")
        ? { name: line.slice(0, comma).trim(), email: tail }
        : { name: line, email: null };
    });

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-1 flex min-h-11 items-center text-left text-subhead text-accent-text underline-offset-2 hover:underline"
      >
        Someone removed? Add them to the banned list
      </button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Banned after a Code Red"
        description="Triage flags them at every event after this one."
      >
        <form
          className="px-4 pb-6"
          onSubmit={(e) => {
            e.preventDefault();
            void save.run(() => banAfterFight({ eventId, people, reason }), {
              onSuccess: () => {
                setLines("");
                setOpen(false);
              },
            });
          }}
        >
          <label htmlFor="ban-people" className="text-body">
            Who was removed
          </label>
          <textarea
            id="ban-people"
            value={lines}
            onChange={(e) => setLines(e.target.value)}
            rows={4}
            placeholder={"One per line: Name, or Name, email"}
            aria-describedby="ban-people-hint"
            className="mt-2 w-full rounded-md bg-surface-2 px-3 py-2.5 text-body placeholder:text-text-secondary"
          />
          <p id="ban-people-hint" className="mt-1 text-footnote text-text-secondary">
            An email makes the match certain; a name alone can match a namesake.
          </p>
          <label htmlFor="ban-reason" className="mt-4 block text-body">
            Reason
          </label>
          <textarea
            id="ban-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            className="mt-2 w-full rounded-md bg-surface-2 px-3 py-2.5 text-body"
          />
          {save.error ? <p className="mt-2 text-footnote text-danger">{save.error}</p> : null}
          <Button type="submit" size="lg" className="mt-4" loading={save.pending} disabled={people.length === 0}>
            {people.length === 0 ? "Name who was removed" : `Ban ${people.length} ${people.length === 1 ? "person" : "people"}`}
          </Button>
        </form>
      </Sheet>
    </>
  );
}
