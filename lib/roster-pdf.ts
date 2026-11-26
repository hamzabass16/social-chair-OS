import { CHAPTER_NAME_ASCII } from "@/lib/chapter";
import { format, parseISO } from "date-fns";

import { postCountNote, riskCallLines, type ExportInput, type ExportPost } from "@/lib/roster-export";

/**
 * The roster as a printable table.
 *
 * The Messenger export and this one answer different questions. Messenger is
 * "what am I doing tonight", read on a phone, and it has to survive an app that
 * strips every kind of formatting. This is "what is everyone doing tonight",
 * printed and taped up by the door, or opened on a laptop at the pre-party
 * meeting. A table is the right shape for the second and the wrong shape for the
 * first, which is why both exist rather than one replacing the other.
 *
 * jsPDF is imported dynamically so the ~350 KB of it stays out of the roster
 * page's bundle and is only fetched when someone actually asks for a PDF.
 *
 * Paper, not screen: the app is dark-first, a printout is not. Ink is graphite
 * on white and the green is a hairline accent on the area rules, never a fill —
 * a page that arrives at a printer as a solid dark rectangle is a page nobody
 * prints twice.
 */

export const INK = { r: 26, g: 26, b: 28 };
export const MUTED = { r: 110, g: 110, b: 116 };
export const ACCENT = { r: 30, g: 91, b: 62 }; // #1E5B3E
export const RULE = { r: 224, g: 224, b: 228 };
const BAND = { r: 246, g: 246, b: 243 }; // vellum

export type RosterPdfInput = ExportInput & {
  /** Rendered onto the page so a printout says how complete it was. */
  filled: number;
  required: number;
};

/** `roster-halloween-2025-10-24.pdf` — sorts by event, obvious in a Downloads folder. */
export function rosterPdfFilename(input: {
  eventName: string;
  eventDate: string;
}) {
  const slug = input.eventName
    .toLowerCase()
    .normalize("NFD")
    // Strip combining marks so "Après Midi" slugs to "apres-midi", not "apr-s-midi".
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `roster-${slug || "event"}-${input.eventDate}.pdf`;
}

export async function buildRosterPdf(input: RosterPdfInput): Promise<Blob> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({ unit: "pt", format: "letter", orientation: "portrait" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 44;

  const date = format(parseISO(input.eventDate), "EEEE d MMMM yyyy");

  /* ── Masthead ──────────────────────────────────────────────────────────── */

  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(INK.r, INK.g, INK.b);
  doc.text(input.eventName.toUpperCase(), margin, 62);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(MUTED.r, MUTED.g, MUTED.b);
  doc.text(date, margin, 78);
  doc.text(
    `${input.filled}/${input.required} posts filled`,
    pageWidth - margin,
    78,
    { align: "right" },
  );
  doc.setFontSize(9);
  // Plain Latin letters rather than Greek: jsPDF's built-in Helvetica is WinAnsi-only
  // and renders Greek capitals as mojibake. Embedding a Greek-capable TTF would
  // cost more in the bundle than the three letters are worth on a printout.
  doc.text(`${CHAPTER_NAME_ASCII} · Job roster`, pageWidth - margin, 62, {
    align: "right",
  });

  doc.setDrawColor(ACCENT.r, ACCENT.g, ACCENT.b);
  doc.setLineWidth(1.2);
  doc.line(margin, 88, pageWidth - margin, 88);

  /* ── Body ──────────────────────────────────────────────────────────────── */

  type Row = {
    kind: "area" | "post";
    cells: string[];
    description?: string | null;
  };

  const rows: Row[] = [];
  let area = "";
  for (const post of input.posts) {
    if (post.area !== area) {
      area = post.area;
      rows.push({ kind: "area", cells: [area.toUpperCase()] });
    }
    rows.push({
      kind: "post",
      cells: [postLabel(post), ...post.byShift.map(namesCell)],
      description: input.withDescriptions ? post.description : null,
    });
  }

  const body: string[][] = [];
  const areaRowIndexes = new Set<number>();
  const descriptionRowIndexes = new Set<number>();

  for (const row of rows) {
    if (row.kind === "area") {
      areaRowIndexes.add(body.length);
      body.push([row.cells[0], ...input.shiftLabels.map(() => "")]);
      continue;
    }
    body.push(row.cells);
    if (row.description) {
      descriptionRowIndexes.add(body.length);
      body.push([row.description, ...input.shiftLabels.map(() => "")]);
    }
  }

  // Historical events carry no post snapshot, so this really happens. An empty
  // table with a lone "Post" header and nothing under it tells the reader
  // nothing; a sentence tells them where the posts went.
  if (input.posts.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(MUTED.r, MUTED.g, MUTED.b);
    doc.text(
      "This event has no job posts, so there is no roster to print.",
      margin,
      124,
    );
    drawFooters(doc, input, pageWidth);
    return doc.output("blob");
  }

  const shiftColumnWidth = 150;
  autoTable(doc, {
    startY: 100,
    margin: { left: margin, right: margin, bottom: 58 },
    // Times belong in the column head. Stating them again above the table only
    // gave the reader two places to look for the same fact.
    head: [
      [
        "Post",
        ...input.shiftLabels.map(
          (label, index) => `${label} · ${input.shiftTimes[index]}`,
        ),
      ],
    ],
    body,
    theme: "plain",
    // Never split a cell across a page: a post description cut mid-sentence at
    // a page boundary is the one thing a printed roster cannot recover from.
    rowPageBreak: "avoid",
    styles: {
      font: "helvetica",
      fontSize: 9.5,
      cellPadding: { top: 5, bottom: 5, left: 6, right: 6 },
      textColor: [INK.r, INK.g, INK.b],
      lineColor: [RULE.r, RULE.g, RULE.b],
      lineWidth: { bottom: 0.5 },
      overflow: "linebreak",
      valign: "top",
    },
    headStyles: {
      fontStyle: "bold",
      fontSize: 8,
      textColor: [MUTED.r, MUTED.g, MUTED.b],
      lineWidth: { bottom: 1 },
      lineColor: [INK.r, INK.g, INK.b],
    },
    columnStyles: Object.fromEntries(
      input.shiftLabels.map((_, index) => [
        index + 1,
        { cellWidth: shiftColumnWidth },
      ]),
    ),
    didParseCell: (data) => {
      if (data.section !== "body") return;
      const index = data.row.index;

      if (areaRowIndexes.has(index)) {
        data.cell.styles.fontStyle = "bold";
        data.cell.styles.fontSize = 8;
        data.cell.styles.textColor = [ACCENT.r, ACCENT.g, ACCENT.b];
        data.cell.styles.fillColor = [BAND.r, BAND.g, BAND.b];
        data.cell.styles.cellPadding = {
          top: 7,
          bottom: 5,
          left: 6,
          right: 6,
        };
        data.cell.styles.lineWidth = { bottom: 0 };
        return;
      }

      if (descriptionRowIndexes.has(index)) {
        data.cell.styles.fontSize = 8;
        data.cell.styles.textColor = [MUTED.r, MUTED.g, MUTED.b];
        data.cell.styles.cellPadding = { top: 0, bottom: 6, left: 6, right: 6 };
        data.cell.styles.lineWidth = { bottom: 0.5 };
        return;
      }

      // An unfilled cell is the thing the chair is scanning for. Grey em-dash
      // rather than red: this is a working document, not an alarm.
      if (data.column.index > 0 && data.cell.text.join("") === "—") {
        data.cell.styles.textColor = [MUTED.r, MUTED.g, MUTED.b];
      }
    },
    // An area heading spans the full width; autoTable has no rowspan, so the
    // trailing shift cells are blanked and the first cell is drawn over them.
    willDrawCell: (data) => {
      if (
        data.section === "body" &&
        areaRowIndexes.has(data.row.index) &&
        data.column.index > 0
      ) {
        data.cell.styles.fillColor = [BAND.r, BAND.g, BAND.b];
      }
    },
  });

  drawRiskCalls(doc, input, pageWidth);
  drawFooters(doc, input, pageWidth);

  return doc.output("blob");
}

/**
 * The three calls under the table, as in the text export. Cover Cover Cover
 * carries its guests-may-leave line through `riskCallLines`.
 */
function drawRiskCalls(
  doc: import("jspdf").jsPDF,
  input: RosterPdfInput,
  pageWidth: number,
) {
  if (input.riskCalls.length === 0) return;
  const margin = 44;
  const pageHeight = doc.internal.pageSize.getHeight();
  const width = pageWidth - margin * 2;
  const lines = riskCallLines(input.riskCalls).map((line) => doc.splitTextToSize(line, width) as string[]);
  const height = 16 + lines.reduce((sum, wrapped) => sum + wrapped.length * 11 + 4, 0);

  const tableEnd = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 100;
  let y = tableEnd + 20;
  if (y + height > pageHeight - 56) {
    doc.addPage();
    y = 56;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(ACCENT.r, ACCENT.g, ACCENT.b);
  doc.text("RISK CALLS", margin, y);
  y += 14;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(INK.r, INK.g, INK.b);
  for (const wrapped of lines) {
    doc.text(wrapped, margin, y);
    y += wrapped.length * 11 + 4;
  }
}

/** The meeting time and page numbers, on every page including a short one. */
function drawFooters(
  doc: import("jspdf").jsPDF,
  input: RosterPdfInput,
  pageWidth: number,
) {
  const margin = 44;
  const meeting =
    input.eventType === "PARTY"
      ? "Pre-party meeting 9:00 PM. Br. Risk speaks first."
      : "Pre-party meeting 2:45 PM. Br. Risk speaks first.";

  const pageCount = doc.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page);
    doc.setDrawColor(RULE.r, RULE.g, RULE.b);
    doc.setLineWidth(0.5);
    doc.line(margin, pageHeight - 42, pageWidth - margin, pageHeight - 42);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(INK.r, INK.g, INK.b);
    doc.text(meeting, margin, pageHeight - 28);

    doc.setFont("helvetica", "normal");
    doc.setTextColor(MUTED.r, MUTED.g, MUTED.b);
    doc.text(
      pageCount > 1 ? `${page} of ${pageCount}` : "",
      pageWidth - margin,
      pageHeight - 28,
      { align: "right" },
    );
  }
}

function postLabel(post: ExportPost) {
  const note = postCountNote(post);
  return note ? `${post.name}  (${note})` : post.name;
}

function namesCell(names: string[]) {
  return names.length > 0 ? names.join("\n") : "—";
}
