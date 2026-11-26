"use client";

import { Download } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";

type Page = { head: Record<string, unknown> | null; next: string | null; error?: string } & Record<string, unknown>;

/**
 * A backup file fetched a page at a time and joined here: the photos, and the
 * documents' history. A response is capped at 4.5 MB, and neither fits one.
 * `db:restore -- --photos=` and `--versions=` read the files. Unlike the main
 * backup this needs JavaScript: no single response can carry them.
 */
export function PagedBackup({
  endpoint,
  rows,
  filename,
  count,
  label,
  noun,
}: {
  /** The paged route: `/api/backup/photos` or `/api/backup/versions`. */
  endpoint: string;
  /** The key each page carries its rows under, and the file writes them under. */
  rows: "photos" | "versions";
  filename: string;
  count: number;
  label: string;
  /** "photo" or "document version", for the line after the download. */
  noun: string;
}) {
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function download() {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      let head: Record<string, unknown> | null = null;
      const all: unknown[] = [];
      for (let after: string | null = null, first = true; first || after; first = false) {
        const response = await fetch(`${endpoint}${after ? `?after=${after}` : ""}`, { cache: "no-store" });
        const page = (await response.json()) as Page;
        if (!response.ok) throw new Error(page.error ?? `HTTP ${response.status}`);
        head ??= page.head;
        const got = page[rows];
        if (!Array.isArray(got)) throw new Error(`page without ${rows}`);
        all.push(...got);
        after = page.next;
      }
      const url = URL.createObjectURL(new Blob([JSON.stringify({ ...head, [rows]: all })], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setDone(all.length);
    } catch (thrown) {
      console.error(`${label} failed`, thrown);
      setError(`The ${rows === "photos" ? "photos" : "document history"} could not be downloaded. Nothing was saved; try again.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="px-4 py-3">
      <Button variant="secondary" onClick={download} loading={busy} disabled={count === 0}>
        <Download className="size-4" aria-hidden />
        {label}
      </Button>
      {done !== null ? (
        <p role="status" className="mt-2 text-footnote text-text-secondary">
          Downloaded {done} {noun}
          {done === 1 ? "" : "s"}. Keep the file beside the main backup.
        </p>
      ) : null}
      {error ? <p role="alert" className="mt-2 text-footnote text-danger">{error}</p> : null}
    </div>
  );
}
