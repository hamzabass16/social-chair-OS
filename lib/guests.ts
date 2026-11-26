import "server-only";

import { asc, eq, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import { db } from "@/lib/db";
import {
  guests,
  type GuestSource,
  type NewGuest,
} from "@/lib/db/schema";
import type { MetricsRow } from "@/lib/ingest/metrics";
import type { ParsedGuest } from "@/lib/ingest/types";

export async function loadGuests(eventId: string) {
  return db.query.guests.findMany({
    where: eq(guests.eventId, eventId),
    orderBy: [asc(guests.submittedAt)],
  });
}

export function toMetricsRow(row: {
  guys: number;
  girls: number;
  submittedPrice: string | null;
  status: MetricsRow["status"];
  approvalMethod: MetricsRow["approvalMethod"];
  invitedBy: string | null;
  submittedAt: Date | null;
}): MetricsRow {
  return {
    guys: row.guys,
    girls: row.girls,
    // numeric comes back as a string, and Number(null) is 0 — which would
    // silently turn "no price recorded" into "free".
    submittedPrice:
      row.submittedPrice === null ? null : Number(row.submittedPrice),
    status: row.status,
    approvalMethod: row.approvalMethod,
    invitedBy: row.invitedBy,
    submittedAt: row.submittedAt,
  };
}

/**
 * Writes a parsed import.
 *
 * Idempotent on `(eventId, source, sourceId)`, so re-importing a corrected file
 * updates rows instead of doubling the door list. Rows with no `sourceId` — a
 * submission carrying neither a timestamp nor an email — cannot be matched, so
 * they insert plainly; that is rare, and the preview says how many.
 *
 * Batched rather than transactional: the Neon HTTP driver has no interactive
 * transactions, and `db.batch` is the shape the rest of the app already uses.
 */
export async function importGuests(
  eventId: string,
  source: GuestSource,
  rows: ParsedGuest[],
  /*
   * The scripts point at whichever `--env` names and build their own client.
   * `lib/db` reads DATABASE_URL at module scope, so a script calling this
   * without passing its client would write to a different database than the
   * one it printed — the same trap `db:export` hit.
   */
  client: typeof db = db,
) {
  if (rows.length === 0) return { written: 0, matchedInviters: 0 };

  const roster = await client.query.brothers.findMany({
    columns: { id: true, name: true },
  });
  const byName = new Map(
    roster.map((brother) => [normalize(brother.name), brother.id]),
  );

  let matchedInviters = 0;
  const values: NewGuest[] = rows.map((row) => {
    const inviterBrotherId = row.invitedBy
      ? (byName.get(normalize(row.invitedBy)) ?? null)
      : null;
    if (inviterBrotherId) matchedInviters++;

    return {
      eventId,
      source,
      sourceId: row.sourceId,
      firstName: row.firstName,
      lastName: row.lastName,
      email: row.email,
      guys: row.guys,
      girls: row.girls,
      invitedBy: row.invitedBy,
      inviterBrotherId,
      submittedPrice:
        row.submittedPrice === null ? null : String(row.submittedPrice),
      amountPaid: row.amountPaid === null ? null : String(row.amountPaid),
      paymentConfirmed: row.paymentConfirmed,
      status: row.status,
      approvalMethod: row.approvalMethod,
      manualReason: row.manualReason,
      submittedAt: row.submittedAt,
      rawPayload: row.rawPayload,
    };
  });

  // Chunked: a single statement carrying 800 rows of jsonb is a large request
  // over HTTP, and the historical files run to 800.
  const CHUNK = 100;
  const chunks: NewGuest[][] = [];
  for (let start = 0; start < values.length; start += CHUNK) {
    chunks.push(values.slice(start, start + CHUNK));
  }

  const statements = chunks.map((chunk) =>
    client
      .insert(guests)
      .values(chunk)
      .onConflictDoUpdate({
        target: [guests.eventId, guests.source, guests.sourceId],
        // The unique index is partial, so the conflict target has to carry the
        // same predicate or Postgres will not match it.
        targetWhere: sql`${guests.sourceId} is not null`,
        set: {
          firstName: excluded("first_name"),
          lastName: excluded("last_name"),
          email: excluded("email"),
          guys: excluded("guys"),
          girls: excluded("girls"),
          invitedBy: excluded("invited_by"),
          inviterBrotherId: excluded("inviter_brother_id"),
          submittedPrice: excluded("submitted_price"),
          amountPaid: excluded("amount_paid"),
          paymentConfirmed: excluded("payment_confirmed"),
          status: excluded("status"),
          approvalMethod: excluded("approval_method"),
          manualReason: excluded("manual_reason"),
          submittedAt: excluded("submitted_at"),
          rawPayload: excluded("raw_payload"),
        },
      }),
  );

  await client.batch(
    statements as [(typeof statements)[number], ...(typeof statements)[number][]],
  );
  return { written: values.length, matchedInviters };
}

/**
 * Discards every guest row for an event, so a bad import can be undone.
 *
 * `alsoInBatch` lets a caller apply its own writes in the same batch. Discard
 * has to null the metrics' source alongside the delete: separately, a failure
 * between the two leaves the event showing figures computed from rows that no
 * longer exist. The HTTP driver has no interactive transactions, so a batch is
 * the strongest guarantee available.
 */
export async function clearGuests(
  eventId: string,
  alsoInBatch: BatchItem<"pg">[] = [],
) {
  const writes: BatchItem<"pg">[] = [
    db.delete(guests).where(eq(guests.eventId, eventId)),
    ...alsoInBatch,
  ];
  await db.batch(writes as [BatchItem<"pg">, ...BatchItem<"pg">[]]);
}

function normalize(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/** `excluded` is the row that failed to insert. Drizzle has no helper for it. */
function excluded(column: string) {
  return sql.raw(`excluded."${column}"`);
}

export type GuestRow = Awaited<ReturnType<typeof loadGuests>>[number];
