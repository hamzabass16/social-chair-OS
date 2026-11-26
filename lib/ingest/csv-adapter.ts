import {
  cell,
  findColumn,
  normalizeHeader,
  parseNumber,
  readCsvTable,
  type CsvTable,
} from "@/lib/ingest/csv";
import {
  screenColumn,
  type GuestSourceAdapter,
  type IngestIssue,
  type ParsedGuest,
  type ParseResult,
} from "@/lib/ingest/types";
import { fromHouseWallClock } from "@/lib/timeline";

/**
 * The Google Forms response sheet, as four years of chairs have actually left it.
 *
 * Every column below is named more than one way across the historical exports,
 * so each is looked up by a list of aliases rather than a string. Nothing here is
 * hypothetical: each alias appears in a file in context/guestlists.
 */
const FIELDS = {
  timestamp: ["Timestamp", "Submitted at", "Date"],
  firstName: ["First name", "First Name", "Given name"],
  lastName: ["Last name", "Last Name", "Surname"],
  // "Email Address" is present in every export and empty in every export — the
  // form never collected it. The university email is the real one.
  email: ["University email", "Email", "Email Address"],
  guys: ["Total number of guys", "Guys", "# of Guys"],
  girls: ["Total number of girls", "Girls", "# of Girls"],
  // One of these two is filled and the other is blank, and which is which
  // changes between events. Both are read; the filled one wins.
  invitedBy: ["Invited By", "Who invited you", "Inviter"],
  price: ["Total Ticket Price", "Ticket Price", "Price"],
  discountedPrice: ["Discounted Price", "Discount"],
  approvalType: ["Approval Type", "Approval"],
  manualApproval: ["Manual Approval"],
} as const;

/**
 * The A/M/R column, written by the previous system's e-transfer matcher.
 *
 * `A` matched automatically. `M` meant the money arrived but the amount did not
 * match the tariff and a human decided — nearly always a group discount agreed
 * in DMs or at the door. What `R` meant was never recorded; it is read as not
 * approved, in every import, so every event counts the same way (one year's
 * summary sheet had counted it as approved). Blank means the row was never
 * processed, which at the worst of the backlog was most of them.
 */
function readApproval(code: string): Pick<
  ParsedGuest,
  "status" | "approvalMethod" | "paymentConfirmed"
> | null {
  switch (code.trim().toUpperCase()) {
    case "":
      return { status: "PENDING", approvalMethod: null, paymentConfirmed: false };
    case "A":
      return { status: "APPROVED", approvalMethod: "AUTO", paymentConfirmed: true };
    case "M":
      return {
        status: "APPROVED",
        approvalMethod: "MANUAL",
        paymentConfirmed: true,
      };
    case "R":
      return {
        status: "REJECTED",
        approvalMethod: null,
        paymentConfirmed: false,
      };
    default:
      return null;
  }
}

export type CsvInput = { filename: string; text: string };

export const csvGuestAdapter: GuestSourceAdapter<CsvInput> = {
  source: "CSV",
  label: "CSV file",
  async parse({ filename, text }) {
    return parseGuestCsv(filename, text);
  },
};

export function parseGuestCsv(filename: string, text: string): ParseResult {
  const table = readCsvTable(text);
  const issues: IngestIssue[] = [];

  if (table.rows.length === 0) {
    return {
      source: "CSV",
      label: filename,
      guests: [],
      issues: [{ level: "error", message: "The file has no rows under its header." }],
      unmappedColumns: [],
      droppedColumns: [],
    };
  }

  const at = Object.fromEntries(
    Object.entries(FIELDS).map(([key, aliases]) => [
      key,
      findColumn(table, [...aliases]),
    ]),
  ) as Record<keyof typeof FIELDS, number>;

  // Both inviter spellings, because a file can carry the header for one and the
  // data for the other.
  const inviterColumns = ["Invited By", "Who invited you", "Inviter"]
    .map((alias) => table.columns.get(normalizeHeader(alias)))
    .filter((index): index is number => index !== undefined);

  /*
   * Either one missing is an error, not just both.
   *
   * This was `&&` for weeks. With one column missing, `cell(row, -1)` returns
   * "" for every row, `parseNumber` returns null, and `?? 0` below turns that
   * into a headcount of zero — no issue, no warning, nothing in the report. A
   * renamed "Total number of girls" would have zeroed every girl in the file
   * behind a clean import, which is the girl-to-guy ratio, the approval maths,
   * and five percent of every brother's roster score.
   *
   * Named individually because "one of them is missing" is exactly the case
   * that used to be silent, and the fix is to rename one header.
   */
  const missingHeadcountColumns = [
    at.guys < 0 ? "“Total number of guys”" : null,
    at.girls < 0 ? "“Total number of girls”" : null,
  ].filter((name): name is string => name !== null);

  if (missingHeadcountColumns.length > 0) {
    issues.push({
      level: "error",
      message:
        missingHeadcountColumns.length === 2
          ? "No headcount columns. Expected “Total number of guys” and “Total number of girls”."
          : `Missing the ${missingHeadcountColumns[0]} column. Every row would import as zero on that side, so the headcount and the ratio would both be wrong.`,
    });
  }

  const { droppedColumns, mappedIndexes, unmappedColumns } = screenColumns(
    table,
    at,
    inviterColumns,
  );

  const guests: ParsedGuest[] = [];
  const unknownApproval = new Map<string, number>();
  let missingHeadcount = 0;
  let testRows = 0;

  table.rows.forEach((row, index) => {
    const line = index + 2; // 1-based, header is line 1.

    const guys = Math.max(0, Math.round(parseNumber(cell(row, at.guys)) ?? 0));
    const girls = Math.max(0, Math.round(parseNumber(cell(row, at.girls)) ?? 0));

    const code = cell(row, at.approvalType);
    const approval = readApproval(code);
    if (!approval) {
      unknownApproval.set(code, (unknownApproval.get(code) ?? 0) + 1);
      issues.push({
        level: "warning",
        message: `Unreadable approval code “${code}” — imported as pending.`,
        line,
      });
    }

    const firstName = cell(row, at.firstName) || null;
    const lastName = cell(row, at.lastName) || null;
    const email = cell(row, at.email) || null;

    if (guys + girls === 0) missingHeadcount++;
    if (looksLikeTestRow(firstName, lastName, email)) testRows++;

    const invitedBy =
      inviterColumns.map((column) => cell(row, column)).find(Boolean) ?? null;

    const submittedPrice = parseNumber(cell(row, at.price));
    const discounted = parseNumber(cell(row, at.discountedPrice));
    const manualNote = cell(row, at.manualApproval);
    const submittedAt = parseTimestamp(cell(row, at.timestamp));

    guests.push({
      sourceId: makeSourceId(cell(row, at.timestamp), email, line),
      firstName,
      lastName,
      email,
      guys,
      girls,
      invitedBy,
      submittedPrice,
      // What was actually agreed, where the sheet recorded it. Historically only
      // a couple of rows per event carry this; the rest is unknown, not zero.
      amountPaid: discounted,
      submittedAt,
      rawPayload: buildRawPayload(table, row, mappedIndexes),
      ...(approval ?? {
        status: "PENDING" as const,
        approvalMethod: null,
        paymentConfirmed: false,
      }),
      manualReason:
        approval?.approvalMethod === "MANUAL"
          ? describeManualApproval(manualNote, submittedPrice, discounted)
          : null,
    });
  });

  if (missingHeadcount > 0) {
    issues.push({
      level: "note",
      message: `${missingHeadcount} row${missingHeadcount === 1 ? "" : "s"} list nobody attending. Imported, and they count for nothing.`,
      count: missingHeadcount,
    });
  }
  if (testRows > 0) {
    issues.push({
      level: "note",
      message: `${testRows} row${testRows === 1 ? " looks" : "s look"} like a test submission. Imported rather than dropped — check before approving.`,
      count: testRows,
    });
  }

  return {
    source: "CSV",
    label: filename,
    guests,
    issues,
    unmappedColumns,
    droppedColumns,
  };
}

/* ── Helpers ─────────────────────────────────────────────────────────────── */

function screenColumns(
  table: CsvTable,
  at: Record<string, number>,
  inviterColumns: number[],
) {
  const mappedIndexes = new Set<number>([
    ...Object.values(at).filter((index) => index >= 0),
    ...inviterColumns,
  ]);

  const droppedColumns: { column: string; reason: string }[] = [];
  const unmappedColumns: string[] = [];

  table.headers.forEach((header, index) => {
    const forbidden = screenColumn(header);
    if (forbidden) {
      droppedColumns.push({ column: header, reason: forbidden.reason });
      // Mark it mapped so buildRawPayload will not keep it either.
      mappedIndexes.add(index);
      return;
    }
    if (!mappedIndexes.has(index) && header.trim() !== "") {
      unmappedColumns.push(header);
    }
  });

  return { droppedColumns, mappedIndexes, unmappedColumns };
}

/**
 * Keeps the columns nothing was mapped to, so a parsing mistake is recoverable
 * without going back for the file. Mapped columns are already stored as real
 * fields, and forbidden ones are already gone.
 */
function buildRawPayload(
  table: CsvTable,
  row: string[],
  mappedIndexes: Set<number>,
) {
  const payload: Record<string, string> = {};
  table.headers.forEach((header, index) => {
    if (mappedIndexes.has(index)) return;
    const value = cell(row, index);
    if (value) payload[header] = value;
  });
  return payload;
}

/**
 * Google's export writes "YYYY-MM-DD hh:mm:ss.ffffff", which is neither ISO nor
 * anything `new Date()` reads the same way twice. It carries no zone; the form
 * ran at the house, so it is read as a house wall clock — not the importing
 * machine's, which stored the same file as different instants on Vercel, in
 * Athens, and on a Mac.
 */
function parseTimestamp(value: string): Date | null {
  if (!value) return null;
  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/,
  );
  if (match) {
    const [, year, month, day, hour, minute, second] = match.map(Number);
    return fromHouseWallClock(year, month, day, hour, minute, second);
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * A Forms export has no id column, so identity is the submission instant plus
 * the email — unique in every historical file. The line number is the last
 * resort for a row with neither, which keeps re-import idempotent only while the
 * file is unchanged; that is honest, and better than minting a new row each time.
 */
function makeSourceId(timestamp: string, email: string | null, line: number) {
  const stamp = timestamp.trim();
  const address = (email ?? "").trim().toLowerCase();
  if (stamp && address) return `${stamp}|${address}`;
  if (stamp) return `${stamp}|#${line}`;
  if (address) return `${address}|#${line}`;
  return null;
}

function describeManualApproval(
  note: string,
  submitted: number | null,
  discounted: number | null,
) {
  if (
    discounted !== null &&
    submitted !== null &&
    discounted !== submitted
  ) {
    return `Discounted from $${submitted} to $${discounted}`;
  }
  return note || "Approved by hand — reason not recorded";
}

const TEST_NAMES = new Set(["test", "trial", "asdf", "aaa", "x"]);

function looksLikeTestRow(
  firstName: string | null,
  lastName: string | null,
  email: string | null,
) {
  const first = (firstName ?? "").trim().toLowerCase();
  const last = (lastName ?? "").trim().toLowerCase();
  if (TEST_NAMES.has(first) && TEST_NAMES.has(last)) return true;
  return (email ?? "").trim().toLowerCase().startsWith("test@");
}
