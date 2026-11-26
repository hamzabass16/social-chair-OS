import "server-only";

import { createHash } from "node:crypto";

import { and, asc, eq, gte, inArray, isNull } from "drizzle-orm";

import { executable, named, planPosts, planTariff, type EventPost, type PostOp, type TariffOp } from "@/lib/apply-upcoming";
import { db } from "@/lib/db";
import { assignments, eventJobPosts, eventPricingRules, events, guests, jobPostTemplates, pricingRuleTemplates, terms } from "@/lib/db/schema";
import { houseDay } from "@/lib/timeline";

/**
 * What a plan does, as a short hash: the page sends it with Apply, and a plan
 * that changed since the page loaded is refused rather than run unseen. Who is
 * on a post is left out, since the order it is read in is not fixed.
 */
export function planFingerprint(plan: unknown) {
  return createHash("sha256")
    .update(JSON.stringify(plan, (key, value) => (key === "assigned" || key === "named" ? undefined : value)))
    .digest("hex")
    .slice(0, 16);
}

const CHANGED = "The standard or an upcoming event changed since this page loaded. Nothing was applied: review the plan again.";

/** Planned events of the active term from today on: the ones a standard can still reach. */
async function upcoming() {
  const active = await db.query.terms.findFirst({ where: eq(terms.isActive, true) });
  if (!active) return [];
  return db.query.events.findMany({
    where: and(eq(events.termId, active.id), eq(events.status, "PLANNED"), gte(events.date, houseDay())),
    orderBy: [asc(events.date)],
  });
}

export type PostPlan = { event: { id: string; name: string; date: string }; ops: PostOp[]; named: ReturnType<typeof named> }[];
export type TariffPlan = { event: { id: string; name: string; date: string }; ops: TariffOp[]; guests: number }[];

export async function planPostsUpcoming(): Promise<PostPlan> {
  const list = await upcoming();
  const standard = await db.query.jobPostTemplates.findMany({ where: isNull(jobPostTemplates.retiredAt), orderBy: [asc(jobPostTemplates.sortOrder)] });
  const out: PostPlan = [];
  for (const event of list) {
    const posts = await db.query.eventJobPosts.findMany({ where: eq(eventJobPosts.eventId, event.id), orderBy: [asc(eventJobPosts.sortOrder)] });
    const onPosts = posts.length
      ? await db.query.assignments.findMany({ where: inArray(assignments.eventJobPostId, posts.map((p) => p.id)), with: { brother: { columns: { name: true } } } })
      : [];
    const current: EventPost[] = posts.map((post) => ({
      id: post.id,
      name: post.name,
      area: post.area,
      brothersRequired: post.brothersRequired,
      brothersMax: post.brothersMax,
      brothersNote: post.brothersNote,
      description: post.description,
      assigned: [...new Set(onPosts.filter((a) => a.eventJobPostId === post.id).map((a) => a.brother.name))],
    }));
    const ops = planPosts(
      standard.filter((post) => post.appliesTo === event.type || post.appliesTo === "BOTH").map(({ name, area, brothersRequired, brothersMax, brothersNote, description }) => ({ name, area, brothersRequired, brothersMax, brothersNote, description })),
      current,
    );
    if (ops.length) out.push({ event: { id: event.id, name: event.name, date: event.date }, ops, named: named(ops) });
  }
  return out;
}

/** Carries out the plan, re-planned now, touching an assigned post only if its id was acknowledged. */
export async function applyPostsUpcoming(acknowledged: string[], userId: string | null, seen: string) {
  const plan = await planPostsUpcoming();
  if (planFingerprint(plan) !== seen) throw new Error(CHANGED);
  const ack = new Set(acknowledged);
  let changed = 0;
  let skipped = 0;
  for (const { event, ops } of plan) {
    const run = executable(ops, ack);
    skipped += ops.length - run.length;
    const max = (await db.query.eventJobPosts.findMany({ where: eq(eventJobPosts.eventId, event.id), columns: { sortOrder: true } })).reduce((m, p) => Math.max(m, p.sortOrder), -1);
    let next = max + 1;
    for (const op of run) {
      const stamp = { editedAt: new Date(), editedByUserId: userId };
      if (op.op === "add") await db.insert(eventJobPosts).values({ eventId: event.id, ...op.post, sortOrder: next++, ...stamp });
      else if (op.op === "update") await db.update(eventJobPosts).set({ ...op.to, ...stamp }).where(eq(eventJobPosts.id, op.id));
      // Assignments on a removed post go with it; it was named and acknowledged first.
      else await db.delete(eventJobPosts).where(eq(eventJobPosts.id, op.id));
      changed++;
    }
  }
  return { changed, skipped };
}

export async function planTariffUpcoming(): Promise<TariffPlan> {
  const list = await upcoming();
  const standard = await db.query.pricingRuleTemplates.findMany({ where: isNull(pricingRuleTemplates.retiredAt), orderBy: [asc(pricingRuleTemplates.sortOrder)] });
  const std = standard.map((rule) => ({ field: rule.appliesToField, label: rule.label, unitPrice: Number(rule.unitPrice) }));
  const out: TariffPlan = [];
  for (const event of list) {
    const rules = await db.query.eventPricingRules.findMany({ where: eq(eventPricingRules.eventId, event.id) });
    const ops = planTariff(std, rules.map((rule) => ({ field: rule.appliesToField, label: rule.label, unitPrice: Number(rule.unitPrice) })));
    if (!ops.length) continue;
    const submitted = await db.query.guests.findMany({ where: eq(guests.eventId, event.id), columns: { id: true } });
    out.push({ event: { id: event.id, name: event.name, date: event.date }, ops, guests: submitted.length });
  }
  return out;
}

/**
 * Brings upcoming events' tariffs into line. An event whose guests already
 * submitted at the old prices is named, and changed only if acknowledged: its
 * price checks would change under the guests already in triage.
 */
export async function applyTariffUpcoming(acknowledged: string[], seen: string) {
  const plan = await planTariffUpcoming();
  if (planFingerprint(plan) !== seen) throw new Error(CHANGED);
  const ack = new Set(acknowledged);
  let changed = 0;
  let skipped = 0;
  for (const { event, ops, guests: submitted } of plan) {
    if (submitted > 0 && !ack.has(event.id)) {
      skipped++;
      continue;
    }
    for (const op of ops) {
      const existing = await db.query.eventPricingRules.findFirst({ where: and(eq(eventPricingRules.eventId, event.id), eq(eventPricingRules.appliesToField, op.field)) });
      const values = { label: op.label, unitPrice: op.to.toFixed(2) };
      if (existing) await db.update(eventPricingRules).set(values).where(eq(eventPricingRules.id, existing.id));
      else await db.insert(eventPricingRules).values({ eventId: event.id, appliesToField: op.field, ...values, sortOrder: op.field === "girls" ? 0 : 1 });
    }
    changed++;
  }
  return { changed, skipped };
}
