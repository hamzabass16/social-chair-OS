"use client";

import {
  Check,
  ChevronRight,
  RotateCcw,
  SkipForward,
  Users,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import {
  decideGuests,
  skipGuest,
  undoDecisions,
} from "@/app/(app)/guests/actions";
import { Button } from "@/components/ui/button";
import { ListSection } from "@/components/ui/list";
import { SelectionBox } from "@/components/ui/data-table";
import { createPersistedValue, usePersistedValue } from "@/lib/browser-store";
import type { TriageBatch, TriageRow } from "@/lib/triage";
import { FLAG_LABELS, type Flag } from "@/lib/triage/flags";
import { useAction } from "@/lib/use-action";
import { cn, haptic } from "@/lib/utils";

/**
 * The review queue.
 *
 * Built for a chair with twenty minutes who will not finish, because that is the
 * only chair who exists. Everything here follows from that:
 *
 * - **Batches by flag**, so the decision rule stays loaded between rows.
 * - **Counts what is left**, never what exists. "12 left" is achievable; "400
 *   submissions" is a wall.
 * - **Remembers the batch** across sittings, on a phone as often as a laptop.
 * - **Skipping is free**, because forcing a call on an ambiguous row is where
 *   people stall and stalling ends the session.
 * - **Undo is generous**, because knowing a mistake is permanent makes people
 *   slow down, which defeats the point.
 */

const lastBatch = createPersistedValue("triage-batch");

/** Longer than this between decisions is a break, not a decision time. */
const SITTING_GAP_MS = 5 * 60 * 1000;

type UndoEntry = {
  label: string;
  entries: {
    guestId: string;
    status: "PENDING";
    approvalMethod: null;
    manualReason: null;
    skipped: boolean;
  }[];
};

export function TriageQueue({
  eventId,
  batches,
  pending,
  canEdit,
}: {
  eventId: string;
  batches: TriageBatch[];
  pending: number;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [storedFlag, setStoredFlag] = usePersistedValue(lastBatch);
  const [busy, setBusy] = React.useState(false);
  const [undoStack, setUndoStack] = React.useState<UndoEntry[]>([]);
  const [toast, setToast] = React.useState<string | null>(null);
  const action = useAction();

  const lastDecisionAt = React.useRef<number | null>(null);

  /**
   * The remembered batch, or the first one if it has emptied while away.
   *
   * Derived rather than corrected in an effect: writing the fallback back to
   * storage would mean a batch that momentarily empties permanently forgets
   * where the chair was, and it is the set-state-in-effect shape besides.
   */
  const active =
    batches.find((batch) => batch.flag === storedFlag) ?? batches[0] ?? null;

  function elapsed() {
    const previous = lastDecisionAt.current;
    lastDecisionAt.current = Date.now();
    if (previous === null) return null;
    const gap = Date.now() - previous;
    return gap > SITTING_GAP_MS ? null : gap;
  }

  function remember(label: string, rows: TriageRow[]) {
    setUndoStack((stack) => [
      {
        label,
        entries: rows.map((row) => ({
          guestId: row.id,
          status: "PENDING" as const,
          approvalMethod: null,
          manualReason: null,
          skipped: row.skipped,
        })),
      },
      ...stack,
    ]);
  }

  async function decide(
    rows: TriageRow[],
    decision: "APPROVE" | "REJECT",
    manualReason?: string,
  ) {
    if (rows.length === 0 || !active) return;
    setBusy(true);
    try {
      const result = await decideGuests(
        eventId,
        rows.map((row) => row.id),
        decision,
        {
          flag: active.flag,
          manualReason: manualReason ?? null,
          elapsedMs: elapsed(),
        },
      );
      if (!result.ok) {
        setToast(result.error);
        return;
      }
      remember(
        `${decision === "APPROVE" ? "Approved" : "Rejected"} ${rows.length}`,
        rows,
      );
      haptic();
      setToast(
        `${decision === "APPROVE" ? "Approved" : "Rejected"} ${rows.length}. Press U to undo.`,
      );
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function skip(row: TriageRow) {
    if (!active) return;
    setBusy(true);
    try {
      // The row silently stayed put on a failure and reappeared on refresh,
      // with nothing said. Skipping is the cheapest action here, which is
      // exactly why a broken one would be shrugged off rather than reported.
      await action.run(() => skipGuest(eventId, row.id, active.flag));
    } finally {
      setBusy(false);
    }
  }

  async function undo() {
    const [entry, ...rest] = undoStack;
    if (!entry) return;
    /*
     * The stack is popped only on a confirmed success.
     *
     * This previously popped it regardless and toasted "Undid: …", so a failed
     * undo told the chair twenty guests had been put back, left them approved,
     * and destroyed the only record of what to retry. Three failures at once:
     * a false confirmation, unreverted data, and no way to try again.
     */
    setBusy(true);
    try {
      await action.run(() => undoDecisions(eventId, entry.entries), {
        onSuccess: () => {
          setUndoStack(rest);
          setToast(`Undid: ${entry.label}.`);
        },
      });
    } finally {
      setBusy(false);
    }
  }

  React.useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (batches.length === 0) {
    return (
      <ListSection>
        <p className="px-4 py-10 text-center text-subhead text-text-secondary">
          {pending === 0
            ? "Nothing waiting. Every flagged row has been decided."
            : "No flagged rows. Everything pending is clean and will approve on import."}
        </p>
      </ListSection>
    );
  }

  return (
    <div className="space-y-4">
      {/* The stacks. A chair picks one and works it down. */}
      <div className="flex flex-wrap gap-2">
        {batches.map((batch) => {
          const current = batch.flag === active?.flag;
          return (
            <button
              key={batch.flag}
              type="button"
              onClick={() => setStoredFlag(batch.flag)}
              className={cn(
                "rounded-card border px-3 py-2 text-left transition-colors",
                current
                  ? "border-accent-text/50 bg-accent-subtle"
                  : "border-hairline bg-surface hover:border-text-tertiary",
              )}
            >
              <span
                className={cn(
                  "block text-subhead",
                  current ? "text-text" : "text-text-secondary",
                )}
              >
                {FLAG_LABELS[batch.flag as Flag]}
              </span>
              <span
                className={cn(
                  "data block text-title-3",
                  current ? "text-accent-text" : "text-text",
                )}
              >
                {batch.rows.length}
              </span>
            </button>
          );
        })}
      </div>

      {active ? (
        // Keyed by flag: focus and selection are per-batch, so switching piles
        // resets them by remounting rather than by clearing them in an effect.
        <Batch
          key={active.flag}
          batch={active}
          canEdit={canEdit}
          busy={busy}
          onDecide={decide}
          onSkip={skip}
          onUndo={undo}
        />
      ) : null}

      {/*
        A failed action gets its own line, in the danger tone, and does not
        clear on a timer the way the toast does — a message about something
        that did not happen should stay until it is acted on.
      */}
      {action.error ? (
        <div
          role="alert"
          className="sticky bottom-20 z-20 flex items-center gap-3 rounded-card border border-danger/40 bg-danger/10 px-4 py-2.5 text-subhead text-danger lg:bottom-4"
        >
          <span className="min-w-0 flex-1">{action.error}</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => action.setError(null)}
          >
            Dismiss
          </Button>
        </div>
      ) : null}

      {toast ? (
        <div
          role="status"
          className="sticky bottom-20 z-20 flex items-center gap-3 rounded-card border border-hairline bg-surface-2 px-4 py-2.5 text-subhead lg:bottom-4"
        >
          <span className="min-w-0 flex-1">{toast}</span>
          {undoStack.length > 0 ? (
            <Button size="sm" variant="ghost" onClick={undo} loading={busy}>
              <RotateCcw className="size-4" aria-hidden />
              Undo
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* ── One batch ───────────────────────────────────────────────────────────── */

/**
 * One pile, worked down.
 *
 * Holds the focused row and the selection, both of which are meaningless outside
 * a batch — which is why this is keyed by flag and why switching piles simply
 * remounts it.
 */
function Batch({
  batch,
  canEdit,
  busy,
  onDecide,
  onSkip,
  onUndo,
}: {
  batch: TriageBatch;
  canEdit: boolean;
  busy: boolean;
  onDecide: (
    rows: TriageRow[],
    decision: "APPROVE" | "REJECT",
    manualReason?: string,
  ) => void;
  onSkip: (row: TriageRow) => void;
  onUndo: () => void;
}) {
  const [focus, setFocus] = React.useState(0);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const lastClicked = React.useRef<number | null>(null);

  const rows = batch.rows;
  const focused = rows[Math.min(focus, rows.length - 1)] ?? null;
  const chosen = rows.filter((row) => selected.has(row.id));

  /** Shift-click extends from the last click, the way a file list does. */
  function toggle(index: number, event: React.MouseEvent) {
    const shift = event.shiftKey;
    const anchor = lastClicked.current;
    lastClicked.current = index;

    setSelected((current) => {
      const next = new Set(current);
      if (shift && anchor !== null) {
        const [from, to] = anchor < index ? [anchor, index] : [index, anchor];
        for (let cursor = from; cursor <= to; cursor++) {
          next.add(rows[cursor].id);
        }
        return next;
      }
      const id = rows[index].id;
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function act(
    decision: "APPROVE" | "REJECT",
    reason?: string,
    only?: TriageRow,
  ) {
    const target = only ? [only] : chosen.length > 0 ? chosen : focused ? [focused] : [];
    if (target.length === 0) return;
    setSelected(new Set());
    onDecide(target, decision, reason);
  }

  React.useEffect(() => {
    if (!canEdit) return;
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && /input|textarea|select/i.test(target.tagName)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      switch (event.key.toLowerCase()) {
        case "a":
          event.preventDefault();
          act("APPROVE");
          break;
        case "g":
          event.preventDefault();
          act("APPROVE", "Group discount");
          break;
        case "r":
          event.preventDefault();
          act("REJECT");
          break;
        case "s":
          event.preventDefault();
          if (focused) onSkip(focused);
          break;
        case "u":
          event.preventDefault();
          onUndo();
          break;
        case "j":
        case "arrowdown":
          event.preventDefault();
          setFocus((current) => Math.min(current + 1, rows.length - 1));
          break;
        case "k":
        case "arrowup":
          event.preventDefault();
          setFocus((current) => Math.max(current - 1, 0));
          break;
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <>
      <ListSection
        header={`${FLAG_LABELS[batch.flag as Flag]} · ${rows.length} left`}
        footer={
          canEdit ? (
            <span className="hidden lg:inline">A approve · G approve as group discount · R reject · S skip · U undo. Shift-click to select a range.</span>
          ) : (
            "Read-only."
          )
        }
      >
        {rows.map((row, index) => (
          <TriageRowView
            key={row.id}
            row={row}
            flag={batch.flag as Flag}
            focused={row.id === focused?.id}
            selected={selected.has(row.id)}
            canEdit={canEdit}
            busy={busy}
            onFocus={() => setFocus(index)}
            onToggle={(event) => toggle(index, event)}
            onApprove={(reason) => act("APPROVE", reason, row)}
            onReject={() => act("REJECT", undefined, row)}
            onSkip={() => onSkip(row)}
          />
        ))}
      </ListSection>

      {/* Bulk applies inside a batch a person opened. Never across the queue. */}
      {chosen.length > 0 && canEdit ? (
        <div className="sticky bottom-20 z-30 mt-4 flex flex-wrap items-center gap-2 rounded-card border border-accent-text/40 bg-surface px-4 py-3 lg:bottom-4">
          <span className="text-subhead">
            {chosen.length} selected in {FLAG_LABELS[batch.flag as Flag]}
          </span>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button size="sm" onClick={() => act("APPROVE")} loading={busy}>
              <Check className="size-4" aria-hidden />
              Approve {chosen.length}
            </Button>
            {/* Only where it means something. A group discount is a price
                decision; offering it on a duplicate pile is noise. */}
            {batch.flag === "PRICE_MISMATCH" ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => act("APPROVE", "Group discount")}
                loading={busy}
              >
                Group discount
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="danger"
              onClick={() => act("REJECT")}
              loading={busy}
            >
              <X className="size-4" aria-hidden />
              Reject
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSelected(new Set())}
            >
              Clear
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}

/* ── One row ─────────────────────────────────────────────────────────────── */

/**
 * Only what the decision needs.
 *
 * The full row is noise, and every flag turns on a different fact: a price
 * mismatch needs three numbers and a headcount, a duplicate needs the other row
 * beside it, a ban needs the reason. Showing everything for all of them is how
 * each decision costs a read.
 */
function TriageRowView({
  row,
  flag,
  focused,
  selected,
  canEdit,
  busy,
  onFocus,
  onToggle,
  onApprove,
  onReject,
  onSkip,
}: {
  row: TriageRow;
  flag: Flag;
  focused: boolean;
  selected: boolean;
  canEdit: boolean;
  busy: boolean;
  onFocus: () => void;
  onToggle: (event: React.MouseEvent) => void;
  onApprove: (reason?: string) => void;
  onReject: () => void;
  onSkip: () => void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const name = `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim() || "No name";
  const headcount = row.guys + row.girls;

  React.useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: "nearest" });
  }, [focused]);

  return (
    <div
      ref={ref}
      onClick={onFocus}
      className={cn(
        "px-4 py-3 transition-colors",
        focused && "bg-surface-2",
        row.skipped && "opacity-70",
      )}
    >
      <div className="flex items-start gap-3">
        {canEdit ? (
          <span className="mt-1">
            <SelectionBox
              checked={selected}
              onToggle={onToggle}
              label={`Select ${name}`}
            />
          </span>
        ) : null}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-body">{name}</span>
            <span className="data text-footnote text-text-secondary">
              {row.girls}f / {row.guys}m
            </span>
            {row.skipped ? (
              <span className="text-caption text-text-tertiary">skipped</span>
            ) : null}
          </div>

          <FlagContext row={row} flag={flag} headcount={headcount} />
        </div>

        {canEdit ? (
          <div className="flex shrink-0 gap-1">
            {row.likelyGroupDiscount && flag === "PRICE_MISMATCH" ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => onApprove("Group discount")}
                title="Approve as a group discount (G)"
                className="rounded-md bg-accent px-2 py-1.5 text-caption font-medium text-text transition-colors hover:bg-accent-pressed"
              >
                <Users className="inline size-3.5" aria-hidden /> Discount
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => onApprove()}
                aria-label={`Approve ${name}`}
                className="rounded-md p-1.5 text-text-tertiary transition-colors hover:bg-ok/15 hover:text-ok"
              >
                <Check className="size-4" aria-hidden />
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={onReject}
              aria-label={`Reject ${name}`}
              className="rounded-md p-1.5 text-text-tertiary transition-colors hover:bg-danger/15 hover:text-danger"
            >
              <X className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onSkip}
              aria-label={`Skip ${name}`}
              className="rounded-md p-1.5 text-text-tertiary transition-colors hover:bg-surface hover:text-text"
            >
              <SkipForward className="size-4" aria-hidden />
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function FlagContext({
  row,
  flag,
  headcount,
}: {
  row: TriageRow;
  flag: Flag;
  headcount: number;
}) {
  const money = (value: number | null) =>
    value === null ? "—" : `$${Number.isInteger(value) ? value : value.toFixed(2)}`;

  if (flag === "PRICE_MISMATCH") {
    const paid = row.amountPaid ?? row.submittedPrice;
    return (
      <p className="mt-1 flex flex-wrap items-baseline gap-x-3 text-footnote">
        <span className="data text-text">
          {money(paid)} paid · {money(row.expectedPrice)} expected
        </span>
        <span className="text-text-secondary">
          {headcount} guest{headcount === 1 ? "" : "s"}
        </span>
        {row.likelyGroupDiscount ? (
          <span className="text-accent-text">Likely group discount</span>
        ) : null}
      </p>
    );
  }

  if (flag === "DUPLICATE" && row.twin) {
    // What matches is why they are here; what differs is what the decision
    // turns on, so that is what gets marked.
    const emailDiffers =
      (row.email ?? "").trim().toLowerCase() !==
      (row.twin.email ?? "").trim().toLowerCase();
    const headcountDiffers =
      row.girls !== row.twin.girls || row.guys !== row.twin.guys;
    const priceDiffers = row.submittedPrice !== row.twin.submittedPrice;
    const mark = (differs: boolean) => (differs ? "text-warn" : "text-text");

    return (
      <div className="mt-1.5 grid gap-1.5 rounded-lg bg-surface p-2 text-footnote sm:grid-cols-2">
        <div>
          <p className="text-text-tertiary">This row</p>
          <p className={cn("data truncate", mark(emailDiffers))}>
            {row.email ?? "(no email)"}
          </p>
          <p className="data">
            <span className={mark(headcountDiffers)}>
              {row.girls}f / {row.guys}m
            </span>{" "}
            ·{" "}
            <span className={mark(priceDiffers)}>
              {money(row.submittedPrice)}
            </span>
          </p>
        </div>
        <div className="sm:border-l sm:border-hairline sm:pl-3">
          <p className="text-text-tertiary">The other one</p>
          <p className={cn("data truncate", mark(emailDiffers))}>
            {row.twin.email ?? "(no email)"}
          </p>
          <p className="data">
            <span className={mark(headcountDiffers)}>
              {row.twin.girls}f / {row.twin.guys}m
            </span>{" "}
            ·{" "}
            <span className={mark(priceDiffers)}>
              {money(row.twin.submittedPrice)}
            </span>
          </p>
        </div>
        {!emailDiffers && !headcountDiffers && !priceDiffers ? (
          <p className="text-text-tertiary sm:col-span-2">
            Identical on every field shown.
          </p>
        ) : null}
      </div>
    );
  }

  if (flag === "BANNED") {
    return (
      <p className="mt-1 text-footnote text-danger">
        {row.detail.BANNED ?? "On the banned list."}
      </p>
    );
  }

  if (flag === "LARGE_GROUP") {
    return (
      <p className="mt-1 flex flex-wrap gap-x-3 text-footnote text-text-secondary">
        <span className="data text-text">{headcount} guests</span>
        <span>
          {row.invitedBy ? `Invited by ${row.invitedBy}` : "No inviter given"}
        </span>
      </p>
    );
  }

  return (
    <p className="mt-1 text-footnote text-text-secondary">
      <span className="data">{row.detail.INVALID_EMAIL ?? "(blank)"}</span>
    </p>
  );
}

/**
 * What went through unreviewed.
 *
 * A filtered list with a count, not a queue and never presented as work — trust
 * in the automation should be earned by being inspectable rather than assumed.
 */
export function AutoApprovedSample({
  count,
  sample,
}: {
  count: number;
  sample: {
    id: string;
    name: string;
    email: string | null;
    guys: number;
    girls: number;
    submittedPrice: number | null;
  }[];
}) {
  const [open, setOpen] = React.useState(false);
  if (count === 0) return null;

  return (
    <ListSection
      header="Approved without review"
      footer="Rows with no flag at all. Nothing here needed a decision; this is a sample so the automation can be checked rather than trusted."
    >
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left text-body transition-colors hover:bg-surface-2"
      >
        <span className="data text-title-3 text-text">{count}</span>
        <span className="text-text-secondary">
          approved with no flag raised
        </span>
        <ChevronRight
          className={cn(
            "ml-auto size-4 text-text-tertiary transition-transform",
            open && "rotate-90",
          )}
          aria-hidden
        />
      </button>

      {open
        ? sample.map((row) => (
            <div
              key={row.id}
              className="flex items-baseline gap-3 px-4 py-2 text-footnote"
            >
              <span className="min-w-0 flex-1 truncate">{row.name}</span>
              <span className="data truncate text-text-secondary">
                {row.email}
              </span>
              <span className="data shrink-0 text-text-tertiary">
                {row.girls}f / {row.guys}m
              </span>
            </div>
          ))
        : null}
    </ListSection>
  );
}
