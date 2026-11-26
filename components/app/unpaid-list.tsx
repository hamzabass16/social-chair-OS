"use client";

import { Check, ChevronRight, Copy, UserX } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import { setChaseOwner } from "@/app/(app)/guests/chase-actions";

import { ListSection } from "@/components/ui/list";
import { Segmented } from "@/components/ui/segmented";
import { cn, haptic } from "@/lib/utils";

/**
 * Who has not paid, and whose people they are.
 *
 * A working list rather than a count. The action this supports is the Tuesday
 * checkpoint: a chair opens it, sorts by what is owed, and hands each brother
 * the list of their own invitees to chase. That needs names next to a person
 * who can act on them, which is why it groups by inviter rather than listing
 * 130 strangers alphabetically.
 *
 * Nothing here sends anything. Reminders belong to the ticketing system, which
 * owns the payment relationship; this hands a person a list.
 */

export type UnpaidGroup = {
  inviter: string;
  inviterKey: string;
  submissions: number;
  guests: number;
  owed: number;
  /** Nobody is responsible for chasing this one. */
  unowned: boolean;
  ownerName: string | null;
  rows: {
    id: string;
    name: string;
    email: string | null;
    guys: number;
    girls: number;
    owed: number;
    submittedLabel: string | null;
  }[];
};

type Sort = "owed" | "guests" | "name";

export function UnpaidList({
  groups,
  eventName,
  roster,
  canAssign,
}: {
  groups: UnpaidGroup[];
  eventName: string;
  roster: { id: string; name: string }[];
  canAssign: boolean;
}) {
  const router = useRouter();
  const [sort, setSort] = React.useState<Sort>("owed");
  const [query, setQuery] = React.useState("");
  const [open, setOpen] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [ownerError, setOwnerError] = React.useState<{
    key: string;
    message: string;
  } | null>(null);

  /*
   * Reuses the per-group failure line the clipboard copy already renders,
   * rather than inventing a second vocabulary for failure on the same row.
   * Per-group is right here where it was wrong for the checklists: the owner
   * belongs to one inviter, and that is the row you are looking at.
   */
  async function assignOwner(group: UnpaidGroup, brotherId: string | null) {
    setBusy(group.inviterKey);
    try {
      const result = await setChaseOwner(
        group.inviterKey,
        group.inviter,
        brotherId,
      );
      if (!result.ok) {
        setOwnerError({ key: group.inviterKey, message: result.error });
        return;
      }
      setOwnerError(null);
      haptic();
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  const filtered = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matching = needle
      ? groups
          .map((group) => ({
            ...group,
            // A search matches an inviter or any of their guests, so looking up
            // one person does not require knowing who brought them.
            rows: group.inviter.toLowerCase().includes(needle)
              ? group.rows
              : group.rows.filter(
                  (row) =>
                    row.name.toLowerCase().includes(needle) ||
                    (row.email ?? "").toLowerCase().includes(needle),
                ),
          }))
          .filter(
            (group) =>
              group.rows.length > 0 ||
              group.inviter.toLowerCase().includes(needle),
          )
      : groups;

    return [...matching].sort((a, b) => {
      if (sort === "name") return a.inviter.localeCompare(b.inviter);
      if (sort === "guests") return b.guests - a.guests;
      return b.owed - a.owed;
    });
  }, [groups, query, sort]);

  async function copyChaseList(group: UnpaidGroup) {
    const lines = [
      `${eventName} — unpaid from ${group.inviter}`,
      `${group.submissions} submission${group.submissions === 1 ? "" : "s"} · ${group.guests} guests · $${Math.round(group.owed)}`,
      "",
      ...group.rows.map(
        (row) =>
          `${row.name} — ${row.girls}f/${row.guys}m — $${Math.round(row.owed)}`,
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      haptic();
      setCopied(group.inviter);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      // Clipboard permission can be refused — an embedded browser, a locked-down
      // profile. Failing to copy is not worth an unhandled rejection.
      setFailed(group.inviter);
      window.setTimeout(() => setFailed(null), 4000);
    }
  }

  const money = (value: number) => `$${Math.round(value).toLocaleString()}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find an inviter or a guest"
          aria-label="Filter the unpaid list"
          className="min-w-0 flex-1 rounded-card border border-hairline bg-surface px-3 py-2 text-body outline-none placeholder:text-text-tertiary focus:border-text-tertiary"
        />
        <Segmented
          label="Sort by"
          className="shrink-0"
          value={sort}
          onChange={setSort}
          options={[
            { value: "owed", label: "Owed" },
            { value: "guests", label: "Guests" },
            { value: "name", label: "Name" },
          ]}
        />
      </div>

      <ListSection footer="Nobody is chased from here. Copy a brother's list and send it to them; the ticketing system owns payment reminders.">
        {filtered.length === 0 ? (
          <p className="px-4 py-8 text-center text-subhead text-text-secondary">
            Nothing matches “{query}”.
          </p>
        ) : (
          filtered.map((group) => {
            const expanded = open === group.inviter;
            return (
              <div key={group.inviter}>
                <div className="flex items-center gap-3 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setOpen(expanded ? null : group.inviter)}
                    aria-expanded={expanded}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <ChevronRight
                      className={cn(
                        "size-4 shrink-0 text-text-tertiary transition-transform",
                        expanded && "rotate-90",
                      )}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate text-body">
                      {group.inviter}
                      {/*
                        Every brother's list has an owner by construction. The
                        chapter channel's does not, and it is reliably the
                        largest debtor — so by default it goes uncollected.
                      */}
                      {group.unowned ? (
                        <span className="ml-2 inline-flex items-center gap-1 rounded-md bg-warn/15 px-1.5 py-0.5 align-middle text-caption font-medium text-warn">
                          <UserX className="size-3" aria-hidden />
                          Nobody chasing
                        </span>
                      ) : group.ownerName ? (
                        <span className="ml-2 text-caption text-text-tertiary">
                          {group.ownerName}
                        </span>
                      ) : null}
                    </span>
                    <span className="data shrink-0 text-footnote text-text-secondary">
                      {group.guests} guest{group.guests === 1 ? "" : "s"}
                    </span>
                    <span className="data w-16 shrink-0 text-right text-subhead text-warn">
                      {money(group.owed)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => copyChaseList(group)}
                    aria-label={`Copy ${group.inviter}'s chase list`}
                    className="shrink-0 rounded-md p-1.5 text-text-tertiary transition-colors hover:bg-surface-2 hover:text-text"
                  >
                    {copied === group.inviter ? (
                      <Check className="size-4 text-ok" aria-hidden />
                    ) : (
                      <Copy className="size-4" aria-hidden />
                    )}
                  </button>
                </div>

                {ownerError?.key === group.inviterKey ? (
                  <p
                    role="alert"
                    className="px-4 pb-2 pl-11 text-footnote text-danger"
                  >
                    {ownerError.message}
                  </p>
                ) : null}

                {failed === group.inviter ? (
                  <p className="px-4 pb-2 pl-11 text-footnote text-danger">
                    This browser refused the clipboard. Open the list and select
                    the names instead.
                  </p>
                ) : null}

                {expanded && group.unowned && canAssign ? (
                  <div className="flex flex-wrap items-center gap-2 bg-surface-2 px-4 py-2.5 pl-11">
                    <label
                      htmlFor={`owner-${group.inviterKey}`}
                      className="text-footnote text-text-secondary"
                    >
                      Who chases this list?
                    </label>
                    <select
                      id={`owner-${group.inviterKey}`}
                      defaultValue=""
                      disabled={busy === group.inviterKey}
                      onChange={(event) =>
                        assignOwner(group, event.target.value || null)
                      }
                      className="rounded-md border border-hairline bg-surface px-2 py-1 text-footnote text-text outline-none"
                    >
                      <option value="">Nobody yet</option>
                      {roster.map((brother) => (
                        <option key={brother.id} value={brother.id}>
                          {brother.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}

                {expanded
                  ? group.rows.map((row) => (
                      <div
                        key={row.id}
                        className="flex items-baseline gap-3 bg-surface-2 px-4 py-2 pl-11 text-footnote"
                      >
                        <span className="min-w-0 flex-1 truncate">
                          {row.name}
                        </span>
                        <span className="data hidden min-w-0 flex-1 truncate text-text-secondary sm:block">
                          {row.email}
                        </span>
                        <span className="data shrink-0 text-text-tertiary">
                          {row.girls}f / {row.guys}m
                        </span>
                        <span className="data w-12 shrink-0 text-right">
                          {money(row.owed)}
                        </span>
                      </div>
                    ))
                  : null}
              </div>
            );
          })
        )}
      </ListSection>
    </div>
  );
}
