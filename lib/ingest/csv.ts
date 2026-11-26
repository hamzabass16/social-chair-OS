/**
 * A CSV reader, RFC 4180 as far as spreadsheets actually observe it.
 *
 * Written rather than installed because the requirement is small and fixed —
 * quoted fields, doubled quotes, embedded newlines, CRLF, a BOM — and a
 * dependency here would be carried for the life of the app to save forty lines.
 * The guest lists it has to survive are Google Forms exports: trailing empty
 * columns, a stray "Column 1", headers that differ between events, and at least
 * one header with a trailing space.
 */

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  const input = text.replace(/^\uFEFF/, "");

  for (let index = 0; index < input.length; index++) {
    const char = input[index];

    if (quoted) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index++;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else if (char !== "\r") {
      field += char;
    }
  }

  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  // A spreadsheet export routinely ends with a few thousand empty rows.
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
}

/**
 * Headers are matched on shape, not on text.
 *
 * The four historical exports do not agree with each other: one says
 * "Who invited you?" and leaves it blank, the next says "Invited By: " — with a
 * trailing space — and fills that instead. Comparing raw strings finds neither.
 */
export function normalizeHeader(header: string) {
  return header
    .trim()
    .toLowerCase()
    .replace(/[:?*]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export type CsvTable = {
  headers: string[];
  /** Normalized header → column index. First match wins on duplicates. */
  columns: Map<string, number>;
  rows: string[][];
};

export function readCsvTable(text: string): CsvTable {
  const raw = parseCsv(text);
  if (raw.length === 0) return { headers: [], columns: new Map(), rows: [] };

  const headers = raw[0].map((header) => header.trim());
  const columns = new Map<string, number>();
  headers.forEach((header, index) => {
    const key = normalizeHeader(header);
    if (key && !columns.has(key)) columns.set(key, index);
  });

  return { headers, columns, rows: raw.slice(1) };
}

/** First header in `candidates` that the file actually has, else -1. */
export function findColumn(table: CsvTable, candidates: string[]) {
  for (const candidate of candidates) {
    const index = table.columns.get(normalizeHeader(candidate));
    if (index !== undefined) return index;
  }
  return -1;
}

export function cell(row: string[], index: number) {
  if (index < 0) return "";
  return (row[index] ?? "").trim();
}

/** "$1,250.00" and "15.0" both mean the same thing to a spreadsheet. */
export function parseNumber(value: string): number | null {
  if (!value) return null;
  const cleaned = value.replace(/[$,\s]/g, "");
  if (cleaned === "") return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}
