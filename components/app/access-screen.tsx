"use client";

import { Plus, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import {
  addAllowedEmail,
  revokeAccess,
  setAllowedRole,
} from "@/app/(app)/more/access/actions";
import { Button } from "@/components/ui/button";
import {
  DataTable,
  DataTableCell,
  DataTableHead,
  DataTableHeader,
  DataTableRow,
} from "@/components/ui/data-table";
import { Field } from "@/components/ui/field";
import { ListRow, ListSection } from "@/components/ui/list";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { StatusPill } from "@/components/ui/status";
import { haptic } from "@/lib/utils";
import { houseTime } from "@/lib/timeline";

type Row = {
  id: string;
  email: string;
  role: "ADMIN" | "VIEWER";
  status: "ACTIVE" | "PENDING";
  invitedByEmail: string | null;
  invitedAt: string;
  isSelf: boolean;
};

export function AccessScreen({
  rows,
  activeAdminEmails,
}: {
  rows: Row[];
  activeAdminEmails: string[];
}) {
  const router = useRouter();
  const [saving, startSaving] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);

  const [adding, setAdding] = React.useState(false);
  const [draftEmail, setDraftEmail] = React.useState("");
  const [draftRole, setDraftRole] = React.useState<"ADMIN" | "VIEWER">("VIEWER");

  const [editing, setEditing] = React.useState<Row | null>(null);
  const [confirmingRevoke, setConfirmingRevoke] = React.useState(false);

  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null);
    startSaving(async () => {
      const result = await action();
      if (!result.ok) {
        setError(result.error ?? "That did not work.");
        return;
      }
      haptic();
      setAdding(false);
      setEditing(null);
      setConfirmingRevoke(false);
      setDraftEmail("");
      router.refresh();
    });
  }

  const remainingAdmins = editing
    ? activeAdminEmails.filter(
        (email) => email.toLowerCase() !== editing.email.toLowerCase(),
      )
    : [];

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-4">
        <p className="text-footnote text-text-secondary">
          {rows.length} {rows.length === 1 ? "person" : "people"} ·{" "}
          {activeAdminEmails.length} active admin
          {activeAdminEmails.length === 1 ? "" : "s"}
        </p>
        <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
          <Plus className="size-4" aria-hidden />
          Add
        </Button>
      </div>

      <div className="lg:hidden">
        <ListSection
          header="Allowed"
          footer="Pending means they have been added but have never signed in."
        >
          {rows.map((row) => (
            <ListRow
              key={row.id}
              label={
                <button
                  type="button"
                  onClick={() => setEditing(row)}
                  className="text-left break-all"
                >
                  {row.email}
                </button>
              }
              detail={`${row.role === "ADMIN" ? "Admin" : "Viewer"}${row.isSelf ? " · you" : ""}`}
              trailing={
                <StatusPill tone={row.status === "ACTIVE" ? "ok" : "warn"}>
                  {row.status === "ACTIVE" ? "Active" : "Pending"}
                </StatusPill>
              }
            />
          ))}
        </ListSection>
      </div>

      <div className="hidden lg:block">
        <DataTable>
          <DataTableHead>
            <DataTableHeader>Email</DataTableHeader>
            <DataTableHeader width="8rem">Role</DataTableHeader>
            <DataTableHeader width="8rem">Status</DataTableHeader>
            <DataTableHeader width="16rem">Invited by</DataTableHeader>
            <DataTableHeader width="10rem">Invited</DataTableHeader>
            <DataTableHeader width="6rem" align="right" />
          </DataTableHead>
          <tbody>
            {rows.map((row) => (
              <DataTableRow key={row.id} onClick={() => setEditing(row)}>
                <DataTableCell>
                  {row.email}
                  {row.isSelf ? (
                    <span className="ml-2 text-footnote text-text-tertiary">
                      you
                    </span>
                  ) : null}
                </DataTableCell>
                <DataTableCell muted>
                  {row.role === "ADMIN" ? "Admin" : "Viewer"}
                </DataTableCell>
                <DataTableCell>
                  <StatusPill tone={row.status === "ACTIVE" ? "ok" : "warn"}>
                    {row.status === "ACTIVE" ? "Active" : "Pending"}
                  </StatusPill>
                </DataTableCell>
                <DataTableCell muted className="truncate">
                  {row.invitedByEmail ?? "—"}
                </DataTableCell>
                <DataTableCell mono muted>
                  {houseTime(row.invitedAt, "d MMM yyyy")}
                </DataTableCell>
                <DataTableCell align="right">
                  <span className="text-footnote text-accent-text opacity-0 [tr:hover_&]:opacity-100">
                    Manage
                  </span>
                </DataTableCell>
              </DataTableRow>
            ))}
          </tbody>
        </DataTable>
      </div>

      {error && !adding && !editing ? (
        <p className="mt-4 text-subhead text-danger" role="alert">
          {error}
        </p>
      ) : null}

      <Sheet
        open={adding}
        onOpenChange={(open) => !open && setAdding(false)}
        title="Add access"
        description="Adding the email is the invitation. Tell them directly — the app sends nothing."
        footer={
          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => setAdding(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              className="flex-1"
              loading={saving}
              onClick={() => run(() => addAllowedEmail(draftEmail, draftRole))}
            >
              Add
            </Button>
          </div>
        }
      >
        <div className="list-card overflow-hidden rounded-card bg-surface-2">
          <Field
            label="Email"
            type="email"
            autoFocus
            value={draftEmail}
            placeholder="name@gmail.com"
            onChange={(event) => setDraftEmail(event.target.value)}
          />
          <ListRow
            label="Role"
            detail={
              draftRole === "ADMIN"
                ? "Full read and write, including access management."
                : "Read-only. Cannot see this screen."
            }
            trailing={
              <Segmented
                label="Role"
                value={draftRole}
                onChange={setDraftRole}
                options={[
                  { value: "VIEWER", label: "Viewer" },
                  { value: "ADMIN", label: "Admin" },
                ]}
                className="w-44"
              />
            }
          />
        </div>
        {error ? (
          <p className="mt-4 px-1 text-subhead text-danger" role="alert">
            {error}
          </p>
        ) : null}
      </Sheet>

      <Sheet
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEditing(null);
            setConfirmingRevoke(false);
            setError(null);
          }
        }}
        title={editing?.email ?? ""}
        description={
          editing?.status === "ACTIVE"
            ? "Signed in at least once."
            : "Invited, never signed in."
        }
        footer={
          confirmingRevoke && editing ? (
            <div className="flex gap-2">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => setConfirmingRevoke(false)}
                disabled={saving}
              >
                Keep
              </Button>
              <Button
                variant="danger"
                className="flex-1"
                loading={saving}
                onClick={() => run(() => revokeAccess(editing.id))}
              >
                Revoke
              </Button>
            </div>
          ) : undefined
        }
      >
        {editing ? (
          confirmingRevoke ? (
            <div className="flex gap-3 rounded-card border border-danger/40 bg-danger/10 px-4 py-3">
              <TriangleAlert
                className="mt-0.5 size-4 shrink-0 text-danger"
                aria-hidden
              />
              <div className="text-subhead">
                <p className="font-medium">
                  {editing.isSelf
                    ? "Remove your own access?"
                    : `Remove ${editing.email}?`}
                </p>
                <p className="mt-2 text-footnote text-text-secondary">
                  They lose access immediately. Their operator record is
                  deactivated rather than deleted, so anything they invited or
                  banned keeps its trail.
                </p>
                <p className="mt-2 text-footnote">
                  {remainingAdmins.length > 0 ? (
                    <>
                      <span className="text-text-secondary">
                        Admin access afterwards:{" "}
                      </span>
                      <span className="text-text">
                        {remainingAdmins.join(", ")}
                      </span>
                    </>
                  ) : (
                    <span className="text-danger">
                      Nobody else has admin and has signed in. This will be
                      refused.
                    </span>
                  )}
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="list-card overflow-hidden rounded-card bg-surface-2">
                <ListRow
                  label="Role"
                  detail={
                    editing.isSelf && editing.role === "ADMIN"
                      ? "Stepping yourself down needs another signed-in admin."
                      : undefined
                  }
                  trailing={
                    <Segmented
                      label="Role"
                      value={editing.role}
                      onChange={(value) =>
                        run(() => setAllowedRole(editing.id, value))
                      }
                      options={[
                        { value: "VIEWER", label: "Viewer" },
                        { value: "ADMIN", label: "Admin" },
                      ]}
                      className="w-44"
                    />
                  }
                />
                <ListRow
                  label="Invited by"
                  value={editing.invitedByEmail ?? "—"}
                />
                <ListRow
                  label="Invited"
                  value={houseTime(editing.invitedAt, "d MMM yyyy")}
                />
              </div>

              {error ? (
                <p className="mt-4 px-1 text-subhead text-danger" role="alert">
                  {error}
                </p>
              ) : null}

              <Button
                variant="secondary"
                className="mt-6 w-full text-danger"
                onClick={() => setConfirmingRevoke(true)}
                disabled={saving}
              >
                Revoke access
              </Button>
            </>
          )
        ) : null}
      </Sheet>
    </>
  );
}
