"use client";

import { AlertTriangle, FileUp, Info, Link2, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import {
  fetchSheet,
  importResults,
  saveMetricsByHand,
} from "@/app/(app)/events/[id]/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { ListSection } from "@/components/ui/list";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { parseGuestCsv } from "@/lib/ingest/csv-adapter";
import { computeMetrics } from "@/lib/ingest/metrics";
import type { ParseResult } from "@/lib/ingest/types";
import { cn, haptic } from "@/lib/utils";

/**
 * Bringing an event's results in.
 *
 * Three sources, all of which land in the same place. A CSV is parsed in the
 * browser — the adapter is pure, so the chair sees the real numbers before
 * anything is written, rather than importing and hoping. A sheet is fetched by
 * the server because of CORS and then previewed identically. Typing figures in
 * by hand stays available for the year the export is missing.
 *
 * The preview is not a formality. These files disagree with each other about
 * column names, carry a column this app is forbidden to store, and in one case
 * carry an approval column copied wholesale from another event. Everything the
 * parser noticed is shown before the chair commits, including the columns it
 * threw away and why.
 */

type Mode = "file" | "sheet" | "manual";

export function ImportResults({
  open,
  onOpenChange,
  eventId,
  hasImport,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: string;
  hasImport: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = React.useState<Mode>("file");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [url, setUrl] = React.useState("");
  const [preview, setPreview] = React.useState<
    { parsed: ParseResult; text: string; label: string } | null
  >(null);

  function reset() {
    setPreview(null);
    setError(null);
  }

  async function readFile(file: File) {
    reset();
    setBusy(true);
    try {
      const text = await file.text();
      const parsed = parseGuestCsv(file.name, text);
      setPreview({ parsed, text, label: file.name });
    } catch {
      setError("That file could not be read.");
    } finally {
      setBusy(false);
    }
  }

  async function readSheet() {
    reset();
    setBusy(true);
    try {
      const result = await fetchSheet(url);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const parsed = parseGuestCsv(url, result.data.text);
      setPreview({ parsed, text: result.data.text, label: url });
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const result = await importResults(
        eventId,
        mode === "sheet" ? "SHEETS" : "CSV",
        preview.label,
        preview.text,
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      haptic();
      router.refresh();
      if (result.data.warning) {
        // Stay open so it is read. Closing would bury it behind a refresh.
        setNotice(result.data.warning);
        return;
      }
      onOpenChange(false);
      reset();
    } finally {
      setBusy(false);
    }
  }

  /** Error-level issues block the import. The server re-checks; this is the affordance. */
  const blockingErrors =
    preview?.parsed.issues.filter((issue) => issue.level === "error") ?? [];

  const metrics = preview
    ? computeMetrics(preview.parsed.guests)
    : null;

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) reset();
      }}
      title="Import results"
      description={
        hasImport
          ? "Importing again replaces the figures. Rows are matched on their submission, so nothing doubles."
          : "The guest list, as exported. Nothing is written until you have seen the numbers."
      }
      footer={
        preview && metrics ? (
          <Button
            className="w-full"
            onClick={commit}
            loading={busy}
            // The preview heads these "Cannot import" and then, until now,
            // offered a working button directly underneath. A renamed column
            // is an error precisely because importing anyway writes wrong
            // headcounts that no later import corrects.
            disabled={blockingErrors.length > 0}
          >
            {blockingErrors.length > 0
              ? "Fix the file first"
              : `Import ${metrics.submissions.toLocaleString()} submissions`}
          </Button>
        ) : undefined
      }
    >
      <Segmented
        label="Where the results are"
        className="mb-4"
        value={mode}
        onChange={(next) => {
          setMode(next);
          reset();
        }}
        options={[
          { value: "file", label: "File" },
          { value: "sheet", label: "Sheet" },
          { value: "manual", label: "By hand" },
        ]}
      />

      {error ? (
        <p className="mb-4 flex gap-2 rounded-card border border-danger/40 bg-danger/10 px-4 py-3 text-subhead text-danger">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      ) : null}

      {/*
        The import worked, but something about it needs saying — currently only
        the no-pricing-rules case, where nothing was auto-approved. The sheet
        stays open for this rather than closing on success, because a warning
        nobody reads is the same as no warning.
      */}
      {notice ? (
        <p className="mb-4 flex gap-2 rounded-card border border-warn/40 bg-warn/10 px-4 py-3 text-subhead text-warn">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {notice}
        </p>
      ) : null}

      {mode === "manual" ? (
        <ManualMetrics eventId={eventId} onDone={() => onOpenChange(false)} />
      ) : preview && metrics ? (
        <Preview parsed={preview.parsed} metrics={metrics} onBack={reset} />
      ) : mode === "file" ? (
        <label
          className={cn(
            "flex cursor-pointer flex-col items-center rounded-card border border-dashed border-hairline px-6 py-10 text-center",
            "transition-colors hover:border-text-tertiary",
          )}
        >
          <FileUp className="size-6 text-text-tertiary" aria-hidden />
          <span className="mt-3 text-body">Choose the guest list CSV</span>
          <span className="mt-1 text-footnote text-text-secondary">
            The Google Forms response sheet, downloaded as CSV.
          </span>
          <input
            type="file"
            accept=".csv,text/csv,text/plain"
            className="sr-only"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void readFile(file);
              event.target.value = "";
            }}
          />
        </label>
      ) : (
        <div className="space-y-3">
          <ListSection header="Sheet link">
            <Field
              label="URL"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="docs.google.com/spreadsheets/…"
              inputMode="url"
            />
          </ListSection>
          <p className="flex gap-2 px-1 text-footnote text-text-secondary">
            <Link2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            The sheet must be shared as “Anyone with the link can view”. Google
            answers a private sheet with a sign-in page, not an error.
          </p>
          <Button
            className="w-full"
            variant="secondary"
            onClick={readSheet}
            loading={busy}
            disabled={url.trim() === ""}
          >
            Read the sheet
          </Button>
        </div>
      )}
    </Sheet>
  );
}

/* ── Preview ─────────────────────────────────────────────────────────────── */

function Preview({
  parsed,
  metrics,
  onBack,
}: {
  parsed: ParseResult;
  metrics: ReturnType<typeof computeMetrics>;
  onBack: () => void;
}) {
  const errors = parsed.issues.filter((issue) => issue.level === "error");
  const warnings = parsed.issues.filter((issue) => issue.level === "warning");
  const notes = parsed.issues.filter((issue) => issue.level === "note");

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="data min-w-0 truncate text-footnote text-text-secondary">
          {parsed.label}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="shrink-0 text-footnote text-accent-text hover:underline"
        >
          Choose another
        </button>
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-card bg-hairline">
        <Figure label="Invites" value={metrics.totalInvites.toLocaleString()} />
        <Figure label="Approved" value={metrics.approvedGuests.toLocaleString()} />
        <Figure
          label="Approved revenue"
          value={`$${metrics.approvedRevenue.toLocaleString()}`}
        />
        <Figure
          label="Girl to guy"
          value={metrics.ratio === null ? "—" : `${metrics.ratio.toFixed(2)}:1`}
        />
      </dl>

      {errors.length > 0 ? (
        <IssueList
          tone="danger"
          title="Cannot import"
          issues={errors.map((issue) => issue.message)}
        />
      ) : null}

      {warnings.length > 0 ? (
        <IssueList
          tone="warn"
          title={`${warnings.length} row${warnings.length === 1 ? "" : "s"} needed a guess`}
          issues={dedupe(warnings.map((issue) => issue.message)).slice(0, 5)}
        />
      ) : null}

      {parsed.droppedColumns.length > 0 ? (
        <IssueList
          tone="note"
          title="Columns dropped on purpose"
          issues={parsed.droppedColumns.map(
            (column) => `“${column.column}” — ${column.reason}`,
          )}
        />
      ) : null}

      {notes.length > 0 ? (
        <IssueList
          tone="note"
          title="Worth knowing"
          issues={notes.map((issue) => issue.message)}
        />
      ) : null}

      {parsed.unmappedColumns.length > 0 ? (
        <p className="px-1 text-footnote text-text-tertiary">
          Kept but unread: {parsed.unmappedColumns.map((c) => `“${c}”`).join(", ")}.
        </p>
      ) : null}
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-surface-2 px-4 py-3">
      <dt className="section-header">{label}</dt>
      <dd className="data mt-1 text-title-3">{value}</dd>
    </div>
  );
}

function IssueList({
  tone,
  title,
  issues,
}: {
  tone: "danger" | "warn" | "note";
  title: string;
  issues: string[];
}) {
  const Icon = tone === "note" ? Info : AlertTriangle;
  return (
    <div
      className={cn(
        "flex gap-3 rounded-card border px-4 py-3",
        tone === "danger" && "border-danger/40 bg-danger/10",
        tone === "warn" && "border-warn/40 bg-warn/10",
        tone === "note" && "border-hairline bg-surface-2",
      )}
    >
      <Icon
        className={cn(
          "mt-0.5 size-4 shrink-0",
          tone === "danger" && "text-danger",
          tone === "warn" && "text-warn",
          tone === "note" && "text-text-tertiary",
        )}
        aria-hidden
      />
      <div className="min-w-0 text-subhead">
        <p className="font-medium">{title}</p>
        <ul className="mt-1 space-y-0.5 text-footnote text-text-secondary">
          {issues.map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function dedupe(values: string[]) {
  return [...new Set(values)];
}

/* ── Typed in by hand ────────────────────────────────────────────────────── */

function ManualMetrics({
  eventId,
  onDone,
}: {
  eventId: string;
  onDone: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [form, setForm] = React.useState({
    totalInvites: "",
    approvedGuests: "",
    approvedRevenue: "",
    walkInRevenue: "",
    girls: "",
    guys: "",
    notes: "",
  });

  const set = (key: keyof typeof form) => (value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const number = (value: string) => {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  };

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const result = await saveMetricsByHand(eventId, {
        totalInvites: number(form.totalInvites),
        approvedGuests: number(form.approvedGuests),
        approvedRevenue: number(form.approvedRevenue),
        walkInRevenue: number(form.walkInRevenue),
        girls: number(form.girls),
        guys: number(form.guys),
        notes: form.notes.trim() || null,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      haptic();
      onDone();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="flex gap-2 px-1 text-footnote text-text-secondary">
        <Pencil className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        Figures typed in stand on their own. There are no guest rows behind them,
        so the inviter table and the invite curve stay empty.
      </p>

      <ListSection header="Headline">
        <Field
          label="Invites"
          inputMode="numeric"
          value={form.totalInvites}
          onChange={(event) => set("totalInvites")(event.target.value)}
        />
        <Field
          label="Approved"
          inputMode="numeric"
          value={form.approvedGuests}
          onChange={(event) => set("approvedGuests")(event.target.value)}
        />
      </ListSection>

      <ListSection header="Revenue">
        <Field
          label="Approved"
          inputMode="decimal"
          value={form.approvedRevenue}
          onChange={(event) => set("approvedRevenue")(event.target.value)}
        />
        <Field
          label="Walk-in"
          inputMode="decimal"
          value={form.walkInRevenue}
          onChange={(event) => set("walkInRevenue")(event.target.value)}
        />
      </ListSection>

      <ListSection header="Mix" footer="Approved headcount, not submissions.">
        <Field
          label="Girls"
          inputMode="numeric"
          value={form.girls}
          onChange={(event) => set("girls")(event.target.value)}
        />
        <Field
          label="Guys"
          inputMode="numeric"
          value={form.guys}
          onChange={(event) => set("guys")(event.target.value)}
        />
      </ListSection>

      <ListSection header="Notes">
        <Field
          label="Notes"
          value={form.notes}
          onChange={(event) => set("notes")(event.target.value)}
          placeholder="Anything the figures do not say"
        />
      </ListSection>

      {error ? (
        <p className="px-1 text-footnote text-danger">{error}</p>
      ) : null}

      <Button className="w-full" onClick={save} loading={busy}>
        Save figures
      </Button>
    </div>
  );
}
