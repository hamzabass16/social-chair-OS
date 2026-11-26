/**
 * Creates or removes the event the smoke test walks T-date pages against.
 * Run against a preview branch, never production.
 *
 *   tsx scripts/smoke-fixture.ts create
 *   tsx scripts/smoke-fixture.ts drop
 */
import "./env";

import { and, desc, eq, inArray, like } from "drizzle-orm";

import { db } from "@/lib/db";
import { addDays, weekday } from "@/lib/calendar";
import { equipmentChanges, equipmentItems, eventMetrics, eventPosts, events, guests, itemPhotos, standardItems, syncChanges, terms } from "@/lib/db/schema";
import { fromHouseWallClock, houseDay } from "@/lib/timeline";
import { createEventWithTimeline } from "@/lib/events";

const NAME = "SMOKE Fixture";
const LIVE = "SMOKE Live";
/** A party in the latest term that has ended: read-only however it is reached. */
const PAST = "SMOKE Past";
/** An item of its own for the photo test, so it never photographs the house's real equipment. */
const ITEM = "SMOKE photo item";

async function main() {
  const mode = process.argv[2];

  /*
   * A typo used to fall through to `create` and print "fixture already
   * present", which reads like success — so someone cleaning up left the
   * fixture event in the database believing they had removed it.
   */
  if (mode !== "create" && mode !== "drop") {
    console.error(
      `\nUnknown mode ${JSON.stringify(mode)}.\n\n  npm run smoke:fixture create\n  npm run smoke:fixture drop\n`,
    );
    process.exit(1);
  }

  if (mode === "drop") {
    const removed = await db
      .delete(events)
      .where(like(events.name, "SMOKE%"))
      .returning({ name: events.name });
    console.log(`dropped ${removed.length} fixture event(s)`);
    // The smoke picture of "Record this in the Manual" saves a throwaway check.
    await db.delete(standardItems).where(and(eq(standardItems.dataset, "pre-doors"), like(standardItems.key, "smoke-check%")));
    await db.delete(syncChanges).where(and(eq(syncChanges.dataset, "pre-doors"), eq(syncChanges.reason, "Smoke picture")));
    // The photo test's own item, its photos and its history: fixture rows, not the house's.
    const items = await db.select({ id: equipmentItems.id }).from(equipmentItems).where(eq(equipmentItems.name, ITEM));
    if (items.length) {
      const ids = items.map((item) => item.id);
      await db.delete(itemPhotos).where(inArray(itemPhotos.equipmentItemId, ids));
      await db.delete(equipmentChanges).where(inArray(equipmentChanges.itemId, ids));
      await db.delete(equipmentItems).where(inArray(equipmentItems.id, ids));
    }
    console.log(`dropped ${items.length} fixture item(s)`);
    return;
  }

  const term = await db.query.terms.findFirst({
    where: eq(terms.isActive, true),
  });
  if (!term) throw new Error("no active term");

  await db.insert(equipmentItems).values({ name: ITEM, theme: "SMOKE", quantity: 1, location: "Nowhere" }).onConflictDoNothing();

  const existing = await db.query.events.findFirst({
    where: and(eq(events.termId, term.id), eq(events.name, NAME)),
  });
  if (existing) {
    console.log(`fixture already present: ${existing.id}`);
    return;
  }

  const created = await createEventWithTimeline({
    termId: term.id,
    name: NAME,
    theme: "Halloween",
    date: fixtureDate(),
    type: "PARTY",
    floors: "TWO",
  });
  console.log(`fixture created: ${created.id}`);

  /*
   * A second event four days out, with invites already arriving and one post
   * logged, so the live arrival overlay, its forecast band and a post marker
   * are drawn on the dashboard, the guests page and the event page.
   */
  const liveDate = addDays(houseDay(), 4);
  const live = await createEventWithTimeline({ termId: term.id, name: LIVE, theme: null, date: liveDate, type: "PARTY", floors: "TWO" });
  const at = (daysAgo: number, hour: number) => fromHouseWallClock(...(addDays(houseDay(), -daysAgo).split("-").map(Number) as [number, number, number]), hour, 15);
  const rows = [
    [3, 20, 2, 3], [3, 21, 1, 1], [3, 22, 0, 4], [2, 13, 1, 0], [2, 19, 2, 2], [2, 21, 3, 1], [2, 23, 0, 2],
    [1, 12, 1, 1], [1, 20, 2, 4], [1, 21, 1, 2], [1, 22, 0, 3], [0, 9, 1, 1],
  ].map(([daysAgo, hour, guys, girls], index) => ({
    eventId: live.id,
    firstName: "Smoke",
    lastName: `Guest ${index + 1}`,
    guys,
    girls,
    submittedAt: at(daysAgo, hour),
    source: "CSV" as const,
    sourceId: `smoke-${index}`,
  }));
  await db.insert(guests).values(rows);
  await db.insert(eventPosts).values({ eventId: live.id, channel: "INSTAGRAM_STORY", postedAt: at(2, 18) });
  console.log(`live fixture created: ${live.id}`);

  /*
   * A complete party, with figures, in the latest term that has ended. The
   * smoke and check:past-term hold that it is read-only however it is
   * reached, whatever term the header shows. A database with one term has none.
   */
  const ended = await db.query.terms.findFirst({ where: eq(terms.isActive, false), orderBy: [desc(terms.startsOn)] });
  if (ended) {
    const past = await createEventWithTimeline({ termId: ended.id, name: PAST, theme: null, date: addDays(ended.startsOn, 45), type: "PARTY", floors: "TWO" });
    await db.update(events).set({ status: "COMPLETE" }).where(eq(events.id, past.id));
    await db.insert(eventMetrics).values({ eventId: past.id, totalInvites: 300, approvedGuests: 200, approvedRevenue: "3000.00", submittedRevenue: "4500.00", girls: 110, guys: 90 });
    console.log(`past event: ${past.id}`);
  } else {
    console.log("no term has ended, so no past event in the fixture");
  }
}

/**
 * A Friday three to four weeks out, from the house's today. Pinned to a date,
 * the fixture turned into a past event the day after it and every later run
 * walked the wrong runway; relative, it is a fresh party in any year.
 */
function fixtureDate() {
  const date = addDays(houseDay(), 21);
  return addDays(date, (4 - weekday(date) + 7) % 7);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
