import "server-only";

import { createId } from "@paralleldrive/cuid2";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import { db } from "@/lib/db";
import {
  events,
  eventJobPosts,
  eventPricingRules,
  jobPostTemplates,
  pricingRuleTemplates,
  shifts,
  taskTemplates,
  tasks,
  type EventFloors,
  type EventType,
} from "@/lib/db/schema";
import { loadEventClock } from "@/lib/owned-standards";
import { ensureOwnPreDoors } from "@/lib/pre-doors-items";
import { resolveDueAt } from "@/lib/timeline";

export type NewEvent = {
  termId: string;
  name: string;
  theme: string | null;
  date: string;
  type: EventType;
  floors: EventFloors;
};

/**
 * Create an event and everything derived from it, in one transaction-shaped
 * sequence: the timeline from the task template, the shifts, and **snapshots**
 * of the job posts and pricing rules.
 *
 * The snapshot is the load-bearing part. A future chair changing the tariff or
 * restructuring the roster must not retroactively rewrite what past events
 * charged or how they were staffed.
 */
export async function createEventWithTimeline(input: NewEvent) {
  const clock = await loadEventClock(input.type);

  // Read every template first, so the writes below can go out as one batch.
  const [templates, posts, rules] = await Promise.all([
    db.query.taskTemplates.findMany({
      where: and(eq(taskTemplates.appliesTo, input.type), isNull(taskTemplates.retiredAt)),
      orderBy: [asc(taskTemplates.dayOffset), asc(taskTemplates.sortOrder)],
    }),
    db.query.jobPostTemplates.findMany({
      where: isNull(jobPostTemplates.retiredAt),
      orderBy: [asc(jobPostTemplates.sortOrder)],
    }),
    db.query.pricingRuleTemplates.findMany({
      where: isNull(pricingRuleTemplates.retiredAt),
      orderBy: [asc(pricingRuleTemplates.sortOrder)],
    }),
  ]);

  const applicablePosts = posts.filter(
    (post) => post.appliesTo === input.type || post.appliesTo === "BOTH",
  );

  /**
   * The id is generated here rather than returned by the insert, so that every
   * write can go into a single batch. Creation touches five tables, and the
   * HTTP driver has no interactive transaction — without the batch, a failure
   * partway leaves an event with no timeline, which is worse than no event.
   */
  const eventId = createId();

  const writes: BatchItem<"pg">[] = [
    db.insert(events).values({
      id: eventId,
      termId: input.termId,
      name: input.name,
      theme: input.theme,
      date: input.date,
      type: input.type,
      floors: input.floors,
      status: "PLANNED",
      doorsOpen: resolveDueAt(input.date, 0, clock.doorsOpen),
      doorsClose: resolveDueAt(input.date, 0, clock.doorsClose),
    }),

    db.insert(shifts).values(
      clock.shifts.map((shift, index) => ({
        eventId,
        label: shift.label,
        startsAt: resolveDueAt(input.date, 0, shift.startsAt)!,
        endsAt: resolveDueAt(input.date, 0, shift.endsAt)!,
        sortOrder: index,
      })),
    ),
  ];

  if (templates.length > 0) {
    writes.push(
      db.insert(tasks).values(
        templates.map((template, index) => ({
          eventId,
          dayOffset: template.dayOffset,
          timeOfDay: template.timeOfDay,
          title: template.title,
          detail: template.detail,
          dueAt: resolveDueAt(
            input.date,
            template.dayOffset,
            template.timeOfDay,
          ),
          isHardDeadline: template.isHardDeadline,
          isProvisional: template.isProvisional,
          link: template.link,
          isPost: template.isPost,
          sortOrder: index,
        })),
      ),
    );
  }

  if (applicablePosts.length > 0) {
    writes.push(
      db.insert(eventJobPosts).values(
        applicablePosts.map((post, index) => ({
          eventId,
          area: post.area,
          name: post.name,
          brothersRequired: post.brothersRequired,
          brothersMax: post.brothersMax,
          brothersNote: post.brothersNote,
          description: post.description,
          sortOrder: index,
        })),
      ),
    );
  }

  if (rules.length > 0) {
    writes.push(
      db.insert(eventPricingRules).values(
        rules.map((rule, index) => ({
          eventId,
          label: rule.label,
          unitPrice: rule.unitPrice,
          appliesToField: rule.appliesToField,
          sortOrder: index,
        })),
      ),
    );
  }

  await db.batch(writes as [BatchItem<"pg">, ...BatchItem<"pg">[]]);

  // The checklist is snapshotted like the posts and pricing: a later edit to the standard leaves it alone.
  await ensureOwnPreDoors(eventId);
  const [created] = await db.select().from(events).where(eq(events.id, eventId));
  return created;
}
