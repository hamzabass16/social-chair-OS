/*
 * The Manual's "Footprints of Past Social Chairs" table, parsed. Pure, so
 * `npm run check:ideas` runs it bare.
 *
 * Each chair row names the chair, his class and reign; each bolded title in
 * the "Unfinished Projects" cell is one idea. Columns are matched by header
 * text, never position, like the job posts.
 */

export type FootprintIdea = { key: string; title: string; description: string };

export type FootprintChair = {
  /** "Br. First Last", as the table writes it. */
  name: string;
  /** The class as written: a four-digit year, or "2T7". */
  chairClass: string | null;
  /** The academic years served, comma-separated, as the table writes them. */
  reign: string | null;
  /** The ideas still in his Unfinished Projects cell. */
  unfinished: FootprintIdea[];
  /** The Your Unique Footprint cell, as text — the handover draft's other half. */
  footprint: string;
  /** Titled ideas in that cell: where a finished one goes when it leaves Unfinished. */
  finished: FootprintIdea[];
  /** Text in his Unfinished Projects cell that no title claims: shown on the board, never skipped. */
  unreadable: string[];
};

export type FootprintsResult = { ok: true; chairs: FootprintChair[] } | { ok: false; reason: string };

/**
 * The stable key for an idea: a slug of its title. A resync matches on it, so
 * a status set in the app survives every sync of the Manual. A reworded title
 * is a new key — which is why a vanished key is flagged, not dropped.
 */
export function ideaKey(title: string) {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const clean = (text: string) =>
  text
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/\*\*|__/g, "")
    .replace(/\\([[\]()&.\-*_#])/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–•:]+|[\s\-–•]+$/g, "")
    .trim();

/**
 * The ideas in one Unfinished Projects cell. A title is a bolded run ending in
 * a colon or a full stop — "**QR bracelets for every guest:**", "**Decorations
 * Tracker.**" — or a bolded link, which the Setup Photos Repository entry uses.
 */
export function ideasInCell(cell: string): FootprintIdea[] {
  const title = /\*\*\[?\*{0,2}([^*\]]+?)\*{0,2}\]?(?:\([^)]*\))?\*{0,2}:\*\*|\*\*([^*]+?)[:.]\*\*/g;
  const marks: { title: string; start: number; end: number }[] = [];
  let match: RegExpExecArray | null;
  while ((match = title.exec(cell))) {
    marks.push({ title: clean(match[1] ?? match[2]), start: match.index, end: title.lastIndex });
  }
  return marks
    .map((mark, index) => ({
      key: ideaKey(mark.title),
      title: mark.title,
      description: clean(cell.slice(mark.end, index + 1 < marks.length ? marks[index + 1].start : undefined)),
    }))
    .filter((idea) => idea.key !== "");
}

/**
 * What in an Unfinished Projects cell no title claims: text before the first
 * bolded title, or a bolded run with nothing a key can be made from. Shown on
 * the board as "couldn't read this entry", with its text, rather than skipped.
 */
export function unreadableInCell(cell: string): string[] {
  const title = /\*\*\[?\*{0,2}([^*\]]+?)\*{0,2}\]?(?:\([^)]*\))?\*{0,2}:\*\*|\*\*([^*]+?)[:.]\*\*/g;
  const out: string[] = [];
  let first: number | null = null;
  let match: RegExpExecArray | null;
  while ((match = title.exec(cell))) {
    first ??= match.index;
    if (ideaKey(clean(match[1] ?? match[2])) === "") out.push(clean(cell.slice(match.index, title.lastIndex + 80)));
  }
  const lead = clean(cell.slice(0, first ?? cell.length));
  return [...(lead ? [lead] : []), ...out];
}

/** A pipe inside a cell, as Drive's export escapes it, is text, not a column. */
const ESCAPED_PIPE = "\u0000";

function cells(line: string) {
  return line
    .trim()
    .replace(/\\\|/g, ESCAPED_PIPE)
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.replaceAll(ESCAPED_PIPE, "|").trim());
}

export function parseFootprints(markdown: string): FootprintsResult {
  // The table's own lines, up to the first blank line after its header: a
  // table further down is not a row of this one.
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim().startsWith("|") && /social chair/i.test(line) && /unfinished/i.test(line));
  const tableLines: string[] = [];
  if (start >= 0) {
    for (const line of lines.slice(start)) {
      if (line.trim() === "") break;
      if (line.trim().startsWith("|")) tableLines.push(line);
    }
  }
  const rows = tableLines.map(cells);

  const headerAt = rows.findIndex(
    (row) =>
      row.some((cell) => /social chair/i.test(cell)) && row.some((cell) => /unfinished/i.test(cell)),
  );
  if (headerAt < 0) {
    return {
      ok: false,
      reason: "The Manual has no Footprints table with a chair column and an Unfinished Projects column.",
    };
  }
  const header = rows[headerAt].map((cell) => cell.toLowerCase());
  const col = {
    chair: header.findIndex((cell) => /social chair|name/.test(cell)),
    unfinished: header.findIndex((cell) => /unfinished/.test(cell)),
    footprint: header.findIndex((cell) => /footprint/.test(cell)),
  };

  const chairs: FootprintChair[] = [];
  const body = rows.slice(headerAt + 1);
  for (const [index, row] of body.entries()) {
    if (row.every((cell) => /^:?-*:?$/.test(cell))) continue;
    /*
     * A row with the wrong number of cells is a bare `|` typed inside a cell,
     * which shifts every cell after it. Read on, and that chair and every chair
     * below him vanish, as if the chain ended there. So the whole table is
     * refused, with the row named: the board keeps its last state and says so.
     * Only a blank line ends the table, so another table cannot be mistaken
     * for a broken row.
     */
    if (row.length !== header.length) {
      const named = clean((row[col.chair] ?? "").replace(/[*_]/g, "")) || `row ${index + 1}`;
      return {
        ok: false,
        reason: `The Footprints table could not be read: the row for ${named} has ${row.length} cells where the header has ${header.length}. A "|" typed inside a cell splits it; write it another way in the Manual. The board keeps its last state until then.`,
      };
    }
    const who = clean(row[col.chair].replace(/[*_]/g, ""));
    if (!who) continue;
    const parts = who.split(",").map((part) => part.trim()).filter(Boolean);
    // A graduating class: a four-digit year, or the form some schools use ("2T7").
    const classIndex = parts.findIndex((part) => /^(\d{4}|\dT\d)$/i.test(part));
    chairs.push({
      name: parts[0],
      chairClass: classIndex >= 0 ? parts[classIndex].toUpperCase() : null,
      reign: parts.filter((_, index) => index > 0 && index !== classIndex).join(", ") || null,
      unfinished: ideasInCell(row[col.unfinished] ?? ""),
      footprint: col.footprint >= 0 ? clean(row[col.footprint] ?? "") : "",
      finished: col.footprint >= 0 ? ideasInCell(row[col.footprint] ?? "") : [],
      unreadable: unreadableInCell(row[col.unfinished] ?? ""),
    });
  }
  return { ok: true, chairs };
}
