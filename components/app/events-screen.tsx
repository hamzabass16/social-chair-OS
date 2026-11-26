"use client";

import { Pencil, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";

import { setViewedEvent } from "@/app/actions/event";
import { EventEditor, type EditableEvent } from "@/components/app/event-editor";
import {
  DataTable,
  DataTableCell,
  DataTableHead,
  DataTableHeader,
  DataTableRow,
} from "@/components/ui/data-table";
import { ListRow, ListSection } from "@/components/ui/list";
import { StatusPill } from "@/components/ui/status";
import { haptic } from "@/lib/utils";

export type EventRow = {
  id: string;
  name: string;
  theme: string | null;
  date: string;
  dateLabel: string;
  type: "PARTY" | "DARTY";
  floors: "ONE" | "TWO";
  status: "PLANNED" | "LIVE" | "COMPLETE";
  invites: number | null;
  approved: number | null;
  revenue: string | null;
  ratio: number | null;
  /** MetricKey values the event's data-quality note applies to. */
  unreliable: string[];
  qualityNote: string | null;
  counts: EditableEvent["counts"];
};

/**
 * Marks a figure the event's data-quality note names.
 *
 * The note itself lives on the event page; here it is a marker plus a title, so
 * a reader scanning the table cannot mistake a flagged number for a sound one
 * and can find out why without leaving.
 */
function Unreliable({ note }: { note: string | null }) {
  return (
    <TriangleAlert
      className="ml-1 inline size-3 shrink-0 align-[-1px] text-warn"
      aria-label="Unreliable — see the event page"
    >
      {note ? <title>{note}</title> : null}
    </TriangleAlert>
  );
}

const money = (value: string | null) =>
  value === null ? "—" : `$${Math.round(Number(value)).toLocaleString()}`;

const statusTone = (status: EventRow["status"]) =>
  status === "COMPLETE" ? "neutral" : status === "LIVE" ? "ok" : "info";

export function EventsScreen({
  rows,
  readOnly,
  canEdit,
}: {
  rows: EventRow[];
  readOnly: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [, startTransition] = React.useTransition();
  const [editing, setEditing] = React.useState<EditableEvent | null>(null);

  /** Scope every other screen to this event. Navigation is the anchor's job. */
  function remember(id: string) {
    haptic();
    startTransition(() => {
      void setViewedEvent(id);
    });
  }

  /**
   * Choosing an event and opening it are one intent, so clicking anywhere on a
   * desktop row does what the anchor does. Before the detail page existed this
   * only selected, which left the whole row feeling inert.
   */
  function select(id: string) {
    remember(id);
    router.push(`/events/${id}`);
  }

  function edit(row: EventRow) {
    setEditing({
      id: row.id,
      name: row.name,
      theme: row.theme,
      date: row.date,
      type: row.type,
      floors: row.floors,
      status: row.status,
      counts: row.counts,
    });
  }

  return (
    <>
      {/* Phone: grouped inset list. */}
      <div className="lg:hidden">
        <ListSection
          header={readOnly ? "Recorded" : "Events"}
          footer={
            readOnly
              ? "Figures are as recorded from the guest list sheet."
              : "Tap an event to open it."
          }
        >
          {rows.map((row) => (
            <ListRow
              key={row.id}
              label={
                <Link
                  href={`/events/${row.id}`}
                  onClick={() => remember(row.id)}
                  className="text-left"
                >
                  {row.name}
                </Link>
              }
              detail={`${row.dateLabel} · ${row.floors === "TWO" ? "Two floors" : "One floor"}`}
              value={row.invites !== null ? `${row.invites} invites` : undefined}
              trailing={
                canEdit ? (
                  <button
                    type="button"
                    onClick={() => edit(row)}
                    aria-label={`Edit ${row.name}`}
                    className="rounded-md p-2 text-text-tertiary transition-colors active:bg-surface-2"
                  >
                    <Pencil className="size-4" aria-hidden />
                  </button>
                ) : undefined
              }
            />
          ))}
        </ListSection>
      </div>

      {/* Laptop: the whole term at once, with the recorded figures. */}
      <div className="hidden lg:block">
        <DataTable>
          <DataTableHead>
            <DataTableHeader>Event</DataTableHeader>
            <DataTableHeader width="12rem">Date</DataTableHeader>
            <DataTableHeader width="7rem">Floors</DataTableHeader>
            <DataTableHeader width="8rem" align="right">
              Invites
            </DataTableHeader>
            <DataTableHeader width="9rem" align="right">
              Approved
            </DataTableHeader>
            <DataTableHeader width="9rem" align="right">
              Revenue
            </DataTableHeader>
            <DataTableHeader width="7rem" align="right">
              Ratio
            </DataTableHeader>
            <DataTableHeader width="8rem" align="right">
              Status
            </DataTableHeader>
            {canEdit ? <DataTableHeader width="3.5rem" /> : null}
          </DataTableHead>
          <tbody>
            {rows.map((row) => (
              <DataTableRow key={row.id} onClick={() => select(row.id)}>
                <DataTableCell>
                  <Link
                    href={`/events/${row.id}`}
                    onClick={(clickEvent) => {
                      clickEvent.stopPropagation();
                      remember(row.id);
                    }}
                    className="font-medium hover:underline"
                  >
                    {row.name}
                  </Link>
                  {row.theme ? (
                    <span className="ml-2 text-footnote text-text-secondary">
                      {row.theme}
                    </span>
                  ) : null}
                </DataTableCell>
                <DataTableCell mono muted>
                  {row.dateLabel}
                </DataTableCell>
                <DataTableCell muted>
                  {row.floors === "TWO" ? "Two" : "One"}
                </DataTableCell>
                <DataTableCell mono align="right">
                  {row.invites ?? "—"}
                </DataTableCell>
                <DataTableCell mono align="right">
                  {row.approved ?? "—"}
                  {row.unreliable.includes("approvedGuests") ? (
                    <Unreliable note={row.qualityNote} />
                  ) : null}
                </DataTableCell>
                <DataTableCell mono align="right">
                  {money(row.revenue)}
                  {row.unreliable.includes("approvedRevenue") ? (
                    <Unreliable note={row.qualityNote} />
                  ) : null}
                </DataTableCell>
                <DataTableCell mono align="right">
                  {row.ratio === null ? "—" : row.ratio.toFixed(2)}
                  {row.unreliable.includes("ratio") ? (
                    <Unreliable note={row.qualityNote} />
                  ) : null}
                </DataTableCell>
                <DataTableCell align="right">
                  <StatusPill tone={statusTone(row.status)}>
                    {row.status}
                  </StatusPill>
                </DataTableCell>
                {canEdit ? (
                  <DataTableCell align="right">
                    <button
                      type="button"
                      aria-label={`Edit ${row.name}`}
                      onClick={(clickEvent) => {
                        clickEvent.stopPropagation();
                        edit(row);
                      }}
                      className="rounded-md p-1.5 text-text-tertiary opacity-0 transition-opacity hover:bg-surface-2 hover:text-text focus-visible:opacity-100 group-hover:opacity-100 [tr:hover_&]:opacity-100"
                    >
                      <Pencil className="size-4" aria-hidden />
                    </button>
                  </DataTableCell>
                ) : null}
              </DataTableRow>
            ))}
          </tbody>
        </DataTable>
        <p className="mt-3 text-footnote text-text-secondary">
          {readOnly
            ? "Past term. Figures are as recorded from the guest list sheet."
            : "Open an event to import its results."}
        </p>
      </div>

      <EventEditor event={editing} onClose={() => setEditing(null)} />
    </>
  );
}
