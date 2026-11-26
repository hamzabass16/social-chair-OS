/**
 * Mechanical flags.
 *
 * **Every check here is arithmetic or a string comparison.** Nothing infers who
 * deserves to come — no scoring, no ranking, no judgement about a person. A flag
 * says "a human should look at this row and here is the one fact that makes it
 * worth looking at", and nothing else.
 *
 * Nothing here rejects anything either. A wrongly rejected guest turns up at the
 * door having paid, which is a worse failure than a row sitting in a queue, so
 * the only automatic decision in the system is *approval* of a row with no flags
 * at all.
 */

export const FLAGS = [
  "PRICE_MISMATCH",
  "DUPLICATE",
  "BANNED",
  "LARGE_GROUP",
  "INVALID_EMAIL",
] as const;

export type Flag = (typeof FLAGS)[number];

/**
 * The order the queue offers batches in.
 *
 * Banned first because it is the one flag where being wrong has someone at the
 * door; then the small, fast piles; then price mismatch, which is the biggest
 * and the one worth having a rhythm for.
 */
export const FLAG_ORDER: Flag[] = [
  "BANNED",
  "DUPLICATE",
  "LARGE_GROUP",
  "INVALID_EMAIL",
  "PRICE_MISMATCH",
];

export const FLAG_LABELS: Record<Flag, string> = {
  PRICE_MISMATCH: "Price mismatch",
  DUPLICATE: "Duplicate",
  BANNED: "Banned",
  LARGE_GROUP: "Large group",
  INVALID_EMAIL: "Invalid email",
};

/** A group this size is worth a second look, per the Manual's door guidance. */
export const LARGE_GROUP_THRESHOLD = 6;

/**
 * How far under the tariff still reads as a negotiated rate rather than an
 * error. Beyond this the gap is not a discount, it is a mistake or a short
 * payment, and it deserves the ordinary price-mismatch treatment.
 */
const MAX_DISCOUNT_FRACTION = 0.5;

export type PricingRule = {
  unitPrice: number;
  appliesToField: "girls" | "guys";
};

export type FlaggableGuest = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  guys: number;
  girls: number;
  submittedPrice: number | null;
  amountPaid: number | null;
};

export type BannedEntry = { name: string; email: string | null; reason: string };

/**
 * The one ban rule, shared by triage and the scanner's check: an email match,
 * or a full-name match, both normalised. Lifted bans are filtered out before
 * this is called.
 */
export function findBan<T extends { name: string; email: string | null }>(
  entries: T[],
  person: { name: string; email: string | null },
): T | undefined {
  const name = normaliseName(person.name);
  return entries.find(
    (entry) =>
      (entry.email && person.email && normaliseEmail(entry.email) === normaliseEmail(person.email)) ||
      (name !== "" && normaliseName(entry.name) === name),
  );
}

export type FlagContext = {
  rules: PricingRule[];
  banned: BannedEntry[];
  /** Every guest on the event, for duplicate detection. */
  all: FlaggableGuest[];
};

export type FlagResult = {
  flags: Flag[];
  expectedPrice: number | null;
  /** The specific fact each flag turns on, for the queue to display. */
  detail: Partial<Record<Flag, string>>;
  /**
   * The single most common manual case, recognised rather than rediscovered:
   * paid under the tariff by an amount that is plausible for the group size.
   */
  likelyGroupDiscount: boolean;
};

export function expectedPriceFor(
  guest: Pick<FlaggableGuest, "guys" | "girls">,
  rules: PricingRule[],
): number | null {
  if (rules.length === 0) return null;
  return rules.reduce(
    (total, rule) => total + rule.unitPrice * guest[rule.appliesToField],
    0,
  );
}

export function computeFlags(
  guest: FlaggableGuest,
  context: FlagContext,
): FlagResult {
  const flags: Flag[] = [];
  const detail: Partial<Record<Flag, string>> = {};

  const expectedPrice = expectedPriceFor(guest, context.rules);
  const paid = guest.amountPaid ?? guest.submittedPrice;
  const headcount = guest.guys + guest.girls;

  /* Banned — checked first, because it is the one that must never be missed. */
  const bannedMatch = findBan(context.banned, { name: fullName(guest), email: guest.email });
  if (bannedMatch) {
    flags.push("BANNED");
    detail.BANNED = bannedMatch.reason;
  }

  /* Duplicate — same email, or same name where no email distinguishes them. */
  const twin = context.all.find(
    (other) =>
      other.id !== guest.id &&
      ((other.email &&
        guest.email &&
        normaliseEmail(other.email) === normaliseEmail(guest.email)) ||
        (normaliseName(fullName(other)) === normaliseName(fullName(guest)) &&
          normaliseName(fullName(guest)) !== "")),
  );
  if (twin) {
    flags.push("DUPLICATE");
    detail.DUPLICATE = twin.id;
  }

  /* Large group. */
  if (headcount >= LARGE_GROUP_THRESHOLD) {
    flags.push("LARGE_GROUP");
    detail.LARGE_GROUP = `${headcount} guests`;
  }

  /* Invalid email — the raw value is shown, so junk is obvious at a glance. */
  if (!guest.email || !looksLikeEmail(guest.email)) {
    flags.push("INVALID_EMAIL");
    detail.INVALID_EMAIL = guest.email ?? "(blank)";
  }

  /* Price mismatch, and the discount case inside it. */
  let likelyGroupDiscount = false;
  if (expectedPrice !== null && paid !== null && !nearlyEqual(paid, expectedPrice)) {
    flags.push("PRICE_MISMATCH");
    const delta = paid - expectedPrice;
    detail.PRICE_MISMATCH = `${money(paid)} paid, ${money(expectedPrice)} expected (${delta > 0 ? "+" : "−"}${money(Math.abs(delta))})`;

    likelyGroupDiscount =
      delta < 0 &&
      headcount > 1 &&
      expectedPrice > 0 &&
      Math.abs(delta) / expectedPrice <= MAX_DISCOUNT_FRACTION;
  }

  return { flags, expectedPrice, detail, likelyGroupDiscount };
}

/* ── Helpers ─────────────────────────────────────────────────────────────── */

const fullName = (guest: Pick<FlaggableGuest, "firstName" | "lastName">) =>
  `${guest.firstName ?? ""} ${guest.lastName ?? ""}`.trim();

const normaliseName = (value: string) =>
  value.trim().toLowerCase().replace(/\s+/g, " ");

const normaliseEmail = (value: string) => value.trim().toLowerCase();

/**
 * Deliberately loose. This flag exists to surface obvious junk — "gfdf", a blank
 * — for a human to glance at, not to enforce RFC 5322. A real address wrongly
 * flagged costs a second; a junk one missed costs a person at the door.
 */
function looksLikeEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

/** Money is stored to two decimals, so exact equality is the wrong test. */
function nearlyEqual(a: number, b: number) {
  return Math.abs(a - b) < 0.005;
}

function money(value: number) {
  return `$${Number.isInteger(value) ? value : value.toFixed(2)}`;
}
