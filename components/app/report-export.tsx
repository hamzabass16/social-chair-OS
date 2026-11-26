"use client";

import { ExternalLink, FileDown } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { equipmentReport, type ReportInput } from "@/lib/equipment-report";
import { buildEquipmentReportPdf, type ReportThumb } from "@/lib/equipment-report-pdf";
import { photoUrl } from "@/lib/photo-bytes";
import { haptic } from "@/lib/utils";

/**
 * The equipment and stock report, for anyone signed in: the offline copy the
 * chair uploads to the reports folder after every party. Stamped when it is
 * made, with who made it. The app cannot write to Drive, so once the file is
 * downloaded the page says where it goes, with the folder's link.
 */
/** Each photo's thumbnail as a data URL with its size. A thumbnail that fails to load is left out, not fatal. */
async function loadThumbs(ids: string[]) {
  const thumbs: Record<string, ReportThumb> = {};
  await Promise.all(
    ids.map(async (id) => {
      try {
        const blob = await (await fetch(photoUrl(id, "thumb"))).blob();
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
        const bitmap = await createImageBitmap(blob);
        thumbs[id] = { data, width: bitmap.width, height: bitmap.height };
        bitmap.close();
      } catch (thrown) {
        console.error("Report thumbnail failed", id, thrown);
      }
    }),
  );
  return thumbs;
}

export function ReportExport({
  data,
  generatedBy,
  folderUrl,
}: {
  data: Omit<ReportInput, "generatedAt" | "generatedBy">;
  generatedBy: string;
  /** The Equipment & Stock Reports folder, from Settings → Documents; null until set. */
  folderUrl: string | null;
}) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState<string | null>(null);

  async function download() {
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      const report = equipmentReport({ ...data, generatedAt: new Date().toISOString(), generatedBy });
      const thumbs = await loadThumbs(report.equipment.photos.filter((id): id is string => id !== null));
      const url = URL.createObjectURL(await buildEquipmentReportPdf(report, thumbs));
      const link = document.createElement("a");
      link.href = url;
      link.download = report.filename;
      link.click();
      // Revoking immediately can cancel the download in Safari.
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      haptic();
      setSaved(report.filename);
    } catch (thrown) {
      console.error("Equipment report PDF failed", thrown);
      setError("The report could not be made. Try again; if it fails twice, reload the page.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <Button variant="secondary" onClick={download} loading={busy}>
        <FileDown className="size-4" aria-hidden />
        Export report
      </Button>
      {error ? <p className="mt-2 text-footnote text-danger">{error}</p> : null}
      {saved ? (
        <div role="status" className="mt-3 max-w-xl rounded-card bg-surface px-4 py-3">
          <p className="text-subhead">Save this to the reports folder.</p>
          <p className="mt-1 text-footnote text-text-secondary">
            Downloaded as <span className="data">{saved}</span>. The app cannot write to Drive: upload it to the Equipment &amp; Stock Reports folder yourself. It is the Manual&apos;s offline copy.
          </p>
          {folderUrl ? (
            <a href={folderUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-11 items-center gap-1 text-subhead text-accent-text hover:underline">
              Open the reports folder <ExternalLink className="size-4" aria-hidden />
            </a>
          ) : (
            <Link href="/more/documents" className="mt-1 inline-flex min-h-11 items-center text-subhead text-accent-text hover:underline">
              Set the reports folder in Settings → Documents
            </Link>
          )}
        </div>
      ) : null}
    </div>
  );
}
