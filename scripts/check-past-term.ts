/**
 * A party from a term that has ended is history, however it is reached: every
 * write on it refuses on the server, whatever term the header shows. Runs in
 * `npm run verify` against the smoke fixture, signed in as the smoke operator.
 *
 *   SMOKE_OPERATOR_EMAIL=… SMOKE_PAST_EVENT=… npm run check:past-term
 */
import "./env";

import assert from "node:assert/strict";

import { and, eq } from "drizzle-orm";

import { clearMetricOverride, discardImport, importResults, saveMetricsByHand, setMetricOverride } from "@/app/(app)/events/[id]/actions";
import { decideGuests, skipGuest, undoDecisions } from "@/app/(app)/guests/actions";
import { assignBrother } from "@/app/(app)/roster/actions";
import { clearApPassword, pickApPassword, resetTermPasswordHistory } from "@/app/(app)/timeline/ap-password-actions";
import { logPost } from "@/app/actions/posts";
import { db } from "@/lib/db";
import { brothers, eventJobPosts, events, shifts, terms } from "@/lib/db/schema";

type Outcome = { ok: boolean; error?: string };
type Attempt = [string, () => Promise<Outcome>];

async function main() {
  const past = process.env.SMOKE_PAST_EVENT;
  if (!process.env.SMOKE_OPERATOR_EMAIL) throw new Error("Set SMOKE_OPERATOR_EMAIL to an operator: the actions check the role.");
  if (!past) {
    // The fixture prints the id whenever a term has ended: silence then is its failure, not a pass.
    const ended = await db.query.terms.findFirst({ where: eq(terms.isActive, false), columns: { id: true } });
    if (ended) throw new Error("SMOKE_PAST_EVENT is not set, but a term has ended on this database: the fixture made no past event, or verify did not pass its id.");
    console.log("past term: no term has ended on this database, so there is no event to check");
    return;
  }
  const event = await db.query.events.findFirst({ where: eq(events.id, past), with: { term: true } });
  assert.ok(event && !event.term.isActive, "SMOKE_PAST_EVENT names an event of a term that has ended");
  const active = await db.query.terms.findFirst({ where: eq(terms.isActive, true) });
  assert.ok(active, "an active term");
  const current = await db.query.events.findFirst({ where: and(eq(events.termId, active.id), eq(events.name, "SMOKE Fixture")) });
  assert.ok(current, "the smoke fixture event in the active term");

  const [post, shift, brother] = await Promise.all([
    db.query.eventJobPosts.findFirst({ where: eq(eventJobPosts.eventId, past) }),
    db.query.shifts.findFirst({ where: eq(shifts.eventId, past) }),
    db.query.brothers.findFirst({ where: eq(brothers.active, true) }),
  ]);

  const attempts: Attempt[] = [
    ["importResults", () => importResults(past, "CSV", "smoke", "Name,Email\nA,a@example.com")],
    ["saveMetricsByHand", () => saveMetricsByHand(past, { totalInvites: 1, approvedGuests: null, approvedRevenue: null, walkInRevenue: null, girls: null, guys: null, notes: null })],
    ["setMetricOverride", () => setMetricOverride(past, "walkInRevenue", 1, null)],
    ["clearMetricOverride", () => clearMetricOverride(past, "walkInRevenue")],
    ["discardImport", () => discardImport(past)],
    ["pickApPassword", () => pickApPassword(past)],
    ["clearApPassword", () => clearApPassword(past)],
    ["resetTermPasswordHistory", () => resetTermPasswordHistory(past)],
    ["logPost", () => logPost({ eventId: past, channel: "INSTAGRAM_POST", postedAt: new Date(), link: "", taskId: null })],
    ["decideGuests", () => decideGuests(past, ["none"], "APPROVE")],
    ["skipGuest", () => skipGuest(past, "none")],
    ["undoDecisions", () => undoDecisions(past, [])],
    ...(post && shift && brother ? ([["assignBrother", () => assignBrother(post.id, shift.id, brother.id)]] as Attempt[]) : []),
  ];

  let checks = 0;
  for (const [name, attempt] of attempts) {
    const result = await attempt();
    assert.equal(result.ok, false, `${name} on an ended term's event refuses`);
    assert.match(result.error ?? "", /read-only/i, `${name} says why: ${result.error}`);
    checks++;
  }

  // The same guard lets the active term through: this refuses for another reason, and writes nothing.
  const control = await setMetricOverride(current.id, "notAMetric", 1, null);
  assert.equal(control.ok, false);
  assert.doesNotMatch(control.error ?? "", /read-only/i, "the active term's event is not read-only");
  checks++;

  console.log(`past term: all ${checks - 1} writes refused on ${event.name} (${event.term.label}); the active term's event passes the guard`);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
