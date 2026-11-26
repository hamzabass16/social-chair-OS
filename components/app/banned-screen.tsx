"use client";

import { format, parseISO } from "date-fns";
import { Plus } from "lucide-react";
import * as React from "react";

import { liftBan, saveBan } from "@/app/(app)/more/banned/actions";
import { SelectRow } from "@/components/ui/select-row";
import { Button } from "@/components/ui/button";
import { ListSection } from "@/components/ui/list";
import { Sheet } from "@/components/ui/sheet";
import { houseTime } from "@/lib/timeline";
import { useAction } from "@/lib/use-action";

type Row = {
  id: string;
  name: string;
  email: string | null;
  reason: string;
  incidentOn: string | null;
  eventId: string | null;
  eventName: string | null;
  addedAt: string;
  removedAt: string | null;
  removedReason: string | null;
  /** The admin who entered it. Never the person who reported the incident. */
  addedBy: string | null;
  removedBy: string | null;
};
type EventOption = { id: string; name: string; date: string };

const day = (iso: string | null) => (iso ? format(parseISO(iso), "d MMM yyyy") : "—");

/** The admin who entered it, and when — the decision, for the audit trail. */
const entered = (row: Row) =>
  `Entered${row.addedBy ? ` by ${row.addedBy}` : ""}, ${houseTime(row.addedAt, "d MMM yyyy")}`;

/**
 * The banned list. Starts empty and is filled here: the app's list is
 * canonical. Who reported a ban is never recorded, so the table has no column
 * for it; which admin entered and lifted it is, and shows beneath each reason. Lifting a ban needs a reason, and the row stays below as a record.
 */
export function BannedScreen({ rows, events, canEdit }: { rows: Row[]; events: EventOption[]; canEdit: boolean }) {
  const [editing, setEditing] = React.useState<Row | "new" | null>(null);
  const active = rows.filter((row) => !row.removedAt);
  const lifted = rows.filter((row) => row.removedAt);

  return (
    <>
      <p className="mb-6 max-w-[65ch] px-4 text-subhead text-text-secondary lg:px-0">
        Triage flags a match at every event, and the door scanner checks it. Who reported a ban is never recorded.
      </p>

      {canEdit ? (
        <div className="mb-4 px-4 lg:px-0">
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-4" aria-hidden />
            Add someone
          </Button>
        </div>
      ) : null}

      {/* Laptop: the table. */}
      <div className="mb-8 hidden overflow-hidden rounded-card bg-surface lg:block">
        <table className="w-full text-left text-subhead">
          <thead className="border-b border-hairline">
            <tr className="section-header">
              <th scope="col" className="px-4 py-3 font-normal">Name</th>
              <th scope="col" className="px-4 py-3 font-normal">Email</th>
              <th scope="col" className="px-4 py-3 font-normal">Reason</th>
              <th scope="col" className="px-4 py-3 font-normal">Date</th>
              <th scope="col" className="px-4 py-3 font-normal">Event</th>
              {canEdit ? <th scope="col" className="sr-only">Edit</th> : null}
            </tr>
          </thead>
          <tbody>
            {active.length === 0 ? (
              <tr>
                <td colSpan={canEdit ? 6 : 5} className="px-4 py-6 text-text-secondary">
                  No one is banned. Add someone after an incident, with the reason and the date.
                </td>
              </tr>
            ) : (
              active.map((row) => (
                <tr key={row.id} className="border-b border-hairline last:border-b-0 align-top">
                  <td className="px-4 py-3 text-body">{row.name}</td>
                  <td className="data px-4 py-3 text-text-secondary">{row.email ?? "—"}</td>
                  <td className="max-w-[40ch] px-4 py-3 text-text-secondary">
                    {row.reason}
                    <span className="mt-1 block text-footnote text-text-tertiary">{entered(row)}</span>
                  </td>
                  <td className="data whitespace-nowrap px-4 py-3 text-text-secondary">{day(row.incidentOn)}</td>
                  <td className="px-4 py-3 text-text-secondary">{row.eventName ?? "—"}</td>
                  {canEdit ? (
                    <td className="px-2 py-1 text-right">
                      <Button variant="ghost" size="sm" className="min-h-11" onClick={() => setEditing(row)}>
                        Edit
                      </Button>
                    </td>
                  ) : null}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Phone: the same rows, as a list. */}
      <ListSection header="Banned" className="lg:hidden">
        {active.length === 0 ? (
          <p className="px-4 py-4 text-subhead text-text-secondary">
            No one is banned. Add someone after an incident, with the reason and the date.
          </p>
        ) : (
          active.map((row) => (
            <button
              key={row.id}
              type="button"
              disabled={!canEdit}
              onClick={() => setEditing(row)}
              className="block w-full border-b border-hairline px-4 py-3 text-left last:border-b-0 active:bg-surface-2 disabled:opacity-100"
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-body">{row.name}</span>
                <span className="data shrink-0 text-footnote text-text-secondary">{day(row.incidentOn)}</span>
              </span>
              <span className="mt-0.5 block text-footnote text-text-secondary">
                {[row.email, row.eventName].filter(Boolean).join(" · ")}
              </span>
              <span className="mt-1 block text-subhead text-text-secondary">{row.reason}</span>
              <span className="mt-1 block text-footnote text-text-tertiary">{entered(row)}</span>
            </button>
          ))
        )}
      </ListSection>

      {lifted.length > 0 ? (
        <ListSection header="Lifted" footer="Kept as the record. They no longer flag anyone.">
          {lifted.map((row) => (
            <div key={row.id} className="px-4 py-3">
              <p className="text-body text-text-secondary">{row.name}</p>
              <p className="mt-0.5 text-footnote text-text-secondary">
                Banned {day(row.incidentOn)}: {row.reason}
              </p>
              <p className="mt-0.5 text-footnote text-text-secondary">{entered(row)}</p>
              <p className="mt-0.5 text-footnote text-text-secondary">
                Lifted {houseTime(row.removedAt!, "d MMM yyyy")}{row.removedBy ? ` by ${row.removedBy}` : ""}: {row.removedReason}
              </p>
            </div>
          ))}
        </ListSection>
      ) : null}

      <Sheet
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        title={editing === "new" ? "Add to the banned list" : "Edit ban"}
        description="Who reported it is not recorded."
      >
        {editing ? (
          <BanForm key={editing === "new" ? "new" : editing.id} row={editing === "new" ? null : editing} events={events} onDone={() => setEditing(null)} />
        ) : null}
      </Sheet>
    </>
  );
}

const field = "mt-2 h-11 w-full rounded-md bg-surface-2 px-3 text-body placeholder:text-text-secondary";

function BanForm({ row, events, onDone }: { row: Row | null; events: EventOption[]; onDone: () => void }) {
  const [name, setName] = React.useState(row?.name ?? "");
  const [email, setEmail] = React.useState(row?.email ?? "");
  const [reason, setReason] = React.useState(row?.reason ?? "");
  const [incidentOn, setIncidentOn] = React.useState(row?.incidentOn ?? "");
  const [eventId, setEventId] = React.useState(row?.eventId ?? "");
  const [lifting, setLifting] = React.useState(false);
  const [liftReason, setLiftReason] = React.useState("");
  const save = useAction();
  const lift = useAction();

  return (
    <div className="px-4 pb-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save.run(
            () =>
              saveBan({
                id: row?.id ?? null,
                name,
                email: email.trim() || null,
                reason,
                incidentOn: incidentOn || null,
                eventId: eventId || null,
              }),
            { onSuccess: onDone },
          );
        }}
      >
        <label htmlFor="ban-name" className="block text-body">Name</label>
        <input id="ban-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="off" className={field} />

        <label htmlFor="ban-email" className="mt-4 block text-body">Email</label>
        <input
          id="ban-email"
          type="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          maxLength={200}
          autoComplete="off"
          placeholder="Optional — makes the match certain"
          className={field}
        />

        <label htmlFor="ban-reason" className="mt-4 block text-body">Reason</label>
        <textarea
          id="ban-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          maxLength={500}
          placeholder="What happened"
          className="mt-2 w-full rounded-md bg-surface-2 px-3 py-2.5 text-body placeholder:text-text-secondary"
        />

        <label htmlFor="ban-date" className="mt-4 block text-body">Date of the incident</label>
        <input id="ban-date" type="date" value={incidentOn} onChange={(e) => setIncidentOn(e.target.value)} className={field} />

        <div className="-mx-4 mt-2">
          <SelectRow
            label="At event"
            value={eventId}
            onChange={setEventId}
            options={[{ value: "", label: "None" }, ...events.map((ev) => ({ value: ev.id, label: ev.name }))]}
          />
        </div>

        {save.error ? <p className="mt-2 text-footnote text-danger">{save.error}</p> : null}
        <Button type="submit" size="lg" className="mt-4" loading={save.pending} disabled={!name.trim() || !reason.trim()}>
          {row ? "Save" : "Add to the banned list"}
        </Button>
      </form>

      {row ? (
        <div className="mt-8 border-t border-hairline pt-4">
          {lifting ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void lift.run(() => liftBan(row.id, liftReason), { onSuccess: onDone });
              }}
            >
              <label htmlFor="lift-reason" className="block text-body">Why is the ban lifted?</label>
              <input id="lift-reason" value={liftReason} onChange={(e) => setLiftReason(e.target.value)} maxLength={300} className={field} />
              {lift.error ? <p className="mt-2 text-footnote text-danger">{lift.error}</p> : null}
              <Button type="submit" variant="danger" size="lg" className="mt-3" loading={lift.pending} disabled={!liftReason.trim()}>
                Lift the ban
              </Button>
            </form>
          ) : (
            <Button variant="ghost" onClick={() => setLifting(true)}>
              Lift this ban…
            </Button>
          )}
          <p className="mt-2 text-footnote text-text-secondary">Nothing is deleted. A lifted ban stays on the list as a record.</p>
        </div>
      ) : null}
    </div>
  );
}
