"use client";

import { Check, Copy, Download, FileText, Share2 } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useCapability } from "@/lib/browser-store";
import { buildRosterExport, type ExportInput, type ExportPost } from "@/lib/roster-export";
import { buildRosterPdf, rosterPdfFilename } from "@/lib/roster-pdf";
import { haptic } from "@/lib/utils";

/**
 * Two formats, because the roster is read in two places.
 *
 * **Text** goes to the group chat. `navigator.share` on a phone puts Messenger
 * two taps away, clipboard covers the laptop, and the selectable block is the
 * floor beneath both. Messenger strips formatting, so this is spaced text and
 * nothing else — a table pasted there arrives as garbage. There is no Messenger
 * integration and there will not be one: Meta's platform only lets a Page reply
 * to people who messaged it first, there is no API for posting into a personal
 * group chat, and browser automation gets accounts flagged.
 *
 * **PDF** is the table. Printed and taped by the door, or open on a laptop at
 * the pre-party meeting. On a phone it goes through the same share sheet as a
 * real file, so it can be sent to anyone or saved to Files.
 *
 * Neither replaces the other. Sending a PDF to the group chat would make the
 * roster something brothers have to open an attachment to read, forty minutes
 * before doors, on house wifi.
 */

type Format = "text" | "pdf";

export function RosterExport({
  open,
  onOpenChange,
  event,
  posts,
  shifts,
  cells,
  filled,
  required,
  defaultWithDescriptions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  event: { name: string; date: string; type: "PARTY" | "DARTY"; riskCalls: ExportInput["riskCalls"] };
  posts: {
    id: string;
    area: string;
    name: string;
    brothersRequired: number;
    brothersMax: number;
    brothersNote: string;
    description: string | null;
  }[];
  shifts: { id: string; label: string; time: string }[];
  cells: Record<string, { id: string; brotherId: string; name: string }[]>;
  filled: number;
  required: number;
  defaultWithDescriptions: boolean;
}) {
  const [format, setFormat] = React.useState<Format>("text");
  const [withDescriptions, setWithDescriptions] = React.useState(
    defaultWithDescriptions,
  );
  const [copied, setCopied] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const canShareText = useCapability(() => "share" in navigator);
  // Sharing a file is a separate permission from sharing text — desktop Chrome
  // has `share` but refuses files, so it must be asked about specifically.
  const canShareFile = useCapability(() => {
    if (!("canShare" in navigator)) return false;
    try {
      const probe = new File([new Blob()], "roster.pdf", {
        type: "application/pdf",
      });
      return navigator.canShare({ files: [probe] });
    } catch {
      return false;
    }
  });

  const exportInput = React.useMemo(() => {
    const exportPosts: ExportPost[] = posts.map((post) => ({
      area: post.area,
      name: post.name,
      brothersRequired: post.brothersRequired,
      brothersMax: post.brothersMax,
      brothersNote: post.brothersNote,
      description: post.description,
      byShift: shifts.map((shift) =>
        (cells[`${post.id}:${shift.id}`] ?? []).map((entry) => entry.name),
      ),
    }));

    return {
      eventName: event.name,
      eventDate: event.date,
      eventType: event.type,
      shiftLabels: shifts.map((shift) => shift.label),
      shiftTimes: shifts.map((shift) => shift.time),
      posts: exportPosts,
      withDescriptions,
      riskCalls: event.riskCalls,
    };
  }, [posts, shifts, cells, event, withDescriptions]);

  const text = React.useMemo(
    () => buildRosterExport(exportInput),
    [exportInput],
  );

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      haptic();
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // A refused clipboard is not an error worth throwing: the selectable
      // block below is always rendered, which is exactly this fallback.
    }
  }

  async function shareText() {
    try {
      await navigator.share({ text });
      haptic();
    } catch {
      // The share sheet was dismissed. Nothing to report.
    }
  }

  async function makePdf() {
    return buildRosterPdf({ ...exportInput, filled, required });
  }

  async function downloadPdf() {
    setBusy(true);
    try {
      const blob = await makePdf();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = rosterPdfFilename(exportInput);
      link.click();
      // Revoking immediately can cancel the download in Safari.
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      haptic();
    } finally {
      setBusy(false);
    }
  }

  async function sharePdf() {
    setBusy(true);
    try {
      const blob = await makePdf();
      const file = new File([blob], rosterPdfFilename(exportInput), {
        type: "application/pdf",
      });
      await navigator.share({ files: [file], title: `${event.name} roster` });
      haptic();
    } catch {
      // Dismissed, or the platform refused the file. The download button below
      // is always present, so there is nothing to recover from here.
    } finally {
      setBusy(false);
    }
  }

  const pdfMode = format === "pdf";
  // Historical events carry no post snapshot. Offering a share sheet for a
  // blank page is worse than saying there is nothing to send.
  const empty = posts.length === 0;

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Export roster"
      description={
        pdfMode
          ? "A printable table. For the door, the noticeboard, and the pre-party meeting."
          : "Plain text for the group chat. Messenger strips formatting, so this is spaced text only."
      }
      footer={
        empty ? undefined : pdfMode ? (
          <div className="flex gap-2">
            {canShareFile ? (
              <Button className="flex-1" onClick={sharePdf} loading={busy}>
                <Share2 className="size-4" aria-hidden />
                Share PDF
              </Button>
            ) : null}
            <Button
              variant={canShareFile ? "secondary" : "primary"}
              className="flex-1"
              onClick={downloadPdf}
              loading={busy}
            >
              <Download className="size-4" aria-hidden />
              Download
            </Button>
          </div>
        ) : (
          <div className="flex gap-2">
            {canShareText ? (
              <Button className="flex-1" onClick={shareText}>
                <Share2 className="size-4" aria-hidden />
                Share
              </Button>
            ) : null}
            <Button
              variant={canShareText ? "secondary" : "primary"}
              className="flex-1"
              onClick={copy}
            >
              {copied ? (
                <Check className="size-4" aria-hidden />
              ) : (
                <Copy className="size-4" aria-hidden />
              )}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        )
      }
    >
      {empty ? (
        <p className="rounded-card border border-hairline bg-surface-2 px-4 py-8 text-center text-subhead text-text-secondary">
          This event has no job posts, so there is nothing to export. Posts are
          snapshotted onto an event when it is created, and events brought
          forward from earlier terms were recorded without them.
        </p>
      ) : (
        <>
          <Segmented
            label="Export format"
            className="mb-4"
            value={format}
            onChange={setFormat}
            options={[
              { value: "text", label: "Text · group chat" },
              { value: "pdf", label: "PDF · print" },
            ]}
          />

          <label className="mb-4 flex items-center justify-between gap-4 rounded-card bg-surface-2 px-4 py-3">
            <span className="min-w-0">
              <span className="block text-body">Include descriptions</span>
              <span className="block text-footnote text-text-secondary">
                {pdfMode
                  ? withDescriptions
                    ? "Every post carries its brief. Runs to a second page."
                    : "Names and posts only. One page."
                  : withDescriptions
                    ? `Long — ${text.length.toLocaleString()} characters. Useful once a term while brothers learn the posts.`
                    : `Compact — ${text.length} characters.`}
              </span>
            </span>
            <Switch
              checked={withDescriptions}
              onCheckedChange={setWithDescriptions}
              aria-label="Include descriptions"
            />
          </label>

          {pdfMode ? (
            <div className="rounded-card border border-hairline bg-surface-2 p-4">
              <div className="flex items-start gap-3">
                <FileText
                  className="mt-0.5 size-5 shrink-0 text-text-tertiary"
                  aria-hidden
                />
                <div className="min-w-0">
                  <p className="data truncate text-subhead">
                    {rosterPdfFilename(exportInput)}
                  </p>
                  <p className="mt-1 text-footnote text-text-secondary">
                    Letter, portrait. Posts down the page, {shifts.length} shift
                    {shifts.length === 1 ? "" : "s"} across. {filled} of{" "}
                    {required} posts filled — unfilled ones print as a dash.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <pre className="data max-h-[45vh] overflow-auto rounded-card border border-hairline bg-surface-2 p-3 text-footnote whitespace-pre-wrap select-all">
              {text}
            </pre>
          )}
        </>
      )}
    </Sheet>
  );
}
