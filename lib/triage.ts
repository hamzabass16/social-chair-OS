import "server-only";

import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import { db } from "@/lib/db";
import { fromHouseWallClock } from "@/lib/timeline";
import {
  bannedPeople,
  chaseOwners,
  eventPricingRules,
  guests,
  triageDecisions,
  type Guest,
} from "@/lib/db/schema";
import {
  computeFlags,
  FLAG_ORDER,
  type Flag,
  type FlaggableGuest,
  type FlagResult,
} from "@/lib/triage/flags";

/**
 * The review queue, grouped by flag.
 *
 * **Batched by flag type rather than presented as one list, because that is the
 * throughput lever.** Deciding thirty price mismatches in a row is far faster
 * than alternating between price, duplicate and banned: the decision rule stays
 * loaded. Context-switching per row is what makes five hundred rows feel
 * infinite, and what has ended a triage session before.
 *
 * The whole design assumes a chair with twenty minutes who will not finish. A
 * queue that only works for someone who commits an hour fails the way the
 * spreadsheet did.
 */

export type TriageRow = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  guys: number;
  girls: number;
  invitedBy: string | null;
  submittedPrice: number | null;
  amountPaid: number | null;
  expectedPrice: number | null;
  flags: Flag[];
  detail: Partial<Record<Flag, string>>;
  likelyGroupDiscount: boolean;
  skipped: boolean;
  /** The other row, when this one is a duplicate. */
  twin: {
    id: string;
    name: string;
    email: string | null;
    guys: number;
    girls: number;
    submittedPrice: number | null;
  } | null;
};

export type TriageBatch = {
  flag: Flag;
  /** Undecided rows carrying this flag, skipped ones last. */
  rows: TriageRow[];
};

export type TriageQueue = {
  batches: TriageBatch[];
  /** Rows with no flag at all, approved without review. */
  autoApproved: number;
  /**
   * Clean rows whose money has not landed.
   *
   * **Not in the queue and not work.** The queue is for judgement, and a queue
   * holding hundreds of rows that are merely waiting on money is the queue that
   * has gone unprocessed before. These approve by themselves the moment
   * payment is confirmed.
   *
   * Visible, though, not a holding pen: the gap between submitted and paid is
   * the conversion problem, and a chair should watch it through the week rather
   * than discover it at T−1. At T−0 this same set is the walk-in prospect list.
   */
  awaitingPayment: number;
  awaitingPaymentGuests: number;
  /** Rows needing a person, which is what the progress bar counts. */
  reviewable: number;
  reviewed: number;
  pending: number;
  total: number;
  /** How much of the review work is done, as a fraction. */
  progress: number;
};

const toFlaggable = (row: Guest): FlaggableGuest => ({
  id: row.id,
  firstName: row.firstName,
  lastName: row.lastName,
  email: row.email,
  guys: row.guys,
  girls: row.girls,
  submittedPrice: row.submittedPrice === null ? null : Number(row.submittedPrice),
  amountPaid: row.amountPaid === null ? null : Number(row.amountPaid),
});

export async function loadFlagContext(eventId: string) {
  const [rules, banned, all] = await Promise.all([
    db.query.eventPricingRules.findMany({
      where: eq(eventPricingRules.eventId, eventId),
    }),
    // Lifted bans stay on the list as a record; they no longer flag anyone.
    db.query.bannedPeople.findMany({ where: isNull(bannedPeople.removedAt) }),
    db.query.guests.findMany({ where: eq(guests.eventId, eventId) }),
  ]);

  return {
    rules: rules.map((rule) => ({
      unitPrice: Number(rule.unitPrice),
      appliesToField: rule.appliesToField as "girls" | "guys",
    })),
    banned: banned.map((row) => ({
      name: row.name,
      email: row.email,
      reason: row.reason,
    })),
    all: all.map(toFlaggable),
    rows: all,
  };
}

export async function loadTriageQueue(eventId: string): Promise<TriageQueue> {
  const context = await loadFlagContext(eventId);
  const byId = new Map(context.rows.map((row) => [row.id, row]));

  const results = new Map<string, FlagResult>();
  for (const row of context.rows) {
    results.set(row.id, computeFlags(toFlaggable(row), context));
  }

  const pendingRows = context.rows.filter((row) => row.status === "PENDING");

  const flagged = (row: Guest) =>
    (results.get(row.id)?.flags.length ?? 0) > 0;

  // A row with no flags is not a queue item: it approves itself once paid, and
  // is reviewable afterwards as a sample, never as work.
  const autoApproved = context.rows.filter(
    (row) => row.status === "APPROVED" && row.approvalMethod === "AUTO",
  ).length;

  const awaiting = pendingRows.filter(
    (row) => !flagged(row) && !row.paymentConfirmed,
  );

  const batches: TriageBatch[] = [];
  for (const flag of FLAG_ORDER) {
    const rows = pendingRows
      .filter((row) => results.get(row.id)?.flags.includes(flag))
      .map((row) => toTriageRow(row, results.get(row.id)!, byId))
      // Skipped rows go to the back of their own batch rather than out of it:
      // passing over a row is deferral, not a decision.
      .sort((a, b) => Number(a.skipped) - Number(b.skipped));

    if (rows.length > 0) batches.push({ flag, rows });
  }

  // Progress is over rows that need a person, not over every submission. A bar
  // that counts unpaid rows as unfinished work never reaches the end, and a bar
  // that never reaches the end stops meaning anything.
  const reviewableTotal = context.rows.filter(
    (row) => flagged(row) || row.status !== "PENDING",
  ).length;
  const stillToReview = pendingRows.filter(flagged).length;
  const reviewed = reviewableTotal - stillToReview;

  return {
    batches,
    autoApproved,
    awaitingPayment: awaiting.length,
    awaitingPaymentGuests: awaiting.reduce(
      (total, row) => total + row.guys + row.girls,
      0,
    ),
    reviewable: reviewableTotal,
    reviewed,
    pending: stillToReview,
    total: context.rows.length,
    progress: reviewableTotal === 0 ? 1 : reviewed / reviewableTotal,
  };
}

function toTriageRow(
  row: Guest,
  result: FlagResult,
  byId: Map<string, Guest>,
): TriageRow {
  const twinId = result.detail.DUPLICATE;
  const twinRow = twinId ? byId.get(twinId) : undefined;

  return {
    id: row.id,
    firstName: row.firstName,
    lastName: row.lastName,
    email: row.email,
    guys: row.guys,
    girls: row.girls,
    invitedBy: row.invitedBy,
    submittedPrice:
      row.submittedPrice === null ? null : Number(row.submittedPrice),
    amountPaid: row.amountPaid === null ? null : Number(row.amountPaid),
    expectedPrice: result.expectedPrice,
    flags: result.flags,
    detail: result.detail,
    likelyGroupDiscount: result.likelyGroupDiscount,
    skipped: row.skippedAt !== null,
    twin: twinRow
      ? {
          id: twinRow.id,
          name: `${twinRow.firstName ?? ""} ${twinRow.lastName ?? ""}`.trim(),
          email: twinRow.email,
          guys: twinRow.guys,
          girls: twinRow.girls,
          submittedPrice:
            twinRow.submittedPrice === null
              ? null
              : Number(twinRow.submittedPrice),
        }
      : null,
  };
}

/**
 * Rows that went through with no review, as a sample.
 *
 * Not a queue and never presented as work. Automation earns trust by being
 * inspectable, and a chair who cannot see what was approved on their behalf will
 * either distrust all of it or look at none of it.
 */
export async function loadAutoApprovedSample(eventId: string, limit = 25) {
  const context = await loadFlagContext(eventId);
  const clean = context.rows.filter(
    (row) =>
      row.status === "APPROVED" &&
      row.approvalMethod === "AUTO" &&
      computeFlags(toFlaggable(row), context).flags.length === 0,
  );

  return {
    count: clean.length,
    sample: clean.slice(0, limit).map((row) => ({
      id: row.id,
      name: `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim(),
      email: row.email,
      guys: row.guys,
      girls: row.girls,
      submittedPrice:
        row.submittedPrice === null ? null : Number(row.submittedPrice),
    })),
  };
}

/**
 * Approves the rows that need no judgement.
 *
 * **Two conditions, both required: payment confirmed, and no flag at all.** The
 * payment half is what keeps this honest against the historical imports — a row
 * the old system never processed has `paymentConfirmed` false, so it stays
 * pending here rather than being retroactively approved by a rule that did not
 * exist at the time.
 *
 * Unpaid rows never join the review queue either. The queue is for judgement,
 * and the failure being designed against was throughput: a queue holding
 * hundreds of rows merely waiting on money is the queue that has gone
 * unprocessed before.
 *
 * This is the only automatic decision in the system, and it is an approval.
 * There is no auto-reject: a wrongly rejected guest turns up at the door having
 * paid.
 */
export type AutoApproval =
  | { approved: number; refused: null }
  | { approved: 0; refused: "NO_PRICING_RULES" };

export async function autoApproveClean(
  eventId: string,
): Promise<AutoApproval> {
  const context = await loadFlagContext(eventId);

  /*
   * Fail closed when there is no tariff to check against.
   *
   * `expectedPriceFor` returns null with an empty rule set, so PRICE_MISMATCH
   * cannot fire, so every paid row has zero flags and is approved without
   * review. That turns the only automatic decision in the system into a
   * rubber stamp — and it is reached by a *missing configuration*, not by an
   * attack, which makes it likelier rather than less.
   *
   * An event can arrive here with no rules: `lib/events.ts` skips the pricing
   * snapshot when the templates are empty, which is the fresh-install path.
   * Approving nothing and saying so is the safe half; the caller reports it.
   */
  if (context.rules.length === 0) {
    return { approved: 0, refused: "NO_PRICING_RULES" };
  }

  const clean = context.rows.filter(
    (row) =>
      row.status === "PENDING" &&
      row.paymentConfirmed &&
      computeFlags(toFlaggable(row), context).flags.length === 0,
  );

  if (clean.length === 0) return { approved: 0, refused: null };

  const now = new Date();
  await db
    .update(guests)
    .set({
      status: "APPROVED",
      approvalMethod: "AUTO",
      decidedAt: now,
    })
    .where(
      inArray(
        guests.id,
        clean.map((row) => row.id),
      ),
    );

  return { approved: clean.length, refused: null };
}

/**
 * The unpaid list, grouped by whoever invited them.
 *
 * **This is the largest recoverable number in the system.** At the first event
 * measured, 127 of 155 pending rows — 82% of what looked like an unfinished
 * judgement backlog — were clean submissions that had simply never sent money.
 * The queue was not unfinishable because there were too many decisions; it was
 * unfinishable because it was mostly full of rows that needed money, not
 * judgement.
 *
 * Grouped by inviter because that is the action the data supports: at the
 * Tuesday checkpoint a chair hands each brother the list of their own people to
 * chase. Nothing here sends anything — reminders belong to the ticketing system,
 * which owns the payment relationship.
 */
export type UnpaidRow = {
  id: string;
  name: string;
  email: string | null;
  guys: number;
  girls: number;
  owed: number;
  submittedAt: Date | null;
};

export type UnpaidByInviter = {
  inviter: string;
  /** Normalised, and the key ownership is stored against. */
  inviterKey: string;
  submissions: number;
  guests: number;
  owed: number;
  /**
   * No brother is responsible for chasing this group.
   *
   * The chapter Instagram account is often the largest single debtor, and
   * it is the one inviter with nobody obviously on the
   * hook. Every brother's list has an owner by construction; the channel's does
   * not, so by default it goes uncollected every single event. Marked so it is
   * assigned rather than skipped.
   */
  unowned: boolean;
  /** The brother who agreed to chase it, when one has been named. */
  ownerBrotherId: string | null;
  ownerName: string | null;
  rows: UnpaidRow[];
};

export type UnpaidList = {
  groups: UnpaidByInviter[];
  submissions: number;
  guests: number;
  owed: number;
};

export async function loadUnpaid(
  eventId: string,
  termId?: string,
): Promise<UnpaidList> {
  const context = await loadFlagContext(eventId);

  const owners = termId
    ? await db.query.chaseOwners.findMany({
        where: eq(chaseOwners.termId, termId),
        with: { brother: { columns: { id: true, name: true } } },
      })
    : [];
  const ownerByKey = new Map(owners.map((row) => [row.inviterKey, row]));

  const unpaid = context.rows.filter(
    (row) =>
      row.status === "PENDING" &&
      !row.paymentConfirmed &&
      computeFlags(toFlaggable(row), context).flags.length === 0,
  );

  const byInviter = new Map<string, UnpaidByInviter>();
  for (const row of unpaid) {
    // The form's own spelling, and "Nobody named" rather than an empty heading —
    // uninvited submissions are a real bucket and someone still has to chase.
    const inviter = row.invitedBy?.trim() || "Nobody named";
    const key = inviter.toLowerCase().replace(/\s+/g, " ");

    const owed = row.submittedPrice === null ? 0 : Number(row.submittedPrice);
    const assigned = ownerByKey.get(key);
    const group = byInviter.get(key) ?? {
      inviter,
      inviterKey: key,
      submissions: 0,
      guests: 0,
      owed: 0,
      // Unowned until proven otherwise: an inviter that resolves to a brother
      // owns their own list. Anything else — the chapter channel, a misspelling
      // nobody matched, a blank — has nobody on the hook unless someone is named.
      unowned: row.inviterBrotherId === null && !assigned,
      ownerBrotherId: assigned?.brotherId ?? row.inviterBrotherId ?? null,
      ownerName: assigned?.brother?.name ?? null,
      rows: [],
    };

    // One matched row is enough to say the inviter is a brother.
    if (row.inviterBrotherId !== null && !assigned) {
      group.unowned = false;
      group.ownerBrotherId = row.inviterBrotherId;
    }

    group.submissions++;
    group.guests += row.guys + row.girls;
    group.owed += owed;
    group.rows.push({
      id: row.id,
      name: `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim() || "No name",
      email: row.email,
      guys: row.guys,
      girls: row.girls,
      owed,
      submittedAt: row.submittedAt,
    });
    byInviter.set(key, group);
  }

  const groups = [...byInviter.values()].sort((a, b) => b.owed - a.owed);
  for (const group of groups) {
    group.rows.sort((a, b) => b.owed - a.owed);
  }

  return {
    groups,
    submissions: unpaid.length,
    guests: unpaid.reduce((total, row) => total + row.guys + row.girls, 0),
    owed: groups.reduce((total, group) => total + group.owed, 0),
  };
}

/**
 * Whether any of this worked.
 *
 * The feature exists to fix throughput, so it reports throughput. If the last
 * number is still under half after a term, the design failed and that should be
 * visible rather than assumed.
 */
export type TriageThroughput = {
  /** Median, not mean: one interrupted decision would drag a mean anywhere. */
  medianSeconds: number | null;
  decisions: number;
  /** Sittings, split wherever the chair was away longer than the gap. */
  sittings: number;
  perSitting: number | null;
  /** Share of reviewable rows decided on or before the day of the event. */
  clearedBeforeDoors: number | null;
};

const SITTING_GAP_MS = 5 * 60 * 1000;

export async function loadTriageThroughput(
  eventId: string,
  eventDate: string,
): Promise<TriageThroughput> {
  const decisions = await db.query.triageDecisions.findMany({
    where: eq(triageDecisions.eventId, eventId),
    orderBy: [asc(triageDecisions.decidedAt)],
  });

  const real = decisions.filter(
    (row) => row.action === "APPROVE" || row.action === "REJECT",
  );

  const times = real
    .map((row) => row.elapsedMs)
    .filter((value): value is number => value !== null && value > 0)
    .sort((a, b) => a - b);

  const median =
    times.length === 0
      ? null
      : times.length % 2 === 1
        ? times[(times.length - 1) / 2]
        : (times[times.length / 2 - 1] + times[times.length / 2]) / 2;

  // A sitting ends wherever the chair was away long enough to lose the thread.
  let sittings = 0;
  let previous: number | null = null;
  for (const row of real) {
    const at = row.decidedAt.getTime();
    if (previous === null || at - previous > SITTING_GAP_MS) sittings++;
    previous = at;
  }

  // Cleared "before doors" means on or before the event's own date, which is
  // the only deadline that matters — a decision made at the door is not triage.
  // Read as house time. Zone-less, `new Date("…T23:59:59")` parses in the
  // machine's zone — on Vercel that is 7:59 PM house time, so triage done between
  // 8:00 PM and doors on the night itself counted as late.
  const [year, month, day] = eventDate.split("-").map(Number);
  const doors = fromHouseWallClock(year, month, day, 23, 59, 59);
  const context = await loadFlagContext(eventId);
  const needsReview = context.rows.filter(
    (row) =>
      computeFlags(toFlaggable(row), context).flags.length > 0 ||
      row.status !== "PENDING",
  );
  const inTime = needsReview.filter(
    (row) => row.decidedAt !== null && row.decidedAt <= doors,
  ).length;

  return {
    medianSeconds: median === null ? null : Math.round(median / 100) / 10,
    decisions: real.length,
    sittings,
    perSitting: sittings === 0 ? null : Math.round(real.length / sittings),
    clearedBeforeDoors:
      needsReview.length === 0 ? null : inTime / needsReview.length,
  };
}

/** The counts the dashboard card needs, without building the whole queue. */
export async function loadTriageSummary(eventId: string) {
  const pending = await db.query.guests.findMany({
    where: and(eq(guests.eventId, eventId), eq(guests.status, "PENDING")),
    columns: { id: true },
  });
  const all = await db.query.guests.findMany({
    where: eq(guests.eventId, eventId),
    columns: { id: true },
    orderBy: [asc(guests.id)],
  });
  return { pending: pending.length, total: all.length };
}
