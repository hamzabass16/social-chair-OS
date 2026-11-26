import type { ApprovalMethod, GuestStatus } from "@/lib/db/schema";

/**
 * Everything the event dashboard shows, computed from guest rows.
 *
 * Deliberately not a database query: the same function runs on parsed rows in
 * the browser — so the chair sees the numbers before deciding to import — and on
 * stored rows afterwards. One implementation, so the preview cannot disagree
 * with the result.
 */

export type MetricsRow = {
  guys: number;
  girls: number;
  submittedPrice: number | null;
  status: GuestStatus;
  approvalMethod: ApprovalMethod | null;
  invitedBy: string | null;
  submittedAt: Date | null;
};

export type InviterRow = {
  name: string;
  invites: number;
  girls: number;
  guys: number;
  revenue: number;
};

export type ComputedMetrics = {
  submissions: number;
  totalInvites: number;
  approvedGuests: number;
  rejectedGuests: number;
  pendingGuests: number;
  approvedRevenue: number;
  submittedRevenue: number;
  /** Approved ÷ total invites. Null when nothing was submitted. */
  approvalRate: number | null;
  /**
   * AUTO ÷ (AUTO + MANUAL). Every MANUAL row is a case the matcher should
   * eventually handle, so this is the backlog for improving it — null when no
   * row was ever processed either way.
   */
  automationRate: number | null;
  manualApprovals: number;
  autoApprovals: number;
  /**
   * Share of submissions that carry any decision at all. Automation rate over a
   * sheet where half the rows were never processed is a statistic about the
   * half that was, and saying so is the same honesty rule the pacing curve and
   * show rate follow: show the sample size next to the number.
   */
  decisionCoverage: number | null;
  /**
   * Share of approved rows that carry a recorded price. An unpriced row is
   * summed as zero, so a low figure here means `approvedRevenue` is not merely
   * approximate but understated — and the number is declared partial rather
   * than quietly corrected, the same rule as `decisionCoverage` above.
   */
  revenueCoverage: number | null;
  /** The count behind `revenueCoverage`, so the caption can name it. */
  pricedApprovals: number;
  /** Approved headcount, the basis that matters on the night. */
  girls: number;
  guys: number;
  ratio: number | null;
  /**
   * The same ratio over every submission rather than the approved ones. The
   * chapter's historical summary sheet computed it this way while computing
   * revenue over approved rows only, so both are surfaced rather than one being
   * quietly picked.
   */
  submittedGirls: number;
  submittedGuys: number;
  submittedRatio: number | null;
  inviters: InviterRow[];
};

export function computeMetrics(rows: MetricsRow[]): ComputedMetrics {
  const approved = rows.filter((row) => row.status === "APPROVED");

  const people = (row: MetricsRow) => row.guys + row.girls;
  const sum = (list: MetricsRow[], get: (row: MetricsRow) => number) =>
    list.reduce((total, row) => total + get(row), 0);

  const totalInvites = sum(rows, people);
  const approvedGuests = sum(approved, people);

  const autoApprovals = approved.filter(
    (row) => row.approvalMethod === "AUTO",
  ).length;
  const manualApprovals = approved.filter(
    (row) => row.approvalMethod === "MANUAL",
  ).length;
  const processed = autoApprovals + manualApprovals;

  const girls = sum(approved, (row) => row.girls);
  const guys = sum(approved, (row) => row.guys);
  const submittedGirls = sum(rows, (row) => row.girls);
  const submittedGuys = sum(rows, (row) => row.guys);

  return {
    submissions: rows.length,
    totalInvites,
    approvedGuests,
    rejectedGuests: sum(
      rows.filter((row) => row.status === "REJECTED"),
      people,
    ),
    pendingGuests: sum(
      rows.filter((row) => row.status === "PENDING" || row.status === "FLAGGED"),
      people,
    ),
    approvedRevenue: sum(approved, (row) => row.submittedPrice ?? 0),
    submittedRevenue: sum(rows, (row) => row.submittedPrice ?? 0),
    /*
     * How much of the revenue figure is actually backed by a recorded price.
     *
     * `?? 0` above sums an unknown price as free, which understates a headline
     * dollar figure in an app whose whole claim is that its figures are
     * trustworthy — and `lib/guests.ts` goes out of its way to stop exactly
     * this at the database boundary, noting that "Number(null) is 0, which
     * would silently turn 'no price recorded' into 'free'".
     *
     * The historical exports record a price on only a handful of rows per
     * event, so this is routinely far below 1. The number is not corrected —
     * there is nothing to correct it with — it is **declared partial**, the
     * same rule as `decisionCoverage` and the pacing caveat: say what the
     * number does not include, beside the number.
     */
    revenueCoverage:
      approved.length > 0
        ? approved.filter((row) => row.submittedPrice !== null).length /
          approved.length
        : null,
    pricedApprovals: approved.filter((row) => row.submittedPrice !== null)
      .length,
    approvalRate: totalInvites > 0 ? approvedGuests / totalInvites : null,
    automationRate: processed > 0 ? autoApprovals / processed : null,
    autoApprovals,
    manualApprovals,
    decisionCoverage:
      rows.length > 0
        ? rows.filter((row) => row.status !== "PENDING").length / rows.length
        : null,
    girls,
    guys,
    ratio: guys > 0 ? girls / guys : null,
    submittedGirls,
    submittedGuys,
    submittedRatio: submittedGuys > 0 ? submittedGirls / submittedGuys : null,
    inviters: buildInviterTable(rows),
  };
}

/**
 * How two spellings of one inviter are recognised as the same person. Exported
 * so a term-wide leaderboard merges exactly as each event's table does — a
 * second copy of this rule would split "@thechapter" from "thechapter"
 * the first time the two copies drifted.
 */
export function inviterKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, " ").replace(/^@/, "");
}

/**
 * Who brought whom.
 *
 * Names come off a form, so they are misspelled and inconsistently capitalised —
 * "Jordan lee" and "Jordan Lee" are one person. Matching is on a normalised
 * key and the most common spelling is displayed, which is the same rule the
 * roster seed uses. Handles like "@thechapter on Instagram" are left alone:
 * the chapter account really is one of the top inviters.
 */
function buildInviterTable(rows: MetricsRow[]): InviterRow[] {
  const byKey = new Map<
    string,
    { spellings: Map<string, number>; row: InviterRow }
  >();

  for (const row of rows) {
    const raw = (row.invitedBy ?? "").trim();
    if (!raw) continue;
    const key = inviterKey(raw);

    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        spellings: new Map(),
        row: { name: raw, invites: 0, girls: 0, guys: 0, revenue: 0 },
      };
      byKey.set(key, entry);
    }

    entry.spellings.set(raw, (entry.spellings.get(raw) ?? 0) + 1);
    entry.row.invites += row.guys + row.girls;
    entry.row.girls += row.girls;
    entry.row.guys += row.guys;
    if (row.status === "APPROVED") entry.row.revenue += row.submittedPrice ?? 0;
  }

  return [...byKey.values()]
    .map(({ spellings, row }) => ({
      ...row,
      name: [...spellings.entries()].sort((a, b) => b[1] - a[1])[0][0],
    }))
    .filter((row) => row.invites > 0)
    .sort((a, b) => b.invites - a.invites || b.revenue - a.revenue);
}

