import type {
  ApprovalMethod,
  GuestSource,
  GuestStatus,
} from "@/lib/db/schema";

/**
 * Guest data arrives from more than one place, and the app never assumes which.
 *
 * Today it is a Google Forms CSV. Sometimes it is a Sheets URL. Before long it
 * will be a ticketing system a brother is building, which pools invites, matches
 * e-transfers, and owns the door scanner. That system is one brother's project
 * and its lifespan is tied to his — so CSV and Sheets are never removed, and
 * this app degrades cleanly to a file import the year he graduates.
 *
 * That is why this is an interface with a CSV implementation rather than a CSV
 * parser with a source concept bolted on afterwards. A second adapter should
 * cost a file, not a refactor.
 */

/** A parsed row, before anything is written. */
export type ParsedGuest = {
  /**
   * Stable identity within (event, source). For CSV this is derived from the
   * submission timestamp and email, so re-importing the same file corrects rows
   * instead of doubling them.
   */
  sourceId: string | null;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  guys: number;
  girls: number;
  /** As written on the form. Misspelled, inconsistent, sometimes a handle. */
  invitedBy: string | null;
  submittedPrice: number | null;
  amountPaid: number | null;
  paymentConfirmed: boolean;
  status: GuestStatus;
  approvalMethod: ApprovalMethod | null;
  manualReason: string | null;
  submittedAt: Date | null;
  /** The original row, minus anything the privacy boundary forbids keeping. */
  rawPayload: Record<string, string>;
};

export type IngestIssueLevel = "error" | "warning" | "note";

/**
 * Something the parser noticed. Never a silent drop: a row the app cannot read
 * is reported with its line number so it can be looked at in the file.
 */
export type IngestIssue = {
  level: IngestIssueLevel;
  message: string;
  /** 1-based line in the source file, counting the header. */
  line?: number;
  /** How many rows share this issue, when it is reported once for all of them. */
  count?: number;
};

export type ParseResult = {
  source: GuestSource;
  /** What to show the operator: a filename, a sheet name, an API key label. */
  label: string;
  guests: ParsedGuest[];
  issues: IngestIssue[];
  /** Headers the file had that nothing was mapped to. Shown, not hidden. */
  unmappedColumns: string[];
  /** Columns deliberately dropped, and why. */
  droppedColumns: { column: string; reason: string }[];
};

/**
 * One source of guest data.
 *
 * `parse` is pure and runs anywhere — importantly, in the browser, so the chair
 * sees exactly what is about to land before any of it is written.
 */
export interface GuestSourceAdapter<TInput> {
  readonly source: GuestSource;
  /** Shown in the import UI: "CSV file", "Google Sheet", "Ticketing system". */
  readonly label: string;
  parse(input: TInput): Promise<ParseResult>;
}

/**
 * Columns this app will not store, whatever a source sends.
 *
 * Reconciliation happens in the other system; only its conclusion crosses the
 * boundary. The historical exports carry an e-transfer reference column, which
 * is exactly the kind of thing that ends up in `rawPayload` by accident and then
 * lives in the database for a decade.
 */
export const FORBIDDEN_COLUMNS: { match: RegExp; reason: string }[] = [
  {
    match: /e-?transfer|etransfer|reference number|bank|account number|iban/i,
    reason: "Payment reference — the app stores the conclusion, never the trail",
  },
];

export function screenColumn(header: string) {
  return FORBIDDEN_COLUMNS.find((rule) => rule.match.test(header)) ?? null;
}
