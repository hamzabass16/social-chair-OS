import { CHAPTER_NAME_ASCII } from "@/lib/chapter";
import type { EquipmentReport } from "@/lib/equipment-report";
import { pdfSafe } from "@/lib/plan-pdf";
import { ACCENT, INK, MUTED, RULE } from "@/lib/roster-pdf";

/**
 * The equipment and stock report as a printable page, built in the browser
 * like the roster and plan PDFs, from `equipmentReport` so the two cannot
 * disagree. Paper, not screen: graphite on white, the green a hairline. Text
 * goes through `pdfSafe`, as on the plan: Helvetica is WinAnsi-only.
 */
/** A thumbnail ready for the page: a JPEG data URL and its size. */
export type ReportThumb = { data: string; width: number; height: number };

/** Thumbnails are drawn this big, in points: small enough for a list, clear enough to recognise. */
const THUMB = 40;

export async function buildEquipmentReportPdf(report: EquipmentReport, thumbs: Record<string, ReportThumb> = {}): Promise<Blob> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ unit: "pt", format: "letter", orientation: "portrait" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const width = pageWidth - margin * 2;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(INK.r, INK.g, INK.b);
  doc.text(pdfSafe(report.title), margin, 62);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(MUTED.r, MUTED.g, MUTED.b);
  doc.text(pdfSafe(CHAPTER_NAME_ASCII), pageWidth - margin, 62, { align: "right" });
  doc.setFontSize(10);
  doc.text(pdfSafe(report.stamp), margin, 78);
  doc.setDrawColor(ACCENT.r, ACCENT.g, ACCENT.b);
  doc.setLineWidth(1.2);
  doc.line(margin, 88, pageWidth - margin, 88);

  let y = 110;
  const heading = (label: string) => {
    if (y + 40 > pageHeight - margin) {
      doc.addPage();
      y = margin + 10;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(ACCENT.r, ACCENT.g, ACCENT.b);
    doc.text(pdfSafe(label.toUpperCase()), margin, y);
    y += 8;
  };

  // What needs attention comes first: the reason anyone opens this.
  heading("Needs attention");
  y += 8;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(INK.r, INK.g, INK.b);
  const flags = report.flags.length ? report.flags.map((flag) => `•  ${flag}`) : ["Nothing broken, lost, or short of a two-floor party."];
  for (const flag of flags) {
    for (const line of doc.splitTextToSize(pdfSafe(flag), width) as string[]) {
      if (y + 14 > pageHeight - margin) {
        doc.addPage();
        y = margin + 10;
      }
      doc.text(line, margin, y);
      y += 14;
    }
  }
  y += 14;

  const table = (label: string, section: { head: string[]; rows: string[][]; photos?: (string | null)[] }, empty: string) => {
    heading(label);
    // A photo column only where some row has a photo: the offline copy shows what each thing looks like.
    const photos = section.photos && section.photos.some((id) => id && thumbs[id]) ? section.photos : null;
    const head = photos ? ["Photo", ...section.head] : section.head;
    const rows = photos ? section.rows.map((row) => ["", ...row]) : section.rows;
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: margin },
      head: [head.map(pdfSafe)],
      body: rows.length ? rows.map((row) => row.map(pdfSafe)) : [[pdfSafe(empty), ...head.slice(1).map(() => "")]],
      columnStyles: photos ? { 0: { cellWidth: THUMB + 8 } } : {},
      // Only a row with a photo is tall enough for one.
      didParseCell: (data) => {
        const id = photos && data.section === "body" ? photos[data.row.index] : null;
        if (id && thumbs[id]) data.cell.styles.minCellHeight = THUMB + 8;
      },
      didDrawCell: (data) => {
        if (!photos || data.section !== "body" || data.column.index !== 0) return;
        const id = photos[data.row.index];
        const thumb = id ? thumbs[id] : undefined;
        if (!thumb) return;
        const scale = Math.min(THUMB / thumb.width, THUMB / thumb.height);
        const w = thumb.width * scale;
        const h = thumb.height * scale;
        doc.addImage(thumb.data, "JPEG", data.cell.x + 4 + (THUMB - w) / 2, data.cell.y + 4 + (THUMB - h) / 2, w, h);
      },
      theme: "plain",
      rowPageBreak: "avoid",
      styles: {
        font: "helvetica",
        fontSize: 9.5,
        cellPadding: { top: 4, bottom: 4, left: 6, right: 6 },
        textColor: [INK.r, INK.g, INK.b],
        lineColor: [RULE.r, RULE.g, RULE.b],
        lineWidth: { bottom: 0.5 },
        overflow: "linebreak",
        valign: "top",
      },
      headStyles: { fontStyle: "bold", fontSize: 8, textColor: [MUTED.r, MUTED.g, MUTED.b], lineWidth: { bottom: 1 }, lineColor: [INK.r, INK.g, INK.b] },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 26;
  };

  table("Stock", report.stock, "Nothing tracked.");
  table("Equipment and decorations", report.equipment, "Nothing recorded.");
  table("the rental shop, by scale", report.rentals, "Nothing on the list.");

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(MUTED.r, MUTED.g, MUTED.b);
    doc.text(pdfSafe(report.stamp), margin, pageHeight - 28);
    doc.text(`${page} / ${pages}`, pageWidth - margin, pageHeight - 28, { align: "right" });
  }
  return doc.output("blob");
}
