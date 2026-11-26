import "server-only";

import { createId } from "@paralleldrive/cuid2";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import { db } from "@/lib/db";
import { externalAccounts, handoverItems, handoverProgress, handovers, terms, type ExternalAccount } from "@/lib/db/schema";
import { planHandoverFollow } from "@/lib/handover-follow";
import { ACCOUNT_SEEDS } from "@/lib/seed-data/accounts";
import { loadHandoverTemplate } from "@/lib/owned-standards";
import { HANDOVER_GROUPS } from "@/lib/seed-data/handover-items";

/*
 * A handover is one change of Social Chair: a record, not a checklist per term.
 *
 * It exists when the active term names a different chair than the term before
 * it — outgoing and incoming come from the terms, never from text — and it is
 * created the first time anyone looks. Its items are a copy of the template
 * plus one per account in Settings → Accounts, so the outgoing chair can edit
 * them without rewriting anyone else's history. Every past handover stays
 * readable: who to whom, when, and when each step was done.
 *
 * A half-finished handover is worse than an unstarted one, because it looks
 * done: "started but incomplete" is what the dashboard warns on.
 */

/** Seeds the account list once, on an empty table. After that it is data. */
export async function ensureAccountsSeeded() {
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(externalAccounts);
  if (count > 0) return;
  await db
    .insert(externalAccounts)
    .values(
      ACCOUNT_SEEDS.map((seed, index) => ({
        seedKey: seed.seedKey,
        name: seed.name,
        purpose: seed.purpose,
        kind: seed.kind,
        url: seed.url,
        notes: seed.notes ?? null,
        handoverSteps: seed.handoverSteps ?? [],
        handoverWarning: seed.handoverWarning ?? null,
        sortOrder: index,
      })),
    )
    .onConflictDoNothing();
}

/** The runbook the Vercel account's step shows: the move, Parts A to C. */
export const VERCEL_RUNBOOK = "docs/vercel-handover.md";

type ItemDraft = { templateKey: string | null; accountId: string | null; group: string; title: string; why: string; steps: string[]; warning: string | null; href: string | null };

/**
 * The items an account contributes to a handover: one, handing it over. The
 * technical steward is a role, not an account to hand over — ticking would make
 * the incoming chair its holder — so it contributes none; confirming or
 * removing the steward is a step in the handover standard.
 */
export function accountItems(account: ExternalAccount): ItemDraft[] {
  return account.seedKey === "steward" ? [] : [accountItem(account)];
}

/** The standard's steps in the shape the planner compares. */
const templateSteps = (template: Awaited<ReturnType<typeof loadHandoverTemplate>>) =>
  template.map((step) => ({ key: step.key, group: step.group, title: step.title, why: step.why, steps: step.steps, warning: step.warning ?? null, href: step.href ?? null }));

/**
 * The open handover follows the handover standard: a step amended in Settings
 * → Standards updates its unticked copy, a retired step leaves, a new step
 * joins, as a new account does. A step already ticked keeps the words it was
 * done under. Run after every change to the standard, and when the open
 * handover is looked at, so a standard changed before this existed is caught
 * too. Returns what it did, with the ticked steps it left by title.
 */
export async function followHandoverTemplate(handoverId?: string) {
  const id = handoverId ?? (await currentHandoverId());
  if (!id) return null;
  const [template, items] = await Promise.all([
    loadHandoverTemplate(),
    db.query.handoverItems.findMany({ where: eq(handoverItems.handoverId, id) }),
  ]);
  const plan = planHandoverFollow(templateSteps(template), items);
  for (const row of plan.update) await db.update(handoverItems).set(row.to).where(eq(handoverItems.id, row.id));
  if (plan.remove.length) await db.delete(handoverItems).where(inArray(handoverItems.id, plan.remove.map((row) => row.id)));
  if (plan.add.length) await db.insert(handoverItems).values(plan.add.map((row) => ({ ...row, handoverId: id, accountId: null })));
  if (plan.update.length || plan.remove.length || plan.add.length) await settleCompletion(id);
  // The ticked steps the standard moved past, by title: the editor says so.
  return { ...plan, kept: plan.kept.map((row) => ({ ...row, title: items.find((item) => item.id === row.id)?.title ?? row.templateKey })) };
}

/** The item an account contributes to a handover. */
export function accountItem(account: ExternalAccount) {
  return {
    templateKey: account.seedKey,
    accountId: account.id,
    group: account.kind === "APP" ? "External accounts" : "Role accounts",
    title: `${account.name}: hand it over`,
    why: account.purpose,
    steps: account.handoverSteps,
    warning: account.handoverWarning,
    href: account.url,
  };
}

type Transition =
  | { kind: "none"; reason: string }
  | { kind: "returning"; chair: string; termLabel: string }
  | { kind: "handover"; id: string };

/** The transition into the active term, creating its handover the first time. */
export async function ensureCurrentHandover(): Promise<Transition> {
  const all = await db.query.terms.findMany({ orderBy: [desc(terms.startsOn)], with: { socialChair: true } });
  const active = all.find((term) => term.isActive);
  if (!active) return { kind: "none", reason: "No term is active. Create one under Settings → Terms." };
  const previous = all.find((term) => term.startsOn < active.startsOn);
  if (!previous) return { kind: "none", reason: `${active.label} is the first term in the app, so nothing was handed over into it.` };
  if (!active.socialChairBrotherId || !previous.socialChairBrotherId) {
    return { kind: "none", reason: `Name the Social Chair of ${active.socialChairBrotherId ? previous.label : active.label} under Settings → Terms, and the handover appears here.` };
  }
  if (active.socialChairBrotherId === previous.socialChairBrotherId) {
    return { kind: "returning", chair: active.socialChair?.name ?? "The chair", termLabel: active.label };
  }

  const existing = await db.query.handovers.findFirst({ where: eq(handovers.toTermId, active.id) });
  if (existing) {
    // The standard may have moved since this handover was made: its unticked steps follow.
    await followHandoverTemplate(existing.id);
    return { kind: "handover", id: existing.id };
  }

  await ensureAccountsSeeded();
  const [accounts, legacy] = await Promise.all([
    db.query.externalAccounts.findMany({ where: isNull(externalAccounts.retiredAt), orderBy: [asc(externalAccounts.sortOrder)] }),
    // Progress kept by the checklist this replaced, for the same term.
    db.query.handoverProgress.findMany({ where: eq(handoverProgress.termId, active.id) }),
  ]);
  const done = new Map(legacy.filter((row) => row.done).map((row) => [row.itemKey, row]));

  const template = [
    ...(await loadHandoverTemplate()).map((item) => ({
      templateKey: item.key,
      accountId: null,
      group: item.group,
      title: item.title,
      why: item.why,
      steps: item.steps ?? [],
      warning: item.warning ?? null,
      href: item.href ?? null,
    })),
    ...accounts.flatMap(accountItems),
  ].sort((a, b) => HANDOVER_GROUPS.indexOf(a.group as never) - HANDOVER_GROUPS.indexOf(b.group as never));

  const id = createId();
  try {
    // One batch: a handover never exists without its items.
    await db.batch([
      db.insert(handovers).values({
        id,
        fromTermId: previous.id,
        toTermId: active.id,
        outgoingBrotherId: previous.socialChairBrotherId,
        incomingBrotherId: active.socialChairBrotherId,
      }),
      db.insert(handoverItems).values(
        template.map((item, index) => {
          const was = item.templateKey ? done.get(item.templateKey) : undefined;
          return { ...item, handoverId: id, sortOrder: index, done: Boolean(was), doneAt: was?.doneAt ?? null, doneByUserId: was?.doneByUserId ?? null };
        }),
      ),
    ]);
  } catch (thrown) {
    // Another request created it first; the unique term is what decides.
    const raced = await db.query.handovers.findFirst({ where: eq(handovers.toTermId, active.id) });
    if (raced) return { kind: "handover", id: raced.id };
    throw thrown;
  }

  // Accounts whose step was already done are the incoming chair's; the rest are still the outgoing one's.
  const handedOver = accounts.filter((account) => account.seedKey && done.has(account.seedKey)).map((account) => account.id);
  const kept = accounts.filter((account) => !handedOver.includes(account.id) && !account.ownerBrotherId).map((account) => account.id);
  if (handedOver.length) await db.update(externalAccounts).set({ ownerBrotherId: active.socialChairBrotherId }).where(inArray(externalAccounts.id, handedOver));
  if (kept.length) await db.update(externalAccounts).set({ ownerBrotherId: previous.socialChairBrotherId }).where(inArray(externalAccounts.id, kept));
  await settleCompletion(id);
  return { kind: "handover", id };
}

/** Stamps or clears `completedAt` from the items. */
export async function settleCompletion(handoverId: string) {
  const [{ total, open }] = await db
    .select({ total: sql<number>`count(*)::int`, open: sql<number>`count(*) filter (where not ${handoverItems.done})::int` })
    .from(handoverItems)
    .where(eq(handoverItems.handoverId, handoverId));
  await db
    .update(handovers)
    .set({ completedAt: total > 0 && open === 0 ? sql`coalesce(${handovers.completedAt}, now())` : null })
    .where(eq(handovers.id, handoverId));
}

export async function loadHandoverDetail(handoverId: string, standard?: Awaited<ReturnType<typeof loadHandoverTemplate>>) {
  const [record, items, operators, template] = await Promise.all([
    db.query.handovers.findFirst({
      where: eq(handovers.id, handoverId),
      with: { fromTerm: true, toTerm: true, outgoing: true, incoming: true },
    }),
    db.query.handoverItems.findMany({ where: eq(handoverItems.handoverId, handoverId), orderBy: [asc(handoverItems.sortOrder), asc(handoverItems.createdAt)] }),
    db.query.users.findMany({ columns: { id: true, email: true } }),
    standard ?? loadHandoverTemplate(),
  ]);
  if (!record) return null;
  const email = new Map(operators.map((operator) => [operator.id, operator.email]));
  const done = items.filter((item) => item.done).length;
  const kept = new Map(planHandoverFollow(templateSteps(template), items).kept.map((row) => [row.id, row.reason]));
  return {
    id: record.id,
    fromTermId: record.fromTermId,
    from: { term: record.fromTerm.label, chair: record.outgoing.name },
    to: { term: record.toTerm.label, chair: record.incoming.name },
    createdAt: record.createdAt.toISOString(),
    completedAt: record.completedAt?.toISOString() ?? null,
    items: items.map((item) => ({
      id: item.id,
      templateKey: item.templateKey,
      accountId: item.accountId,
      group: item.group,
      title: item.title,
      why: item.why,
      steps: item.steps,
      warning: item.warning,
      href: item.href,
      done: item.done,
      doneAt: item.doneAt?.toISOString() ?? null,
      doneByEmail: item.doneByUserId ? (email.get(item.doneByUserId) ?? null) : null,
      // A ticked step the standard has since amended or retired keeps the words it was done under; said on the step.
      keptReason: kept.get(item.id) ?? null,
    })),
    done,
    total: items.length,
    started: done > 0,
    complete: items.length > 0 && done === items.length,
  };
}

export type HandoverDetail = NonNullable<Awaited<ReturnType<typeof loadHandoverDetail>>>;

/** Every handover, newest first, for the history. */
export async function loadHandoverHistory() {
  const rows = await db.query.handovers.findMany({
    orderBy: [desc(handovers.createdAt)],
    with: { fromTerm: true, toTerm: true },
  });
  const standard = await loadHandoverTemplate();
  return (await Promise.all(rows.map((row) => loadHandoverDetail(row.id, standard)))).filter((row): row is HandoverDetail => row !== null);
}

/** The dashboard's and Settings' summary of the current transition. */
export async function loadHandover() {
  const transition = await ensureCurrentHandover();
  const detail = transition.kind === "handover" ? await loadHandoverDetail(transition.id) : null;
  return {
    transition,
    done: detail?.done ?? 0,
    total: detail?.total ?? 0,
    started: detail?.started ?? false,
    complete: detail?.complete ?? transition.kind !== "handover",
  };
}

/** The open handover an edit may touch: the current one, never history. */
export async function currentHandoverId() {
  const active = await db.query.terms.findFirst({ where: eq(terms.isActive, true) });
  if (!active) return null;
  const row = await db.query.handovers.findFirst({ where: and(eq(handovers.toTermId, active.id)) });
  return row?.id ?? null;
}
