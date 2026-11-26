import { createId } from "@paralleldrive/cuid2";
import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { AdapterAccountType } from "next-auth/adapters";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => createId());

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/* ── Chapter settings ────────────────────────────────────────────────────── */

/** Singleton. One chapter per deployment, permanently: see PRODUCT.md. */
export const settings = pgTable("settings", {
  id: id(),
  houseName: text("house_name").notNull(),
  houseCapacity: integer("house_capacity").notNull(),
  /**
   * Weights for the roster ordering score, as whole percents. One jsonb column
   * rather than five typed ones: the components come from the Manual's
   * hierarchy, and if the Manual ever gains or drops one, that should be a code
   * change and not a migration. Null means nobody has tuned them — read
   * `DEFAULT_WEIGHTS` and say so in the UI.
   */
  rosterWeights: jsonb("roster_weights").$type<Record<string, number>>(),
  /**
   * When somebody last took a backup, and who.
   *
   * Recorded by both paths — the Settings button and `db:export` — because the
   * dashboard nudge and the `db:migrate` guard both read it, and a terminal
   * export that did not count would train people to ignore the warning.
   * `lastBackupBy` holds the operator's email rather than a `users` reference:
   * it is read to be displayed, and a backup taken by a chair who has since
   * been removed from the allowlist should still say who took it. Null for a
   * terminal export — there is no session there.
   */
  lastBackupAt: timestamp("last_backup_at", { withTimezone: true }),
  lastBackupBy: text("last_backup_by"),
  /**
   * What the dashboard's one line and Settings' one number say about the
   * sync, kept from the last full comparison, with the fingerprint of what it
   * was computed from (`syncFingerprint`). Recomputed only when the documents,
   * the standards or the recorded changes have moved; Sync now clears it.
   */
  syncSummary: jsonb("sync_summary").$type<{ differences: number; justifications: number; edits: number; unreadable: string[] }>(),
  syncSummaryKey: text("sync_summary_key"),
  /**
   * Held while a Drive sync runs, so two cannot run at once — the cron and a
   * chair pressing "Sync now" in the same minute would otherwise write the same
   * documents concurrently. Taken by one atomic conditional update, and treated
   * as abandoned after a few minutes so a sync that crashed cannot hold it
   * forever. See `lib/drive-sync.ts`.
   */
  driveSyncLockedAt: timestamp("drive_sync_locked_at", { withTimezone: true }),
  /**
   * When a page last asked Drive whether the Manual changed. Opening the ideas
   * board, Sync review or the handover checks at most once every five minutes;
   * this is the throttle, taken in one conditional update like the sync lock.
   */
  manualCheckedAt: timestamp("manual_checked_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/* ── Drive sync ──────────────────────────────────────────────────────────── */

/**
 * The last good copy of each reference document, fetched from Drive.
 *
 * **A failed sync never overwrites content.** It records `lastError` and
 * `lastAttemptAt` and leaves `content` alone, so the Reference section keeps
 * serving the last version that parsed cleanly — and the repo mirror under
 * `context/` sits beneath that as the floor, for a fresh deploy or a sync that
 * has never succeeded. Stale is recoverable; empty is not.
 *
 * `lastError` is written for the chair to read, never a raw exception: it is
 * shown in the staleness banner, and a Google API error body or a stack trace
 * has no business on that screen.
 */
export const syncedDocuments = pgTable("synced_documents", {
  /** Matches `REFERENCE_DOCS[].slug`. */
  slug: text("slug").primaryKey(),
  /** Cleaned markdown. Rendered through the allowlist in `lib/reference`. */
  content: text("content"),
  /** Drive's own modification time for the version stored in `content`. */
  driveModifiedAt: timestamp("drive_modified_at", { withTimezone: true }),
  /** When `content` was last replaced by a successful fetch. */
  syncedAt: timestamp("synced_at", { withTimezone: true }),
  /** When a sync last tried, whether or not it worked. */
  lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
  /** A sentence for the chair, or null when the last attempt succeeded. */
  lastError: text("last_error"),
  /**
   * SHA-256 of `content`. Drive's modifiedTime moves on an open, a comment or
   * a typo fixed and put back; the hash is what says the text itself changed.
   */
  contentHash: text("content_hash"),
  /** When the text last actually changed — what "last changed" means. */
  contentChangedAt: timestamp("content_changed_at", { withTimezone: true }),
  /**
   * The Manual only: the `contentHash` the ideas board was last reconciled
   * against, and why the last attempt failed. A sync retries until the two
   * hashes match, so a board that could not be brought in line is neither
   * silent nor stuck until the next edit.
   */
  ideasReconciledHash: text("ideas_reconciled_hash"),
  ideasError: text("ideas_error"),
  /**
   * A newer document with the same title in the folder, or this one trashed
   * or moved out: the id the app would switch to, and why. Cleared on switch.
   */
  replacementFileId: text("replacement_file_id"),
  replacementReason: text("replacement_reason"),
});

/** A synced document's Drive id, changed in Settings rather than code. Overrides the registry. */
export const documentSettings = pgTable("document_setting", {
  slug: text("slug").primaryKey(),
  driveFileId: text("drive_file_id").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedByUserId: text("updated_by_user_id").references(() => users.id),
});

/**
 * Every text a synced document has had, newest last: what the Manual said last
 * term, readable by the chair after this one. A row is written only when the
 * hash changes, so a touched-but-unchanged file adds nothing. Keyed by slug
 * rather than a reference, so a restore needs no document row first.
 */
export const syncedDocumentVersions = pgTable(
  "synced_document_version",
  {
    id: id(),
    slug: text("slug").notNull(),
    content: text("content").notNull(),
    contentHash: text("content_hash").notNull(),
    driveModifiedAt: timestamp("drive_modified_at", { withTimezone: true }),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (row) => [index("synced_document_version_slug_idx").on(row.slug, row.syncedAt)],
);

/* ── Roster ──────────────────────────────────────────────────────────────── */

/**
 * A brother is a roster record, not an account. Brothers never sign in.
 * Global rather than term-scoped: gradClass plus active says who was around when.
 * Never hard-delete — assignments and guest attribution point here, so removing a
 * row would destroy historical rosters and the inviter leaderboard. Deactivate.
 */
export const brothers = pgTable("brothers", {
  id: id(),
  name: text("name").notNull(),
  gradClass: text("grad_class"),
  phone: text("phone"),
  email: text("email"),
  active: boolean("active").notNull().default(true),
  /**
   * Expected competency at a job, 0-100, set by hand. Thirty percent of the
   * ordering score and the largest thing the app cannot compute.
   *
   * **Nullable on purpose, and null is not zero.** An unrated brother has his
   * competency weight redistributed across the components he does have — see
   * `lib/brother-score.ts`. Scoring a missing rating as zero would sink every
   * new pledge to the bottom of the list on the strength of nobody having got
   * round to rating him.
   */
  competency: integer("competency"),
  /** Voluntary optional help — a count of contributions, kept by hand. */
  voluntaryHelp: integer("voluntary_help").notNull().default(0),
  createdAt: createdAt(),
});

/* ── Terms ───────────────────────────────────────────────────────────────── */

export const terms = pgTable("terms", {
  id: id(),
  label: text("label").notNull().unique(),
  startsOn: date("starts_on").notNull(),
  endsOn: date("ends_on").notNull(),
  socialChairBrotherId: text("social_chair_brother_id").references(
    () => brothers.id,
  ),
  isActive: boolean("is_active").notNull().default(false),
  // footprint_notes is retired: the Manual's Footprints table is canonical,
  // and the handover drafts the chair's row from the ideas board.
  createdAt: createdAt(),
});

/* ── Operators ───────────────────────────────────────────────────────────── */

export const userRole = pgEnum("user_role", ["ADMIN", "VIEWER"]);

/** Google OAuth only, gated by allowedEmails. Expect one to three rows, ever. */
export const users = pgTable("user", {
  id: id(),
  name: text("name"),
  email: text("email").notNull().unique(),
  emailVerified: timestamp("email_verified", { withTimezone: true }),
  image: text("image"),
  brotherId: text("brother_id").references(() => brothers.id),
  role: userRole("role").notNull().default("VIEWER"),
  /**
   * Revoking access removes the AllowedEmail row and deactivates this one
   * rather than deleting it. AllowedEmail.invitedBy and BannedPerson.addedBy
   * and removedBy reference users, and deleting orphans the audit trail — the
   * same reasoning that forbids deleting a Brother.
   */
  active: boolean("active").notNull().default(true),
  /** Null until the operator has finished or skipped the first-run tour. */
  onboardedAt: timestamp("onboarded_at", { withTimezone: true }),
  /**
   * When the operator last saw what changed. A returning operator is shown the
   * app's changes and the Manual's Change Log entries after it; null means
   * since the tour.
   */
  changesSeenAt: timestamp("changes_seen_at", { withTimezone: true }),
  /**
   * The version of the tour the operator last finished or skipped. Below the
   * current one, he gets the current tour once, instead of what changed; null
   * with an onboarding date is the first tour.
   */
  tourVersion: integer("tour_version"),
  createdAt: createdAt(),
});

export const allowedEmails = pgTable("allowed_email", {
  id: id(),
  email: text("email").notNull().unique(),
  role: userRole("role").notNull().default("VIEWER"),
  invitedBy: text("invited_by").references(() => users.id),
  invitedAt: createdAt(),
});

export const accessRequestStatus = pgEnum("access_request_status", [
  "PENDING",
  "APPROVED",
  "DENIED",
]);

/**
 * Someone who signed in with Google and was not on the allowlist.
 *
 * Before this, an unrecognised account hit a wall, and every new operator had to
 * be added out of band by whoever still had access — which does not survive a
 * handover where the outgoing chair has already graduated.
 *
 * **No `User` row is created for a requester.** The scope rule is one to three
 * operator accounts ever, and admitting strangers into the operators table to
 * hold a pending flag would break it. Everything Google returned lives here
 * instead, and a session only exists once an admin approves.
 *
 * Unique on email, so signing in again updates the row rather than filing a
 * second request — and so a denial is remembered rather than resubmittable.
 */
export const accessRequests = pgTable(
  "access_request",
  {
    id: id(),
    email: text("email").notNull().unique(),
    name: text("name"),
    /** Google's stable subject id, in case someone changes their display name. */
    googleSub: text("google_sub"),
    pictureUrl: text("picture_url"),
    note: text("note"),
    status: accessRequestStatus("status").notNull().default("PENDING"),
    requestedAt: timestamp("requested_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    decidedByUserId: text("decided_by_user_id").references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note"),
    /**
     * A capability for the request screen, hashed. The requester has no session
     * — that is the point — so the screen needs some handle to show them their
     * own request without putting their name and email in a URL.
     */
    tokenHash: text("token_hash"),
    tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
  },
  (row) => [
    index("access_request_status_idx").on(row.status),
    // Looked up on every load of the request screen.
    index("access_request_token_idx").on(row.tokenHash),
  ],
);

/**
 * A fixed-window counter, keyed by whatever needs limiting.
 *
 * The access-request endpoint is the app's first surface reachable by anyone
 * with a Google account, so it needs one. A fixed window is approximate under
 * concurrency, which is the right trade here: the increment is a single atomic
 * statement, and the threat is a person retrying, not a botnet.
 *
 * Kept general because the phase 4 ingest endpoint needs the same thing.
 */
export const rateLimits = pgTable("rate_limit", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true })
    .notNull()
    .defaultNow(),
  count: integer("count").notNull().default(0),
});

/**
 * A device an operator turned notifications on for: one row per browser push
 * endpoint, so one user with a phone and a laptop has two. ADMIN only — the
 * digest is the chair's, and brothers never sign in.
 *
 * Removed, not deactivated, when the push service answers 404 or 410: the
 * endpoint is gone for good and nothing references the row.
 */
export const pushSubscriptions = pgTable(
  "push_subscription",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    /** "iPhone · Safari", from the user agent at subscription — for the list. */
    device: text("device").notNull(),
    createdAt: createdAt(),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
  },
  (row) => [index("push_subscription_user_idx").on(row.userId)],
);

/* ── Auth.js adapter tables ──────────────────────────────────────────────── */

export const accounts = pgTable(
  "account",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<AdapterAccountType>().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (account) => [
    primaryKey({ columns: [account.provider, account.providerAccountId] }),
  ],
);

export const sessions = pgTable("session", {
  sessionToken: text("session_token").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { withTimezone: true }).notNull(),
});

export const verificationTokens = pgTable(
  "verification_token",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { withTimezone: true }).notNull(),
  },
  (vt) => [primaryKey({ columns: [vt.identifier, vt.token] })],
);

/* ── Events ──────────────────────────────────────────────────────────────── */

export const eventType = pgEnum("event_type", ["PARTY", "DARTY"]);
export const eventFloors = pgEnum("event_floors", ["ONE", "TWO"]);
export const eventStatus = pgEnum("event_status", [
  "PLANNED",
  "LIVE",
  "COMPLETE",
]);

export const events = pgTable("event", {
  id: id(),
  termId: text("term_id")
    .notNull()
    .references(() => terms.id),
  name: text("name").notNull(),
  theme: text("theme"),
  date: date("date").notNull(),
  type: eventType("type").notNull(),
  floors: eventFloors("floors").notNull().default("TWO"),
  status: eventStatus("status").notNull().default("PLANNED"),
  doorsOpen: timestamp("doors_open", { withTimezone: true }),
  doorsClose: timestamp("doors_close", { withTimezone: true }),
  expectedGuests: integer("expected_guests"),
  /**
   * The after-party password, drawn from The Greens at the 6:00 PM guest list
   * lock and changed every event.
   *
   * Stored on the event rather than in a table of its own: uniqueness within a
   * term is a query over prior events, one field answers "what was it", and the
   * history is visible on the events list without a join. A re-roll consumes
   * nothing, because only a stored value counts as used.
   */
  apPassword: text("ap_password"),
  apPasswordSetAt: timestamp("ap_password_set_at", { withTimezone: true }),
  apPasswordSetBy: text("ap_password_set_by").references(() => users.id),
  createdAt: createdAt(),
});

/**
 * Where a guest row came from. The app never assumes there is only one, and
 * CSV and SHEETS are never removed — see the guests table.
 */
export const guestSource = pgEnum("guest_source", [
  "TICKETING_API",
  "SHEETS",
  "CSV",
  "MANUAL",
]);

export const guestStatus = pgEnum("guest_status", [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "FLAGGED",
]);

export const approvalMethod = pgEnum("approval_method", ["AUTO", "MANUAL"]);

export const eventMetrics = pgTable(
  "event_metrics",
  {
    eventId: text("event_id")
      .primaryKey()
      .references(() => events.id, { onDelete: "cascade" }),
    totalInvites: integer("total_invites"),
    approvedGuests: integer("approved_guests"),
    approvedRevenue: numeric("approved_revenue", { precision: 10, scale: 2 }),
    /**
     * Everything submitted, approved or not. The gap between this and
     * approvedRevenue is the conversion problem the app exists to attack, so it
     * is stored rather than inferred.
     */
    submittedRevenue: numeric("submitted_revenue", {
      precision: 10,
      scale: 2,
    }),
    walkInRevenue: numeric("walk_in_revenue", { precision: 10, scale: 2 }),
    totalExpenses: numeric("total_expenses", { precision: 10, scale: 2 }),
    girls: integer("girls"),
    guys: integer("guys"),
    notes: text("notes"),
    /**
     * Null when a chair typed the figures in by hand, set when they were
     * computed from an import. The page says which, because a hand-entered
     * number and a parsed one deserve different amounts of trust.
     */
    computedFrom: guestSource("computed_from"),
    computedAt: timestamp("computed_at", { withTimezone: true }),
    /**
     * One line saying why some of these figures cannot be trusted.
     *
     * Written because Masquerade's export carries Halloween Night's approval column
     * verbatim, but deliberately general: source data is wrong in new ways every
     * year, and the alternative to recording it is a future chair rediscovering
     * it or, worse, not.
     */
    dataQualityNote: text("data_quality_note"),
    /**
     * Which figures the note applies to, as `MetricKey` values.
     *
     * A note alone says why but not where, and the distinction matters: a
     * duplicated approval column ruins everything derived from approval
     * decisions while leaving invites — summed from the headcount columns —
     * perfectly sound. Flagging the whole event would be as misleading as
     * flagging none of it.
     */
    dataQualityAffects: jsonb("data_quality_affects").$type<string[]>(),
  },
  (m) => [uniqueIndex("event_metrics_event_id_idx").on(m.eventId)],
);

/**
 * The figures a data-quality note, or a manual override, can attach to.
 *
 * Shared so the flag, the override table, and the UI cannot drift apart on
 * spelling — a typo would silently detach a warning from the number it warns
 * about, which is worse than having no warning.
 */
export const METRIC_KEYS = [
  "totalInvites",
  "approvedGuests",
  "approvedRevenue",
  "submittedRevenue",
  "walkInRevenue",
  "totalExpenses",
  "girls",
  "guys",
  "doorGirls",
  "doorGuys",
  "sororityGirls",
  "freeEntries",
  "ratio",
  "approvalRate",
  "automationRate",
] as const;

export type MetricKey = (typeof METRIC_KEYS)[number];

/**
 * What the door clicker counted, typed in after doors close. Nothing computes
 * these: no import carries them and the scanner is not integrated, so each
 * exists only as a person's entry. Sorority girls are let in free and counted
 * apart from door girls, and apart from free entries under a promo, so a
 * promo's cost never includes them.
 */
export const DOOR_METRICS = [
  "doorGirls",
  "doorGuys",
  "sororityGirls",
  "freeEntries",
] as const satisfies readonly MetricKey[];

export type DoorMetric = (typeof DOOR_METRICS)[number];

/**
 * The subset a chair can actually type a figure into.
 *
 * `ratio`, `approvalRate` and `automationRate` are derived from the others, so
 * they can be *flagged* but not *set* — overriding a quotient while leaving its
 * operands alone would produce a page that contradicts itself.
 */
export const OVERRIDABLE_METRICS = [
  "totalInvites",
  "approvedGuests",
  "approvedRevenue",
  "submittedRevenue",
  "walkInRevenue",
  "totalExpenses",
  "girls",
  "guys",
  ...DOOR_METRICS,
] as const satisfies readonly MetricKey[];

export type OverridableMetric = (typeof OVERRIDABLE_METRICS)[number];

/**
 * A figure a chair asserted, overriding whatever the import computed.
 *
 * A separate table rather than columns on `eventMetrics` because the two answer
 * different questions and both must survive: `eventMetrics` keeps what the data
 * said, this keeps what a person says is true. Re-importing rewrites the former
 * and never touches the latter, so an import can no longer silently erase a
 * correction — it can only disagree with it, visibly.
 *
 * This is the tool for events whose source data is wrong: import what is
 * reliable, flag what is not, and let a chair state the real figure if it ever
 * surfaces.
 */
export const eventMetricOverrides = pgTable(
  "event_metric_override",
  {
    id: id(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    /** An `OverridableMetric`. */
    metric: text("metric").notNull(),
    value: numeric("value", { precision: 12, scale: 2 }).notNull(),
    /** Why the chair believes this rather than the computed figure. */
    reason: text("reason"),
    setByUserId: text("set_by_user_id").references(() => users.id),
    setAt: timestamp("set_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (row) => [
    uniqueIndex("event_metric_override_event_metric_idx").on(
      row.eventId,
      row.metric,
    ),
  ],
);

/* ── Guests ──────────────────────────────────────────────────────────────── */

/**
 * One submission: a person and the people they are bringing.
 *
 * `source` is not decoration. Guest data arrives from a Google Form export
 * today, a Sheets URL sometimes, and — once a brother finishes it — a ticketing
 * system that owns the door scanner. CSV and Sheets are never removed: that
 * system is one brother's project, its lifespan is tied to his, and this app was
 * built to survive handover. See lib/ingest.
 *
 * The partial unique index on (eventId, source, sourceId) is what makes repeated
 * pushes idempotent. The ticketing system will resend — retries, backfills,
 * bugs — and duplicate guests on a door list is a real operational problem. CSV
 * rows carry a sourceId derived from the submission timestamp and email, so
 * re-importing the same file updates rather than doubles.
 */
export const guests = pgTable(
  "guest",
  {
    id: id(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    firstName: text("first_name"),
    lastName: text("last_name"),
    email: text("email"),
    guys: integer("guys").notNull().default(0),
    girls: integer("girls").notNull().default(0),
    /** As written on the form: misspelled, inconsistent, sometimes a handle. */
    invitedBy: text("invited_by"),
    /** Resolved against the roster where a confident match exists. */
    inviterBrotherId: text("inviter_brother_id").references(() => brothers.id),
    submittedPrice: numeric("submitted_price", { precision: 10, scale: 2 }),
    expectedPrice: numeric("expected_price", { precision: 10, scale: 2 }),
    status: guestStatus("status").notNull().default("PENDING"),
    /** Mechanical checks only. Never a judgement about a person. */
    flags: jsonb("flags").$type<string[]>(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),

    source: guestSource("source").notNull(),
    sourceId: text("source_id"),
    amountPaid: numeric("amount_paid", { precision: 10, scale: 2 }),
    paymentConfirmed: boolean("payment_confirmed").notNull().default(false),
    paymentConfirmedAt: timestamp("payment_confirmed_at", {
      withTimezone: true,
    }),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
    /**
     * How the row reached APPROVED. Historically the response sheet's A/M
     * column: `A` matched automatically, `M` meant money arrived but the amount
     * did not match the tariff and a human decided. Automation rate is
     * AUTO ÷ (AUTO + MANUAL), and every MANUAL row is a case the matcher should
     * eventually handle.
     */
    approvalMethod: approvalMethod("approval_method"),
    manualReason: text("manual_reason"),
    /** The original row, so a parsing mistake is recoverable without the file. */
    rawPayload: jsonb("raw_payload"),
    /**
     * When the row stopped being PENDING. Kept on the guest as well as in the
     * decision log because the question "how much of the queue was cleared
     * before the event" is a comparison against `event.date`, and that should
     * be one join, not a subquery.
     */
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedByUserId: text("decided_by_user_id").references(() => users.id),
    /**
     * Passed over rather than decided.
     *
     * Persisted rather than held in the page: triage happens in several sittings
     * across a week, on a phone as often as a laptop, and a skip that evaporates
     * on reload means the same ambiguous row stalls the chair twice.
     */
    skippedAt: timestamp("skipped_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (row) => [
    index("guest_event_idx").on(row.eventId),
    index("guest_event_status_idx").on(row.eventId, row.status),
    uniqueIndex("guest_event_source_id_idx")
      .on(row.eventId, row.source, row.sourceId)
      .where(sql`${row.sourceId} is not null`),
  ],
);

/* ── Handover ────────────────────────────────────────────────────────────── */

/**
 * An account the role or the app depends on, as data. The stack changes —
 * the first Vercel redeploy already outdated the checklist's copy — so the
 * accounts are rows a chair can add, edit and retire, and a handover reads its
 * account items from here. Completing one records the incoming chair as its
 * owner, which makes this list the chain of custody.
 */
export const accountKind = pgEnum("account_kind", ["APP", "ROLE"]);

export const externalAccounts = pgTable("external_account", {
  id: id(),
  name: text("name").notNull(),
  /** What it is for, in one line. */
  purpose: text("purpose").notNull(),
  /** APP: what the app runs on. ROLE: what the Social Chair runs the job with. */
  kind: accountKind("kind").notNull(),
  url: text("url"),
  notes: text("notes"),
  /** How to hand it over, in order. */
  handoverSteps: jsonb("handover_steps").$type<string[]>().notNull().default([]),
  /** The one thing that must not be missed, shown in bold. */
  handoverWarning: text("handover_warning"),
  ownerBrotherId: text("owner_brother_id").references(() => brothers.id),
  /** Set for seeded accounts: the key their old checklist item carried. */
  seedKey: text("seed_key").unique(),
  sortOrder: integer("sort_order").notNull().default(0),
  retiredAt: timestamp("retired_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * One change of Social Chair: created when a term names a different chair than
 * the term before it. Outgoing and incoming come from the terms, never from
 * text. Kept forever, newest first: ten years on, this is who handed what to
 * whom, and when.
 */
export const handovers = pgTable("handover", {
  id: id(),
  fromTermId: text("from_term_id")
    .notNull()
    .references(() => terms.id),
  toTermId: text("to_term_id")
    .notNull()
    .unique()
    .references(() => terms.id),
  outgoingBrotherId: text("outgoing_brother_id")
    .notNull()
    .references(() => brothers.id),
  incomingBrotherId: text("incoming_brother_id")
    .notNull()
    .references(() => brothers.id),
  createdAt: createdAt(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export const handoverItems = pgTable(
  "handover_item",
  {
    id: id(),
    handoverId: text("handover_id")
      .notNull()
      .references(() => handovers.id, { onDelete: "cascade" }),
    /** The template item it came from, or null for one the chair added. */
    templateKey: text("template_key"),
    /** Set for an account's item: completing it hands the account over. */
    accountId: text("account_id").references(() => externalAccounts.id),
    group: text("group").notNull(),
    title: text("title").notNull(),
    why: text("why").notNull().default(""),
    steps: jsonb("steps").$type<string[]>().notNull().default([]),
    warning: text("warning"),
    href: text("href"),
    sortOrder: integer("sort_order").notNull().default(0),
    done: boolean("done").notNull().default(false),
    doneAt: timestamp("done_at", { withTimezone: true }),
    doneByUserId: text("done_by_user_id").references(() => users.id),
    createdAt: createdAt(),
  },
  (row) => [index("handover_item_handover_idx").on(row.handoverId, row.sortOrder)],
);

/**
 * The AP password pool, synced from The Greens. **Nothing new is drawable until
 * an ADMIN approves it**: the source mixes usable names with entries unfit to
 * print on a screen, and that judgement stays a person's. A denied entry stays
 * denied across every sync — the denylist is these rows.
 */
export const greensStatus = pgEnum("greens_status", ["PENDING", "APPROVED", "DENIED"]);

export const greensEntries = pgTable("greens_entry", {
  id: id(),
  name: text("name").notNull(),
  /** Lower-case, single-spaced: the identity a resync matches on. */
  normalized: text("normalized").notNull().unique(),
  status: greensStatus("status").notNull().default("PENDING"),
  /** Still in the Drive document at the last sync. */
  inSource: boolean("in_source").notNull().default(true),
  /** Added by an ADMIN in the app: drawn at once, and pasted into the doc from Sync review. */
  addedInApp: boolean("added_in_app").notNull().default(false),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  decidedByUserId: text("decided_by_user_id").references(() => users.id),
});

/**
 * Who runs each outside system the app integrates with. A role in the copy, a
 * name in the data: the ticketing system's owner will graduate too.
 */
export const integrations = pgTable("integration", {
  key: text("key").primaryKey(),
  systemName: text("system_name"),
  url: text("url"),
  ownerBrotherId: text("owner_brother_id").references(() => brothers.id),
  /** For an owner who is not on the roster. */
  ownerName: text("owner_name"),
  ownerContact: text("owner_contact"),
  notes: text("notes"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedByUserId: text("updated_by_user_id").references(() => users.id),
});

/**
 * A Manual-canonical dataset the app still seeds from code: the hash of the
 * Manual section it was seeded from, and the hash the last sync saw. When they
 * differ, the app says so and names the command. Never silently out of date.
 */
export const seedBaselines = pgTable("seed_baseline", {
  key: text("key").primaryKey(),
  hash: text("hash").notNull(),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  currentHash: text("current_hash"),
  changedAt: timestamp("changed_at", { withTimezone: true }),
  /** A sentence for the chair when the Manual could not be read for this key; null when it could. */
  error: text("error"),
  /** "No app change needed": who took the Manual's changed text as the baseline, and when. */
  acknowledgedBy: text("acknowledged_by"),
  acknowledgedByUserId: text("acknowledged_by_user_id").references(() => users.id),
  acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
});

/**
 * A chair whose row left the Footprints table on purpose. Until a removal is
 * recorded here, a chair the board knows from the Manual stays on the chain
 * and his ideas stay as they were: a row missing from the table is a question
 * in Sync review, not a disappearance. Cleared when his row is back.
 */
export const footprintChairRemovals = pgTable("footprint_chair_removal", {
  /** "Br. First Last", as the Footprints table wrote it. */
  chair: text("chair").primaryKey(),
  reason: text("reason").notNull(),
  removedBy: text("removed_by"),
  removedByUserId: text("removed_by_user_id").references(() => users.id),
  removedAt: timestamp("removed_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Completion state for the handover checklist, scoped to the term being handed
 * over. A handover spans several sessions and several weeks, so it is persisted
 * rather than held in the page.
 */
export const handoverProgress = pgTable(
  "handover_progress",
  {
    id: id(),
    termId: text("term_id")
      .notNull()
      .references(() => terms.id, { onDelete: "cascade" }),
    /** Stable key from lib/seed-data/handover-items.ts, not a row id. */
    itemKey: text("item_key").notNull(),
    done: boolean("done").notNull().default(false),
    doneAt: timestamp("done_at", { withTimezone: true }),
    doneByUserId: text("done_by_user_id").references(() => users.id),
  },
  (row) => [
    uniqueIndex("handover_term_item_idx").on(row.termId, row.itemKey),
  ],
);

/**
 * A pre-doors check, ticked on the night. Items are defined in code
 * (`lib/seed-data/pre-doors-items.ts`) and keyed stably, like the handover.
 *
 * **Attribution is required, not optional.** The operator who taps is recorded,
 * but the brother who actually walked the floor or ran the drill is the one who
 * answers for it — and brothers never sign in, so they are named from the
 * roster. A row exists only while the item is done; clearing it deletes the row,
 * because "unticked" carries no history worth keeping and a stale attribution on
 * an undone item would read as a claim nobody made.
 */
export const preDoorsChecks = pgTable(
  "pre_doors_check",
  {
    id: id(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    itemKey: text("item_key").notNull(),
    brotherId: text("brother_id")
      .notNull()
      .references(() => brothers.id),
    checkedByUserId: text("checked_by_user_id").references(() => users.id),
    checkedAt: timestamp("checked_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (row) => [uniqueIndex("pre_doors_event_item_idx").on(row.eventId, row.itemKey)],
);

/**
 * An event's own pre-doors checklist, once it is edited. Until then the event
 * reads the standard (`lib/seed-data/pre-doors-items.ts`); the first edit
 * copies the standard here and applies to this event only.
 *
 * `computed` marks an item whose state the app derives — the roster filled —
 * which can be hidden for this event but never edited or ticked.
 */
export const eventPreDoorsItems = pgTable(
  "event_pre_doors_item",
  {
    id: id(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    /** The standard's key, or a new one for an item added to this event. Ticks point at it. */
    key: text("key").notNull(),
    title: text("title").notNull(),
    detail: text("detail").notNull().default(""),
    time: text("time"),
    owner: text("owner"),
    computed: boolean("computed").notNull().default(false),
    hidden: boolean("hidden").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    editedByUserId: text("edited_by_user_id").references(() => users.id),
  },
  (row) => [uniqueIndex("event_pre_doors_item_key_idx").on(row.eventId, row.key)],
);

/* ── Templates: global, edited in place, define the current standard ─────── */

export const appliesTo = pgEnum("applies_to", ["PARTY", "DARTY", "BOTH"]);

/**
 * The T−14 runway. `dayOffset` is negative days from the event date; resolving
 * it is plain subtraction, which is also what makes the Manual's Saturday rule
 * work by itself — a Saturday event shifts every prep weekday forward by one
 * without any special case. Weekday names are therefore derived from the
 * computed date and never stored here.
 *
 * The party runway is 15 days; the darty runway is 8. Nothing may assume a
 * fixed range.
 */
export const taskTemplates = pgTable("task_template", {
  id: id(),
  appliesTo: appliesTo("applies_to").notNull(),
  dayOffset: integer("day_offset").notNull(),
  /** Local 24h "HH:MM" in house time, or null for an all-day task. */
  timeOfDay: text("time_of_day"),
  title: text("title").notNull(),
  detail: text("detail"),
  defaultOwnerRole: text("default_owner_role"),
  isHardDeadline: boolean("is_hard_deadline").notNull().default(false),
  /** The darty runway is derived rather than documented — flagged in the UI. */
  isProvisional: boolean("is_provisional").notNull().default(false),
  /** A `TaskLink` from lib/seed-data/task-templates.ts, or null. */
  link: text("link"),
  /** Publishing something: ticking it offers to log the post. */
  isPost: boolean("is_post").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  /** Removed from the standard: kept, never deleted. */
  retiredAt: timestamp("retired_at", { withTimezone: true }),
});

export const jobPostTemplates = pgTable("job_post_template", {
  id: id(),
  area: text("area").notNull(),
  name: text("name").notNull(),
  /** The MINIMUM, despite the name (kept: see AGENTS.md, Known pitfalls). The Manual's range read as its floor; 0 when its condition lets it go unfilled. */
  brothersRequired: integer("brothers_required").notNull().default(1),
  /** The most: the top of the Manual's range, or the minimum when it gives one number. */
  brothersMax: integer("brothers_max").notNull().default(1),
  /** The Manual's own condition, as written: "4 at close", "if needed". Empty when none. */
  brothersNote: text("brothers_note").notNull().default(""),
  description: text("description"),
  appliesTo: appliesTo("applies_to").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  /** Removed from the standard: kept, never deleted, so a removal can be undone. */
  retiredAt: timestamp("retired_at", { withTimezone: true }),
});

/**
 * The house risk calls — Cover Cover Cover, Exit Exit Exit, Code Red.
 * Seeded from lib/seed-data/risk-calls.ts, then edited in Settings → Standards
 * with a Change Log line, like the runway: `db:reseed-risk-calls` refuses once
 * edited.
 */
export const riskCalls = pgTable("risk_call", {
  id: id(),
  /** A `RiskCallKey`. Cover Cover Cover is shown with its guests-may-leave line by key. */
  key: text("key").notNull().unique(),
  call: text("call").notNull(),
  meaning: text("meaning").notNull(),
  action: text("action").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  /** Removed from the standard: kept, never deleted. */
  retiredAt: timestamp("retired_at", { withTimezone: true }),
});

export const pricingRuleTemplates = pgTable("pricing_rule_template", {
  id: id(),
  label: text("label").notNull(),
  unitPrice: numeric("unit_price", { precision: 10, scale: 2 }).notNull(),
  /** Which submission field the unit price multiplies: "guys" or "girls". */
  appliesToField: text("applies_to_field").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  /** Removed from the standard: kept, never deleted. */
  retiredAt: timestamp("retired_at", { withTimezone: true }),
});

/* ── Snapshots and per-event work ────────────────────────────────────────── */

/**
 * Copied from the templates when the event is created. A future chair changing
 * the tariff or restructuring the roster must not retroactively rewrite what
 * past events charged or how they were staffed.
 */
export const eventJobPosts = pgTable("event_job_post", {
  id: id(),
  eventId: text("event_id")
    .notNull()
    .references(() => events.id, { onDelete: "cascade" }),
  area: text("area").notNull(),
  name: text("name").notNull(),
  /** The MINIMUM, despite the name (kept: see AGENTS.md, Known pitfalls). The Manual's range read as its floor; 0 when its condition lets it go unfilled. */
  brothersRequired: integer("brothers_required").notNull().default(1),
  /** The most: the top of the Manual's range, or the minimum when it gives one number. */
  brothersMax: integer("brothers_max").notNull().default(1),
  /** The Manual's own condition, as written: "4 at close", "if needed". Empty when none. */
  brothersNote: text("brothers_note").notNull().default(""),
  description: text("description"),
  sortOrder: integer("sort_order").notNull().default(0),
  /** Set when this event's copy was edited in the app; null for the snapshot as created. */
  editedAt: timestamp("edited_at", { withTimezone: true }),
  editedByUserId: text("edited_by_user_id").references(() => users.id),
});

export const eventPricingRules = pgTable("event_pricing_rule", {
  id: id(),
  eventId: text("event_id")
    .notNull()
    .references(() => events.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  unitPrice: numeric("unit_price", { precision: 10, scale: 2 }).notNull(),
  appliesToField: text("applies_to_field").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const tasks = pgTable(
  "task",
  {
    id: id(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    /** Kept alongside dueAt so the timeline can group by T-date cheaply. */
    dayOffset: integer("day_offset").notNull(),
    timeOfDay: text("time_of_day"),
    title: text("title").notNull(),
    detail: text("detail"),
    dueAt: timestamp("due_at", { withTimezone: true }),
    ownerBrotherId: text("owner_brother_id").references(() => brothers.id),
    done: boolean("done").notNull().default(false),
    doneAt: timestamp("done_at", { withTimezone: true }),
    isHardDeadline: boolean("is_hard_deadline").notNull().default(false),
    isProvisional: boolean("is_provisional").notNull().default(false),
    /** Snapshotted from the template: where this task's work happens. */
    link: text("link"),
    /** Publishing something: ticking it offers to log the post. */
    isPost: boolean("is_post").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    /** Set when this event's copy was edited in the app; null for the snapshot as created. */
    editedAt: timestamp("edited_at", { withTimezone: true }),
    editedByUserId: text("edited_by_user_id").references(() => users.id),
  },
  (t) => [index("task_event_offset_idx").on(t.eventId, t.dayOffset)],
);

export const postChannel = pgEnum("post_channel", ["INSTAGRAM_POST", "INSTAGRAM_STORY", "INSTAGRAM_REEL", "DM_PUSH", "POSTER"]);

/**
 * When a promotion went out. Guests' submission times say when people
 * submitted, not what made them; logging each post is how the app starts to
 * learn which posts move invites. App-only.
 */
export const eventPosts = pgTable(
  "event_post",
  {
    id: id(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    channel: postChannel("channel").notNull(),
    postedAt: timestamp("posted_at", { withTimezone: true }).notNull(),
    link: text("link"),
    /** The timeline task it was logged from, if any. */
    taskId: text("task_id").references(() => tasks.id, { onDelete: "set null" }),
    createdByUserId: text("created_by_user_id").references(() => users.id),
    createdAt: createdAt(),
  },
  (p) => [index("event_post_event_idx").on(p.eventId, p.postedAt)],
);

export type EventPost = typeof eventPosts.$inferSelect;

export const tacticType = pgEnum("tactic_type", ["FREE_ENTRY", "DISCOUNT", "EARLY_BIRD", "DRINK_DEAL", "OTHER"]);
export const tacticTarget = pgEnum("tactic_target", ["GIRLS", "GUYS", "EVERYONE"]);
export const tacticVerdict = pgEnum("tactic_verdict", ["WORKED", "DIDNT_WORK", "UNCLEAR"]);

/**
 * A tactic tried at one party: a promo or a trick, written down as a bet before
 * doors open and judged after, so what worked and what did not reaches the
 * next chairs. App-only, and kept forever: a failure is the most useful row.
 *
 * The hypothesis (`hypothesis`, the target metric, kind and value) and the
 * baseline events lock once the event's doors open, in the server action, so
 * the bet cannot be rewritten after the result is known. `costPerUse` is
 * snapshotted at creation from the event's own pricing, per the snapshot rule.
 * "Recorded after the party" is not stored: it is `createdAt` after doors.
 * `targetMetric` and `targetKind` are text validated against `lib/tactics.ts`,
 * so a new measure is a code change and not a migration.
 */
export const tactics = pgTable(
  "tactic",
  {
    id: id(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    type: tacticType("type").notNull(),
    /** As the chair writes it: "first 100 girls in free". */
    description: text("description").notNull(),
    target: tacticTarget("target").notNull(),
    /** How many the promo covers at most, when it has a cap. */
    cap: integer("cap"),
    /** When the promo window closes, house time. */
    windowEndsAt: timestamp("window_ends_at", { withTimezone: true }),
    announcedOn: date("announced_on"),
    /** The channel, as the chair names it: an Instagram story, a poster. */
    announcedVia: text("announced_via"),
    costPerUse: numeric("cost_per_use", { precision: 10, scale: 2 }),
    hypothesis: text("hypothesis").notNull(),
    targetMetric: text("target_metric").notNull(),
    targetKind: text("target_kind").notNull(),
    targetValue: numeric("target_value", { precision: 12, scale: 2 }).notNull(),
    /** The events it is compared with. Default: the last three completed events of the same type before it. */
    baselineEventIds: jsonb("baseline_event_ids").$type<string[]>().notNull().default([]),
    resultNotes: text("result_notes"),
    verdict: tacticVerdict("verdict"),
    verdictReason: text("verdict_reason"),
    decidedByUserId: text("decided_by_user_id").references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdByUserId: text("created_by_user_id").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("tactic_event_idx").on(t.eventId, t.createdAt)],
);

export type Tactic = typeof tactics.$inferSelect;

export const metricFormat = pgEnum("metric_format", ["NUMBER", "PERCENT", "CURRENCY"]);

/**
 * A chair's own metric: a formula over each event's figures, parsed by
 * `lib/formula.ts` — never evaluated as code. Shown beside the built-in
 * figures; retired rather than deleted. App-only.
 */
export const customMetrics = pgTable("custom_metric", {
  id: id(),
  name: text("name").notNull(),
  formula: text("formula").notNull(),
  format: metricFormat("format").notNull().default("NUMBER"),
  sortOrder: integer("sort_order").notNull().default(0),
  retiredAt: timestamp("retired_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedByUserId: text("updated_by_user_id").references(() => users.id),
});

export type CustomMetric = typeof customMetrics.$inferSelect;

/**
 * A brother on a post for a shift.
 *
 * Unique on (post, shift, brother) so the same brother cannot be added twice to
 * one cell. Being on two different posts in the same shift is a **double
 * booking** — flagged in the UI rather than blocked, because the chair
 * sometimes needs to do it knowingly while filling gaps.
 */
export const assignments = pgTable(
  "assignment",
  {
    id: id(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    eventJobPostId: text("event_job_post_id")
      .notNull()
      .references(() => eventJobPosts.id, { onDelete: "cascade" }),
    shiftId: text("shift_id")
      .notNull()
      .references(() => shifts.id, { onDelete: "cascade" }),
    brotherId: text("brother_id")
      .notNull()
      .references(() => brothers.id),
    createdAt: createdAt(),
  },
  (row) => [
    uniqueIndex("assignment_post_shift_brother_idx").on(
      row.eventJobPostId,
      row.shiftId,
      row.brotherId,
    ),
    index("assignment_event_idx").on(row.eventId),
  ],
);

export const shifts = pgTable("shift", {
  id: id(),
  eventId: text("event_id")
    .notNull()
    .references(() => events.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

/* ── Stock: what the chapter consumes ───────────────────────────────────── */

export const stockCategory = pgEnum("stock_category", ["SPIRIT", "MIXER", "SUPPLY"]);
/** The base unit a quantity is stored in. Display converts to purchase units. */
export const stockUnit = pgEnum("stock_unit", ["ML", "COUNT"]);
export const stockMovementKind = pgEnum("stock_movement_kind", [
  "PURCHASE",
  "USED",
  "COUNT",
  "CORRECTION",
]);

/**
 * Something the chapter uses up at a party. Durable equipment is not here — it
 * is `equipmentItems`, below.
 *
 * App-owned and editable, but **never hard-deleted**: the ledger points here.
 * Deactivate instead.
 */
export const stockItems = pgTable("stock_item", {
  id: id(),
  name: text("name").notNull().unique(),
  category: stockCategory("category").notNull(),
  unit: stockUnit("unit").notNull(),
  /** Singular: "bottle", "roll". */
  purchaseUnit: text("purchase_unit").notNull(),
  /** Base units per purchase unit: 750 for a 750 mL bottle, 1 for a cup. */
  unitSize: integer("unit_size").notNull(),
  /**
   * For a spirit, its key in `lib/beverage.ts` `PRODUCTS` — where ABV, size
   * and price already live, so planning can draw on stock without a second copy.
   */
  product: text("product"),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

/**
 * The ledger. Stock on hand is the latest COUNT plus every movement after it,
 * never a number edited in place.
 *
 * `quantity` is in the item's base unit. PURCHASE and USED are positive and
 * signed by their kind; CORRECTION is signed; COUNT is the absolute amount
 * physically there, with `expected` — what the ledger said at that moment —
 * frozen beside it, so the variance is a record, not a recomputation.
 */
export const stockMovements = pgTable(
  "stock_movement",
  {
    id: id(),
    itemId: text("item_id")
      .notNull()
      .references(() => stockItems.id),
    eventId: text("event_id").references(() => events.id, { onDelete: "set null" }),
    kind: stockMovementKind("kind").notNull(),
    quantity: integer("quantity").notNull(),
    expected: integer("expected"),
    note: text("note"),
    recordedByUserId: text("recorded_by_user_id").references(() => users.id),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (row) => [
    index("stock_movement_item_idx").on(row.itemId, row.recordedAt),
    index("stock_movement_event_idx").on(row.eventId),
  ],
);

/* ── Equipment ───────────────────────────────────────────────────────────── */

export const equipmentCondition = pgEnum("equipment_condition", ["GOOD", "WORN", "BROKEN", "LOST"]);
export const equipmentChangeKind = pgEnum("equipment_change_kind", [
  "ADDED",
  "USED",
  "BROKEN",
  "LOST",
  "RECOUNTED",
  "EDITED",
  "RETIRED",
  "RESTORED",
]);

/**
 * What the house owns and keeps: stages, barriers, lights, the decorations by
 * party theme. App-owned, like stock; the Drive equipment docs are retired.
 *
 * `quantity` is how many are usable now; null is unknown, never zero. It moves
 * only with a row in `equipmentChanges`, so the history explains every figure.
 * **Retired, never deleted**: the history points here.
 */
export const equipmentItems = pgTable(
  "equipment_item",
  {
    id: id(),
    name: text("name").notNull(),
    /** "General", or the party theme it was bought for. */
    theme: text("theme").notNull().default("General"),
    quantity: integer("quantity"),
    location: text("location"),
    condition: equipmentCondition("condition").notNull().default("GOOD"),
    retiredAt: timestamp("retired_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (row) => [uniqueIndex("equipment_item_theme_name_idx").on(row.theme, row.name)],
);

/**
 * Every change to an item, with who and when. `quantity` is the amount the
 * change names (added, used, broken, lost, or the recount itself), and
 * `quantityAfter` and `condition` what the item stood at once it was recorded,
 * so the history reads without replaying it. An edit's `note` says what moved.
 */
export const equipmentChanges = pgTable(
  "equipment_change",
  {
    id: id(),
    itemId: text("item_id")
      .notNull()
      .references(() => equipmentItems.id),
    eventId: text("event_id").references(() => events.id, { onDelete: "set null" }),
    kind: equipmentChangeKind("kind").notNull(),
    quantity: integer("quantity"),
    quantityAfter: integer("quantity_after"),
    condition: equipmentCondition("condition").notNull(),
    note: text("note"),
    recordedByUserId: text("recorded_by_user_id").references(() => users.id),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (row) => [index("equipment_change_item_idx").on(row.itemId, row.recordedAt)],
);

/**
 * The rental shop list: what a one- and a two-floor party needs. The pull
 * list rents the difference between this and what the house owns. Null is not
 * needed at that scale. Retired, never deleted.
 */
export const rentalRequirements = pgTable("rental_requirement", {
  id: id(),
  name: text("name").notNull().unique(),
  qtyOneFloor: integer("qty_one_floor"),
  qtyTwoFloor: integer("qty_two_floor"),
  sortOrder: integer("sort_order").notNull().default(0),
  retiredAt: timestamp("retired_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedByUserId: text("updated_by_user_id").references(() => users.id),
});

/**
 * Bytes, as Postgres `bytea`. Written as `\x` hex text, which Postgres reads
 * as bytea, so the Neon HTTP driver needs no binary support; read back from
 * hex text or a Buffer, whichever the driver hands over.
 */
const bytea = customType<{ data: Buffer; driverData: string | Buffer }>({
  dataType: () => "bytea",
  toDriver: (value) => `\\x${value.toString("hex")}`,
  fromDriver: (value) => (Buffer.isBuffer(value) ? value : Buffer.from(String(value).replace(/^\\x/, ""), "hex")),
});

/**
 * A photo of something the house owns: an equipment item or a stock item, so a
 * new chair can see what is in the attic. Up to three per item, one the main.
 *
 * **In the database, not in Vercel Blob:** Blob storage belongs to the Vercel
 * account, and the outgoing chair's project is deleted at every handover. The
 * database is what survives. Each photo was redrawn in the browser before
 * upload (about 1,280 px, about 200 KB), which also strips the location data a
 * phone embeds; `thumb` is a small JPEG for lists, pull lists and the report.
 * Kept when the item is retired.
 */
export const itemPhotos = pgTable(
  "item_photo",
  {
    id: id(),
    equipmentItemId: text("equipment_item_id").references(() => equipmentItems.id),
    stockItemId: text("stock_item_id").references(() => stockItems.id),
    image: bytea("image").notNull(),
    /** "image/webp" or "image/jpeg": what the browser could encode. */
    mime: text("mime").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    thumb: bytea("thumb").notNull(),
    /** The image and the thumbnail together, for the storage count. */
    bytes: integer("bytes").notNull(),
    isMain: boolean("is_main").notNull().default(false),
    createdByUserId: text("created_by_user_id").references(() => users.id),
    createdAt: createdAt(),
  },
  (row) => [
    index("item_photo_equipment_idx").on(row.equipmentItemId),
    index("item_photo_stock_idx").on(row.stockItemId),
    check("item_photo_one_owner", sql`(${row.equipmentItemId} is null) <> (${row.stockItemId} is null)`),
    // One main photo per item, at most.
    uniqueIndex("item_photo_equipment_main_idx").on(row.equipmentItemId).where(sql`${row.isMain}`),
    uniqueIndex("item_photo_stock_main_idx").on(row.stockItemId).where(sql`${row.isMain}`),
  ],
);

export type EquipmentCondition = (typeof equipmentCondition.enumValues)[number];
export type EquipmentChangeKind = (typeof equipmentChangeKind.enumValues)[number];

/* ── Summertime Planning ─────────────────────────────────────────────────── */

export const ideaStatus = pgEnum("idea_status", ["OPEN", "PLANNED", "IN_PROGRESS", "DONE", "DROPPED"]);
/** From the Footprints advice: every idea makes a party look better, or run better. */
export const ideaKind = pgEnum("idea_kind", ["SPECTACLE", "SYSTEM"]);
export const ideaSource = pgEnum("idea_source", ["MANUAL", "APP"]);

/**
 * An idea on the board. The Manual's Footprints table is canonical for the
 * ideas it holds: each bolded title in a chair's "Unfinished Projects" cell is
 * one idea, its text refreshed from every sync. The app owns everything else —
 * status, tags, the term that planned it and the term that finished it.
 *
 * **The text is kept, not just the status.** An idea a chair finishes moves in
 * the Manual from Unfinished Projects to Your Unique Footprint, out of the
 * column the parser reads. It must stay on the board as done, credited to the
 * term that finished it — so the row keeps what it said.
 *
 * `key` is a slug of the title, so a resync never orphans a status. An idea
 * that leaves the column without being done is flagged, not silently lost:
 * probably a rename, which the chair matches to its new title.
 */
export const ideas = pgTable("idea", {
  id: id(),
  key: text("key").notNull().unique(),
  source: ideaSource("source").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  /** "Br. First Last" — who proposed it; from the Manual row, or the chair who added it. */
  chair: text("chair"),
  chairClass: text("chair_class"),
  /** The academic years served, comma-separated, as the Manual writes the reign. */
  reign: text("reign"),
  /** In an Unfinished Projects cell as of the last sync. Always false for APP ideas. */
  inManual: boolean("in_manual").notNull().default(false),
  status: ideaStatus("status").notNull().default("OPEN"),
  /** Null until tagged: every idea is one or the other, and an untagged one says so. */
  kind: ideaKind("kind"),
  areas: jsonb("areas").$type<string[]>().notNull().default([]),
  plannedTermId: text("planned_term_id").references(() => terms.id),
  doneTermId: text("done_term_id").references(() => terms.id),
  ownerBrotherId: text("owner_brother_id").references(() => brothers.id),
  targetEventId: text("target_event_id").references(() => events.id, { onDelete: "set null" }),
  note: text("note"),
  /** A rename resolved: this key's status moved to that one. Hidden from the board. */
  mergedIntoKey: text("merged_into_key"),
  /**
   * How an idea that left a chair's Unfinished column was settled: DONE (and
   * credited), RENAMED (its status carried to the new entry, `mergedIntoKey`),
   * or DROPPED, with the reason. Who chose and when. Null while it waits, marked
   * "no longer in the Manual" on the board.
   */
  /**
   * Tags are the chair's to decide. Null: the kind and areas are the app's
   * suggestion, from its rules, and the board says so until someone confirms
   * or edits them. A sync never changes tags a person has confirmed.
   */
  tagsConfirmedAt: timestamp("tags_confirmed_at", { withTimezone: true }),
  tagsConfirmedByUserId: text("tags_confirmed_by_user_id").references(() => users.id),
  settledAs: text("settled_as"),
  settledReason: text("settled_reason"),
  settledByUserId: text("settled_by_user_id").references(() => users.id),
  settledAt: timestamp("settled_at", { withTimezone: true }),
  updatedByUserId: text("updated_by_user_id").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
  createdAt: createdAt(),
});

/**
 * The areas an idea can be tagged with: data a chair extends from the board,
 * not a list fixed in code. `keywords` are the words the tag suggestions look
 * for in a new idea's title and text, beside the area's own name.
 */
export const ideaAreas = pgTable("idea_area", {
  name: text("name").primaryKey(),
  keywords: jsonb("keywords").$type<string[]>().notNull().default([]),
  sortOrder: integer("sort_order").notNull().default(0),
  createdByUserId: text("created_by_user_id").references(() => users.id),
  createdAt: createdAt(),
});

/**
 * The summer checklist, per term. Items are defined in code
 * (`lib/seed-data/summer-items.ts`) and keyed stably, like the handover.
 */
export const summerProgress = pgTable(
  "summer_progress",
  {
    id: id(),
    termId: text("term_id")
      .notNull()
      .references(() => terms.id, { onDelete: "cascade" }),
    itemKey: text("item_key").notNull(),
    done: boolean("done").notNull().default(false),
    doneAt: timestamp("done_at", { withTimezone: true }),
    doneByUserId: text("done_by_user_id").references(() => users.id),
    ownerBrotherId: text("owner_brother_id").references(() => brothers.id),
  },
  (row) => [uniqueIndex("summer_term_item_idx").on(row.termId, row.itemKey)],
);

/**
 * Notes from a summer meeting — exec, Br. Risk, Br. Marketing, the previous
 * chairs, the Rush Chair. Each is attributed to the brother met and dated, and
 * attaches to the plan section its meeting concerns: Br. Risk's notes appear
 * under Risk. Several per meeting: the exec is rarely met once.
 */
export const meetingNotes = pgTable(
  "meeting_note",
  {
    id: id(),
    termId: text("term_id")
      .notNull()
      .references(() => terms.id, { onDelete: "cascade" }),
    itemKey: text("item_key").notNull(),
    brotherId: text("brother_id").references(() => brothers.id),
    metOn: date("met_on").notNull(),
    notes: text("notes").notNull(),
    createdByUserId: text("created_by_user_id").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
  },
  (row) => [index("meeting_note_term_idx").on(row.termId)],
);

/**
 * The year's plan: one per term, app-owned like the roster, a working
 * document the chair edits all summer. Read-only once its term is past, so a
 * returning chair can set it beside what happened.
 *
 * Free text per section, plus the two structured ones: the calendar and the
 * targets. Innovations are not stored here — they are the ideas planned for
 * this term, so adopting an idea on the board is adding it to the plan.
 */
export const termPlans = pgTable("term_plan", {
  id: id(),
  termId: text("term_id")
    .notNull()
    .unique()
    .references(() => terms.id, { onDelete: "cascade" }),
  sections: jsonb("sections").$type<Record<string, string>>().notNull().default({}),
  calendar: jsonb("calendar")
    .$type<
      {
        slot: string;
        date: string | null;
        theme: string;
        themeFixed: boolean;
        floors: "ONE" | "TWO";
        type: "PARTY" | "DARTY";
        eventId: string | null;
      }[]
    >()
    .notNull()
    .default([]),
  targets: jsonb("targets")
    .$type<{ metric: string; target: string; custom: boolean }[]>()
    .notNull()
    .default([]),
  updatedByUserId: text("updated_by_user_id").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
  createdAt: createdAt(),
});

/* ── Relations ───────────────────────────────────────────────────────────── */

export const brotherRelations = relations(brothers, ({ many }) => ({
  termsAsSocialChair: many(terms),
  users: many(users),
}));

export const termRelations = relations(terms, ({ one, many }) => ({
  socialChair: one(brothers, {
    fields: [terms.socialChairBrotherId],
    references: [brothers.id],
  }),
  events: many(events),
}));

export const accessRequestRelations = relations(accessRequests, ({ one }) => ({
  decidedBy: one(users, {
    fields: [accessRequests.decidedByUserId],
    references: [users.id],
  }),
}));

export const userRelations = relations(users, ({ one }) => ({
  brother: one(brothers, {
    fields: [users.brotherId],
    references: [brothers.id],
  }),
}));

export const eventRelations = relations(events, ({ one, many }) => ({
  term: one(terms, { fields: [events.termId], references: [terms.id] }),
  metrics: one(eventMetrics, {
    fields: [events.id],
    references: [eventMetrics.eventId],
  }),
  tasks: many(tasks),
  shifts: many(shifts),
  jobPosts: many(eventJobPosts),
  pricingRules: many(eventPricingRules),
  guests: many(guests),
  metricOverrides: many(eventMetricOverrides),
  tactics: many(tactics),
}));

export const tacticRelations = relations(tactics, ({ one }) => ({
  event: one(events, { fields: [tactics.eventId], references: [events.id] }),
  createdBy: one(users, { fields: [tactics.createdByUserId], references: [users.id], relationName: "tacticCreatedBy" }),
  decidedBy: one(users, { fields: [tactics.decidedByUserId], references: [users.id], relationName: "tacticDecidedBy" }),
}));

/**
 * People who must not be admitted.
 *
 * Matched on email and on name, both normalised, because a form is typed by
 * hand. A `BANNED` flag never rejects anything by itself — it routes the row to
 * a human with the reason attached, which is the only safe treatment for a list
 * that one person maintains from memory.
 *
 * **The app's list is canonical**: built here from empty, and
 * queried by triage and by the ticketing scanner through `/api/banned/check`.
 *
 * **Who reported it is not recorded**, deliberately — a report has to be safe
 * to make, and it protects the brother who saw it. The row carries what
 * happened and when, never who said so.
 *
 * **Which admin decided is recorded.** A ban shuts someone out of every future
 * party, so entering it and lifting it are auditable, like `invitedBy` on
 * access: `addedByUserId` and `removedByUserId` are operators, not witnesses.
 *
 * **Never hard-deleted.** Lifting a ban sets `removedAt` with a reason; the row
 * stays as the record that the ban existed.
 */
export const bannedPeople = pgTable(
  "banned_person",
  {
    id: id(),
    name: text("name").notNull(),
    email: text("email"),
    reason: text("reason").notNull(),
    /** When it happened, which is not when it was typed in. */
    incidentOn: date("incident_on"),
    eventId: text("event_id").references(() => events.id, { onDelete: "set null" }),
    /** The admin who entered the ban. */
    addedByUserId: text("added_by_user_id").references(() => users.id),
    addedAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
    /** The admin who lifted it. */
    removedByUserId: text("removed_by_user_id").references(() => users.id),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedReason: text("removed_reason"),
  },
  (row) => [index("banned_person_name_idx").on(row.name)],
);

/**
 * Who chases an inviter's unpaid guests, where it isn't obvious.
 *
 * Most inviters are brothers, so the owner is the inviter. The chapter Instagram
 * account is the exception, and it is reliably the largest single debtor — $450
 * of Halloween Night's $1,710. Nobody is on the hook for it by construction, so by default
 * it goes uncollected every event.
 *
 * Scoped to the **term**, not the event: who looks after the channel is a
 * standing arrangement for the year, and making a chair reassign it before every
 * event is how it stops being assigned at all.
 */
export const chaseOwners = pgTable(
  "chase_owner",
  {
    id: id(),
    termId: text("term_id")
      .notNull()
      .references(() => terms.id, { onDelete: "cascade" }),
    /** Normalised inviter name, matching how the unpaid list groups. */
    inviterKey: text("inviter_key").notNull(),
    /** As written on the form, for display. */
    inviterLabel: text("inviter_label").notNull(),
    brotherId: text("brother_id")
      .notNull()
      .references(() => brothers.id),
    assignedByUserId: text("assigned_by_user_id").references(() => users.id),
    assignedAt: createdAt(),
  },
  (row) => [
    uniqueIndex("chase_owner_term_inviter_idx").on(row.termId, row.inviterKey),
  ],
);

export const triageAction = pgEnum("triage_action", [
  "APPROVE",
  "REJECT",
  "SKIP",
  "UNDO",
]);

/**
 * Every triage decision, with how long it took.
 *
 * This feature exists to fix throughput, so it measures throughput: median
 * seconds per decision, rows cleared per sitting, and how much of the queue was
 * cleared before doors. If those numbers do not move, the design did not work,
 * and that should be discoverable rather than assumed.
 *
 * `elapsedMs` is null for the first decision of a sitting and for any gap long
 * enough to mean the chair walked away — a median poisoned by lunch breaks
 * measures nothing.
 */
export const triageDecisions = pgTable(
  "triage_decision",
  {
    id: id(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    guestId: text("guest_id")
      .notNull()
      .references(() => guests.id, { onDelete: "cascade" }),
    action: triageAction("action").notNull(),
    /** The batch it was decided in, so throughput can be read per flag type. */
    flag: text("flag"),
    /** True when it was part of a range decided in one gesture. */
    bulk: boolean("bulk").notNull().default(false),
    elapsedMs: integer("elapsed_ms"),
    userId: text("user_id").references(() => users.id),
    decidedAt: createdAt(),
  },
  (row) => [index("triage_decision_event_idx").on(row.eventId)],
);

export const bannedPersonRelations = relations(bannedPeople, ({ one }) => ({
  event: one(events, { fields: [bannedPeople.eventId], references: [events.id] }),
}));

export const externalAccountRelations = relations(externalAccounts, ({ one }) => ({
  owner: one(brothers, { fields: [externalAccounts.ownerBrotherId], references: [brothers.id] }),
}));

export const handoverRelations = relations(handovers, ({ one, many }) => ({
  fromTerm: one(terms, { fields: [handovers.fromTermId], references: [terms.id], relationName: "handoverFrom" }),
  toTerm: one(terms, { fields: [handovers.toTermId], references: [terms.id], relationName: "handoverTo" }),
  outgoing: one(brothers, { fields: [handovers.outgoingBrotherId], references: [brothers.id], relationName: "handoverOutgoing" }),
  incoming: one(brothers, { fields: [handovers.incomingBrotherId], references: [brothers.id], relationName: "handoverIncoming" }),
  items: many(handoverItems),
}));

export const handoverItemRelations = relations(handoverItems, ({ one }) => ({
  handover: one(handovers, { fields: [handoverItems.handoverId], references: [handovers.id] }),
  account: one(externalAccounts, { fields: [handoverItems.accountId], references: [externalAccounts.id] }),
  doneBy: one(users, { fields: [handoverItems.doneByUserId], references: [users.id] }),
}));

export const integrationRelations = relations(integrations, ({ one }) => ({
  owner: one(brothers, { fields: [integrations.ownerBrotherId], references: [brothers.id] }),
}));

export const summerProgressRelations = relations(summerProgress, ({ one }) => ({
  owner: one(brothers, { fields: [summerProgress.ownerBrotherId], references: [brothers.id] }),
}));

export const meetingNoteRelations = relations(meetingNotes, ({ one }) => ({
  brother: one(brothers, { fields: [meetingNotes.brotherId], references: [brothers.id] }),
}));

export const chaseOwnerRelations = relations(chaseOwners, ({ one }) => ({
  term: one(terms, { fields: [chaseOwners.termId], references: [terms.id] }),
  brother: one(brothers, {
    fields: [chaseOwners.brotherId],
    references: [brothers.id],
  }),
}));

export const guestRelations = relations(guests, ({ one }) => ({
  event: one(events, { fields: [guests.eventId], references: [events.id] }),
  inviter: one(brothers, {
    fields: [guests.inviterBrotherId],
    references: [brothers.id],
  }),
}));

export const taskRelations = relations(tasks, ({ one }) => ({
  event: one(events, { fields: [tasks.eventId], references: [events.id] }),
  owner: one(brothers, {
    fields: [tasks.ownerBrotherId],
    references: [brothers.id],
  }),
}));

export const shiftRelations = relations(shifts, ({ one }) => ({
  event: one(events, { fields: [shifts.eventId], references: [events.id] }),
}));

export const eventJobPostRelations = relations(
  eventJobPosts,
  ({ one, many }) => ({
    event: one(events, {
      fields: [eventJobPosts.eventId],
      references: [events.id],
    }),
    assignments: many(assignments),
  }),
);

export const assignmentRelations = relations(assignments, ({ one }) => ({
  event: one(events, { fields: [assignments.eventId], references: [events.id] }),
  post: one(eventJobPosts, {
    fields: [assignments.eventJobPostId],
    references: [eventJobPosts.id],
  }),
  shift: one(shifts, {
    fields: [assignments.shiftId],
    references: [shifts.id],
  }),
  brother: one(brothers, {
    fields: [assignments.brotherId],
    references: [brothers.id],
  }),
}));

export const eventPricingRuleRelations = relations(
  eventPricingRules,
  ({ one }) => ({
    event: one(events, {
      fields: [eventPricingRules.eventId],
      references: [events.id],
    }),
  }),
);

export const eventMetricsRelations = relations(eventMetrics, ({ one }) => ({
  event: one(events, {
    fields: [eventMetrics.eventId],
    references: [events.id],
  }),
}));

export const eventMetricOverrideRelations = relations(
  eventMetricOverrides,
  ({ one }) => ({
    event: one(events, {
      fields: [eventMetricOverrides.eventId],
      references: [events.id],
    }),
    setBy: one(users, {
      fields: [eventMetricOverrides.setByUserId],
      references: [users.id],
    }),
  }),
);

export type Brother = typeof brothers.$inferSelect;
export type Term = typeof terms.$inferSelect;
export type Event = typeof events.$inferSelect;
export type EventMetrics = typeof eventMetrics.$inferSelect;
export type EventMetricOverride = typeof eventMetricOverrides.$inferSelect;
export type Settings = typeof settings.$inferSelect;
export type HandoverProgress = typeof handoverProgress.$inferSelect;
export type AllowedEmail = typeof allowedEmails.$inferSelect;
export type AccessRequest = typeof accessRequests.$inferSelect;
export type AccessRequestStatus =
  (typeof accessRequestStatus.enumValues)[number];
export type User = typeof users.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type Shift = typeof shifts.$inferSelect;
export type TaskTemplate = typeof taskTemplates.$inferSelect;
export type JobPostTemplate = typeof jobPostTemplates.$inferSelect;
export type PricingRuleTemplate = typeof pricingRuleTemplates.$inferSelect;
export type EventJobPost = typeof eventJobPosts.$inferSelect;
export type Assignment = typeof assignments.$inferSelect;
export type EventPricingRule = typeof eventPricingRules.$inferSelect;
export type BannedPerson = typeof bannedPeople.$inferSelect;
export type ChaseOwner = typeof chaseOwners.$inferSelect;
export type TriageDecision = typeof triageDecisions.$inferSelect;
export type TriageAction = (typeof triageAction.enumValues)[number];
export type Guest = typeof guests.$inferSelect;
export type NewGuest = typeof guests.$inferInsert;
export type GuestSource = (typeof guestSource.enumValues)[number];
export type GuestStatus = (typeof guestStatus.enumValues)[number];
export type ApprovalMethod = (typeof approvalMethod.enumValues)[number];
export type EventType = (typeof eventType.enumValues)[number];
export type EventFloors = (typeof eventFloors.enumValues)[number];
export type UserRole = (typeof userRole.enumValues)[number];
export type SyncedDocument = typeof syncedDocuments.$inferSelect;
export type Idea = typeof ideas.$inferSelect;
export type IdeaStatus = (typeof ideaStatus.enumValues)[number];
export type IdeaKind = (typeof ideaKind.enumValues)[number];
export type StockItem = typeof stockItems.$inferSelect;
export type StockMovement = typeof stockMovements.$inferSelect;
export type StockCategory = (typeof stockCategory.enumValues)[number];
export type StockUnit = (typeof stockUnit.enumValues)[number];
export type StockMovementKind = (typeof stockMovementKind.enumValues)[number];
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
export type SyncedDocumentVersion = typeof syncedDocumentVersions.$inferSelect;
export type ExternalAccount = typeof externalAccounts.$inferSelect;
export type Handover = typeof handovers.$inferSelect;
export type HandoverItemRow = typeof handoverItems.$inferSelect;
export type GreensEntry = typeof greensEntries.$inferSelect;

/* ── The sync engine ─────────────────────────────────────────────────────── */

/**
 * The app's side of a mirrored dataset that has no table of its own: the
 * annual calendar, the beverage inputs, the ticket tariff (and the retired
 * equipment lists' rows). One row per item, keyed as the document's reader
 * keys it. Retired, never deleted.
 */
export const standardItems = pgTable(
  "standard_item",
  {
    id: id(),
    dataset: text("dataset").notNull(),
    key: text("key").notNull(),
    fields: jsonb("fields").$type<Record<string, string | number | boolean | null>>().notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    retiredAt: timestamp("retired_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedByUserId: text("updated_by_user_id").references(() => users.id),
  },
  (row) => [uniqueIndex("standard_item_dataset_key_idx").on(row.dataset, row.key)],
);

/**
 * Per mirrored dataset: the last version both the document and the app agreed
 * on, and whether the document could be read at the last sync.
 */
export const syncStates = pgTable("sync_state", {
  dataset: text("dataset").primaryKey(),
  agreed: jsonb("agreed").$type<{ key: string; fields: Record<string, string | number | boolean | null> }[]>().notNull(),
  agreedAt: timestamp("agreed_at", { withTimezone: true }).notNull().defaultNow(),
  /** A sentence when the document's section could not be read; no differences are reported then. */
  readError: text("read_error"),
  readAt: timestamp("read_at", { withTimezone: true }),
  /**
   * When the dataset first reached no differences. Until then, adopting the
   * document's version is the initial alignment: the baseline, not an
   * amendment, so it owes no reason and no Change Log line.
   */
  /**
   * The differences present at this dataset's first comparison, by key, each
   * with its fingerprint. Only those adopt the document without a reason; any
   * difference that appears later owes one. Null until first captured.
   */
  baseline: jsonb("baseline").$type<Record<string, string>>(),
});

export const changeAction = pgEnum("change_action", ["AMEND", "REMOVE", "RENAME"]);

/**
 * A justified change to a standard: every amendment or removal, with who,
 * when and why, and the code the Manual's Change Log must carry. Open until a
 * sync finds the code there — a justification can be deferred, not skipped.
 */
export const syncChanges = pgTable("sync_change", {
  id: id(),
  dataset: text("dataset").notNull(),
  itemKey: text("item_key").notNull(),
  action: changeAction("action").notNull(),
  summary: text("summary").notNull(),
  reason: text("reason").notNull(),
  code: text("code").notNull().unique(),
  createdByUserId: text("created_by_user_id").references(() => users.id),
  /** Who made it, as the Change Log line names them. Always the operator, never the term's chair. */
  operatorName: text("operator_name").notNull().default(""),
  /** For an app-owned section: which Manual section records it, and the sentence to paste there. */
  section: text("section"),
  paste: text("paste"),
  createdAt: createdAt(),
  loggedAt: timestamp("logged_at", { withTimezone: true }),
  /** LOGGED when a sync found the code; BASELINE when it was the first alignment and owes no line. */
  closedAs: text("closed_as"),
  /**
   * RESOLVED by hand in Sync review: why, by whom, when. Only after the app has
   * shown why the item is still open, so a real missing row is not hidden.
   */
  resolvedReason: text("resolved_reason"),
  resolvedBy: text("resolved_by"),
  resolvedByUserId: text("resolved_by_user_id").references(() => users.id),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});

export type SyncChange = typeof syncChanges.$inferSelect;
