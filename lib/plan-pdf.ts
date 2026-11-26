import { CHAPTER_NAME_ASCII } from "@/lib/chapter";
import { ACCENT, INK, MUTED } from "@/lib/roster-pdf";
import { planSectionsAsText, type PlanExportInput } from "@/lib/plan-export";

/*
 * jsPDF's built-in Helvetica is WinAnsi (cp1252) only: anything outside it
 * prints as garbage. The plan is typed by the chair, so the characters this
 * app writes everywhere — the Manual's minus in T−14, arrows, the chapter — are mapped
 * to their nearest cp1252 form, accents are kept where cp1252 has them, and
 * anything else becomes "?" rather than a wrong glyph.
 */
const CP1252_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
/** Greek capitals as chapters write them in Latin letters: ΣΧ is "SChi", ΑΒΓ is "ABG". */
const GREEK: Record<string, string> = {
  Α: "A", Β: "B", Γ: "G", Δ: "D", Ε: "E", Ζ: "Z", Η: "E", Θ: "Th", Ι: "I", Κ: "K", Λ: "L", Μ: "M",
  Ν: "N", Ξ: "X", Ο: "O", Π: "P", Ρ: "R", Σ: "S", Τ: "T", Υ: "U", Φ: "Phi", Χ: "Chi", Ψ: "Psi", Ω: "O",
};
const GREEK_LOWER = Object.fromEntries(
  Object.entries(GREEK).map(([upper, latin]) => [upper.toLowerCase(), latin.toLowerCase()]),
);
const NEAREST: Record<string, string> = {
  "−": "-", "→": "->", "←": "<-", "≈": "~", "≤": "<=", "≥": ">=", "×": "x",
  ...GREEK,
  ...GREEK_LOWER,
  ς: "s",
};
export function pdfSafe(text: string) {
  return [...text]
    .map((ch) => {
      if (NEAREST[ch]) return NEAREST[ch];
      const code = ch.codePointAt(0)!;
      if ((code < 0x80 || code >= 0xa0) && code <= 0xff) return ch;
      if (CP1252_EXTRA.has(ch)) return ch;
      const plain = ch.normalize("NFKD").replace(/[̀-ͯ]/g, "");
      return plain && [...plain].every((c) => c.codePointAt(0)! <= 0xff) ? plain : "?";
    })
    .join("");
}

/**
 * The plan as a PDF for exec: the same blocks as the Messenger text, set as a
 * document. Built in the browser like the roster PDF, from the text export so
 * the two cannot disagree. Helvetica is WinAnsi-only, so the chapter is
 * spelled out rather than written in Greek, as on the roster.
 */
export async function buildPlanPdf(input: PlanExportInput): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "letter", orientation: "portrait" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 54;
  const width = pageWidth - margin * 2;
  let y = 70;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(INK.r, INK.g, INK.b);
  doc.text(pdfSafe(`Social plan ${input.termLabel}`), margin, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(MUTED.r, MUTED.g, MUTED.b);
  doc.text(pdfSafe(CHAPTER_NAME_ASCII), pageWidth - margin, y, { align: "right" });
  if (input.chair) doc.text(pdfSafe(`Br. ${input.chair}`), pageWidth - margin, y + 13, { align: "right" });
  y += 16;
  doc.setDrawColor(ACCENT.r, ACCENT.g, ACCENT.b);
  doc.setLineWidth(1.2);
  doc.line(margin, y, pageWidth - margin, y);
  y += 26;

  const room = (needed: number) => {
    if (y + needed > pageHeight - margin) {
      doc.addPage();
      y = margin + 10;
    }
  };

  for (const block of planSectionsAsText(input)) {
    room(40);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(ACCENT.r, ACCENT.g, ACCENT.b);
    doc.text(pdfSafe(block.title.toUpperCase()), margin, y);
    y += 15;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10.5);
    doc.setTextColor(INK.r, INK.g, INK.b);
    for (const paragraph of block.body.split("\n")) {
      const lines = doc.splitTextToSize(pdfSafe(paragraph) || " ", width) as string[];
      for (const line of lines) {
        room(14);
        doc.text(line, margin, y);
        y += 14;
      }
    }
    y += 12;
  }
  return doc.output("blob");
}
