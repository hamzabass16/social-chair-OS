"use client";

import { Check, X } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import { decideAccessRequest } from "@/app/(app)/more/access/actions";
import { Button } from "@/components/ui/button";
import { ListSection } from "@/components/ui/list";
import { Segmented } from "@/components/ui/segmented";
import { StatusPill } from "@/components/ui/status";
import { cn, haptic } from "@/lib/utils";

export type AccessRequestRow = {
  id: string;
  email: string;
  name: string | null;
  pictureUrl: string | null;
  note: string | null;
  status: "PENDING" | "APPROVED" | "DENIED";
  requestedAt: string;
  decidedBy: string | null;
  decisionNote: string | null;
};

/**
 * Requests waiting on a decision.
 *
 * Approving writes the allowlist row — the request itself grants nothing, it is
 * the audit trail. Denying is remembered, so the same person signing in again
 * sees the decision rather than filing a fresh request.
 */
export function AccessRequestsPanel({ rows }: { rows: AccessRequestRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [role, setRole] = React.useState<Record<string, "ADMIN" | "VIEWER">>({});
  const [error, setError] = React.useState<string | null>(null);

  const pending = rows.filter((row) => row.status === "PENDING");
  const decided = rows.filter((row) => row.status !== "PENDING");

  async function decide(
    id: string,
    decision: "APPROVE" | "DENY",
    chosenRole: "ADMIN" | "VIEWER",
  ) {
    setBusy(id);
    setError(null);
    try {
      const result = await decideAccessRequest(id, decision, chosenRole, null);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      haptic();
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <ListSection
        header={
          pending.length > 0 ? `Requests · ${pending.length}` : "Requests"
        }
        footer="Approving adds the address to the list above at the role you choose. Nobody is emailed either way — tell them yourself."
      >
        {pending.length === 0 ? (
          <p className="px-4 py-6 text-center text-subhead text-text-secondary">
            Nobody is waiting. An unrecognised Google account that signs in
            appears here.
          </p>
        ) : (
          pending.map((row) => {
            const chosen = role[row.id] ?? "VIEWER";
            return (
              <div key={row.id} className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <Avatar row={row} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body">
                      {row.name ?? "Unnamed account"}
                    </span>
                    <span className="data block truncate text-footnote text-text-secondary">
                      {row.email}
                    </span>
                  </span>
                  <span className="shrink-0 text-caption text-text-tertiary">
                    {row.requestedAt}
                  </span>
                </div>

                {row.note ? (
                  <p className="mt-2 rounded-card bg-surface-2 px-3 py-2 text-footnote text-text-secondary">
                    {row.note}
                  </p>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Segmented
                    label={`Role for ${row.email}`}
                    // A two-option control has no business being 800px wide on
                    // a laptop; it only needs to fill the row on a phone.
                    className="w-full sm:w-56"
                    value={chosen}
                    onChange={(next) =>
                      setRole((current) => ({ ...current, [row.id]: next }))
                    }
                    options={[
                      { value: "VIEWER", label: "Viewer" },
                      { value: "ADMIN", label: "Admin" },
                    ]}
                  />
                  <Button
                    size="sm"
                    onClick={() => decide(row.id, "APPROVE", chosen)}
                    loading={busy === row.id}
                  >
                    <Check className="size-4" aria-hidden />
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => decide(row.id, "DENY", chosen)}
                    loading={busy === row.id}
                  >
                    <X className="size-4" aria-hidden />
                    Decline
                  </Button>
                </div>
              </div>
            );
          })
        )}
        {error ? (
          <p className="px-4 py-2 text-footnote text-danger">{error}</p>
        ) : null}
      </ListSection>

      {decided.length > 0 ? (
        <ListSection
          header="Decided"
          footer="A declined request is remembered, so the same account cannot keep asking."
        >
          {decided.map((row) => (
            <div key={row.id} className="flex items-center gap-3 px-4 py-2.5">
              <Avatar row={row} small />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-subhead">
                  {row.name ?? row.email}
                </span>
                <span className="data block truncate text-caption text-text-tertiary">
                  {row.email}
                </span>
              </span>
              <StatusPill tone={row.status === "APPROVED" ? "ok" : "neutral"}>
                {row.status === "APPROVED" ? "Approved" : "Declined"}
              </StatusPill>
            </div>
          ))}
        </ListSection>
      ) : null}
    </>
  );
}

function Avatar({ row, small }: { row: AccessRequestRow; small?: boolean }) {
  const size = small ? "size-7" : "size-10";
  if (!row.pictureUrl) {
    return <span className={cn(size, "shrink-0 rounded-full bg-surface-2")} />;
  }
  return (
    // A Google avatar for a person with no account, at 28 or 40 pixels.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={row.pictureUrl}
      alt=""
      className={cn(size, "shrink-0 rounded-full")}
    />
  );
}
