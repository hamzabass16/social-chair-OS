import "server-only";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { cache } from "react";

import { beverageFactsFrom } from "@/lib/beverage-doc";
import { db } from "@/lib/db";
import { footprintChairRemovals, ideas, seedBaselines, settings, syncChanges, syncStates } from "@/lib/db/schema";
import { parseFootprints } from "@/lib/footprints";
import { chairsFromIdeas, chainWithKnown } from "@/lib/ideas-reconcile";
import { loadSyncedDocument } from "@/lib/drive-sync";
import { followHandoverTemplate } from "@/lib/handover";
import { COUNT_FIELDS, countChange } from "@/lib/headcount";
import { freezePreDoors } from "@/lib/pre-doors-items";
import { lineInManual, owedEdits, SEEDED_SECTIONS } from "@/lib/manual-sections";
import type { Operator } from "@/lib/operator";
import { findOwned, OWNED_BY_SECTION, type OwnedDataset } from "@/lib/owned-standards";
import { findDoc } from "@/lib/reference/documents";
import { editableStandard } from "@/lib/sync-coverage";
import { DATASETS, findDataset, itemsToFacts, type Column, type Dataset } from "@/lib/sync-datasets";
import { changeCode, changeLogLine, compare, whyOpen, duplicateItem, fieldSummary, fingerprint, inBaseline, isLogged, sameFields, sectionOutcome, type Difference, type Fields, type Item } from "@/lib/sync-engine";
import { houseDateOf } from "@/lib/timeline";

/*
 * The sync engine, run. "Always in sync" means every difference between a
 * document and the app is caught and is one step from resolved — never that
 * the two are silently forced to match. The app never writes to Drive: what
 * belongs in a document is handed to the chair as text to paste, and clears
 * itself when the next sync finds the document matching.
 *
 * Two kinds of standard:
 * - **Mirrored** (lib/sync-datasets.ts): the document is read, and the two are
 *   compared item by item.
 * - **App-owned** (lib/owned-standards.ts): the app is the working copy and the
 *   Manual the written record. Every change owes a sentence in the Manual and a
 *   Change Log line; a change in the Manual's section is flagged for the app to
 *   check, unless it is the recording of a change already waiting.
 */

/** A document's text: the synced copy, or the repository mirror before the first sync. Once per request. */
const documentText = cache(async (slug: Dataset["doc"]) => {
  const synced = await loadSyncedDocument(slug);
  if (synced?.content) return synced.content;
  const doc = findDoc(slug);
  try {
    return doc ? readFileSync(join(process.cwd(), "context", doc.file), "utf8") : null;
  } catch {
    return null;
  }
});

export type DatasetReview = {
  key: string;
  label: string;
  where: string;
  note: string;
  format: string;
  status: "ok" | "unreadable";
  reason: string | null;
  /** Each with whether it is part of the baseline: present at the first comparison, so adopting the document owes no reason. */
  differences: (Difference & { baseline: boolean })[];
};

/**
 * One dataset: read both sides, compare against the last agreed version, and
 * fold in anything both sides now share. A document that cannot be read is
 * reported as such, with no differences: a renamed column must never read as
 * every item deleted.
 */
export async function syncDataset(dataset: Dataset): Promise<DatasetReview> {
  const base = { key: dataset.key, label: dataset.label, where: dataset.where, note: dataset.note, format: dataset.format };
  const text = await documentText(dataset.doc);
  const read = text ? dataset.readDoc(text) : ({ ok: false, reason: "The document has not synced yet." } as const);
  // Two rows with one key would silently collapse into one: the document is not read until each is listed once.
  const twice = read.ok ? duplicateItem(read.items) : null;
  const parsed = twice ? ({ ok: false, reason: `${dataset.describe(twice)} is listed twice in the document. List it once.` } as const) : read;
  const state = await db.query.syncStates.findFirst({ where: eq(syncStates.dataset, dataset.key) });

  if (!parsed.ok) {
    const values = { readError: parsed.reason, readAt: new Date() };
    if (state) await db.update(syncStates).set(values).where(eq(syncStates.dataset, dataset.key));
    return { ...base, status: "unreadable", reason: parsed.reason, differences: [] };
  }

  let app = await dataset.readApp();
  let agreed: Item[];
  if (!state) {
    // First sight. An empty app side takes the document's; a standard already
    // in use is the agreed version, so any difference shows as the document's.
    if (app.length === 0) {
      for (const item of parsed.items) await dataset.writeApp(item.key, item, null);
      app = await dataset.readApp();
      agreed = parsed.items;
    } else {
      agreed = app;
    }
    await db.insert(syncStates).values({ dataset: dataset.key, agreed, readAt: new Date() }).onConflictDoNothing();
  } else {
    agreed = state.agreed;
  }

  const result = compare(agreed, parsed.items, app);
  // The baseline is what differs at the first comparison, and nothing after it.
  const baseline = state?.baseline ?? Object.fromEntries(result.differences.map((d) => [d.key, fingerprint(d)]));
  await db
    .update(syncStates)
    .set({
      agreed: result.agreed,
      readError: null,
      readAt: new Date(),
      ...(sameItems(agreed, result.agreed) ? {} : { agreedAt: new Date() }),
      ...(state?.baseline ? {} : { baseline }),
    })
    .where(eq(syncStates.dataset, dataset.key));
  return { ...base, status: "ok", reason: null, differences: result.differences.map((d) => ({ ...d, baseline: inBaseline(baseline, d) })) };
}

function sameItems(a: Item[], b: Item[]) {
  if (a.length !== b.length) return false;
  const byKey = new Map(b.map((item) => [item.key, item]));
  return a.every((item) => sameFields(item.fields, byKey.get(item.key)?.fields));
}

/** The app's standard for a dataset, seeded from the document the first time it is asked for. */
export async function standardFor(key: string): Promise<Item[]> {
  const dataset = findDataset(key)!;
  const state = await db.query.syncStates.findFirst({ where: eq(syncStates.dataset, key), columns: { dataset: true } });
  if (!state) await syncDataset(dataset);
  return dataset.readApp();
}

/* ── The Change Log ─────────────────────────────────────────────────────── */

export const lineOf = (change: { createdAt: Date; operatorName: string; summary: string; reason: string; code: string }) =>
  changeLogLine({ date: houseDateOf(change.createdAt), chair: change.operatorName || "—", what: change.summary, why: change.reason, code: change.code });

/** Closes every open change whose code is now in the Manual's Change Log. */
async function closeLogged(manual: string) {
  const open = await db.query.syncChanges.findMany({ where: isNull(syncChanges.closedAs), orderBy: [desc(syncChanges.createdAt)] });
  const logged = open.filter((change) => isLogged(manual, change.code));
  if (logged.length) {
    await db
      .update(syncChanges)
      .set({ closedAs: "LOGGED", loggedAt: new Date() })
      .where(inArray(syncChanges.id, logged.map((change) => change.id)));
  }
  return { open: open.filter((change) => !logged.includes(change)), justLogged: logged };
}

/* ── The app-owned sections ─────────────────────────────────────────────── */

export type SectionFlag = { key: string; label: string; where: string; changedAt: Date | null; editors: { key: string; label: string }[] };

const SECTION_WHERE: Record<string, string> = {
  "task-templates": "The Manual → Planned Event Timeline",
  "event-day": "The Manual → T−0 · Event day Timeline",
  "risk-calls": "The Manual → Risk Management & Safety",
  shifts: "The Manual → Job Structure & Roster, the shift times",
  "summer-checklist": "The Manual → Phase 0: Pre-Rush Season Planning",
  handover: "The Manual → Handing Over the Role",
  teardown: "The Manual → Phase 3 → Teardown",
};
export const sectionWhere = (key: string) => SECTION_WHERE[key] ?? "The Manual";

/**
 * The Manual's sections the app owns a working copy of. A section that changed
 * while a change of the app's was waiting to be recorded there is taken to be
 * that recording once its Change Log code appears: the new text becomes the
 * section's baseline. A section that changed with nothing waiting is a new
 * difference: the app should be checked against it.
 */
async function reviewSections(open: { section: string | null }[], justLogged: { section: string | null }[]): Promise<SectionFlag[]> {
  const rows = await db.query.seedBaselines.findMany();
  const flags: SectionFlag[] = [];
  for (const section of SEEDED_SECTIONS) {
    const row = rows.find((candidate) => candidate.key === section.key);
    const outcome = sectionOutcome({
      changed: Boolean(row?.currentHash) && row!.hash !== row!.currentHash,
      waiting: open.some((change) => change.section === section.key),
      justLogged: justLogged.some((change) => change.section === section.key),
    });
    if (outcome === "absorb") {
      await db.update(seedBaselines).set({ hash: row!.currentHash!, recordedAt: new Date(), changedAt: null }).where(eq(seedBaselines.key, section.key));
    }
    if (outcome !== "flag") continue;
    flags.push({
      key: section.key,
      label: section.label,
      where: sectionWhere(section.key),
      changedAt: row!.changedAt,
      editors: (OWNED_BY_SECTION[section.key] ?? []).map((key) => ({ key, label: findOwned(key)!.label })),
    });
  }
  return flags;
}

/**
 * "No app change needed": the Manual's changed section — a typo fixed, a
 * sentence reworded — becomes the baseline, recorded with who said so and when.
 */
export async function acknowledgeSection(key: string, operator: Operator) {
  const row = await db.query.seedBaselines.findFirst({ where: eq(seedBaselines.key, key) });
  if (!row?.currentHash || row.hash === row.currentHash) return { ok: false as const, error: "That section has no change to acknowledge." };
  const now = new Date();
  await db
    .update(seedBaselines)
    .set({ hash: row.currentHash, recordedAt: now, changedAt: null, acknowledgedBy: operator.name, acknowledgedByUserId: operator.userId, acknowledgedAt: now })
    .where(eq(seedBaselines.key, key));
  return { ok: true as const };
}

/* ── The review ─────────────────────────────────────────────────────────── */

/** Every dataset, every section flag, and every change still waiting for its Change Log line. */
export async function loadSyncReview() {
  const datasets: DatasetReview[] = [];
  for (const dataset of DATASETS) datasets.push(await syncDataset(dataset));
  const manual = (await documentText("manual")) ?? "";
  const { open, justLogged } = await closeLogged(manual);
  const sections = await reviewSections(open, justLogged);
  const chain = await reviewChain(manual);
  const allCodes = (await db.select({ code: syncChanges.code }).from(syncChanges)).map((row) => row.code);
  return {
    datasets,
    sections,
    chain,
    differences: datasets.reduce((n, d) => n + d.differences.length, 0) + sections.length + chain.missing.length,
    unreadable: datasets.filter((d) => d.status === "unreadable").length + (chain.unreadable ? 1 : 0),
    changes: open.map((change) => ({ ...change, line: lineOf(change), where: change.section ? sectionWhere(change.section) : null, why: whyOpen(manual, { code: change.code, line: lineOf(change) }, allCodes.filter((code) => code !== change.code)) })),
    /** Closed by hand, newest first: the item's history, with who, when and why. */
    resolved: await db.query.syncChanges.findMany({ where: eq(syncChanges.closedAs, "RESOLVED"), orderBy: [desc(syncChanges.resolvedAt)] }),
    edits: owedEdits(manual),
    changeLogFound: /(^|\n)#{1,6}\s+[*_\\]*change log/i.test(manual),
  };
}

/**
 * Closes a waiting change by hand, with the reason and who and when. Refused
 * without a reason: Sync review has already said why it is open, and a real
 * missing row must not be hidden by a click.
 */
export async function resolveChange(id: string, reason: string, operator: Operator) {
  const row = await db.query.syncChanges.findFirst({ where: eq(syncChanges.id, id) });
  if (!row) return { ok: false as const, error: "That change is gone." };
  if (row.closedAs) return { ok: false as const, error: "That change is already closed." };
  await db
    .update(syncChanges)
    .set({ closedAs: "RESOLVED", resolvedReason: reason.trim(), resolvedBy: operator.name, resolvedByUserId: operator.userId, resolvedAt: new Date() })
    .where(and(eq(syncChanges.id, id), isNull(syncChanges.closedAs)));
  return { ok: true as const };
}

export type SyncSummary = { differences: number; justifications: number; edits: number; unreadable: string[] };

/**
 * A fingerprint of everything the comparison reads: the documents' text, the
 * app's standards (the standard items, the job posts and the tariff in their
 * own tables), the agreed versions, the recorded changes, the sections
 * acknowledged, the Drive ids. Cheap aggregates, no text; equal when nothing
 * that could move a count has moved. When the comparison last ran is left
 * out: it moves on every run.
 */
async function syncFingerprint() {
  const { rows } = await db.execute<{ key: string }>(sql`
    select md5(concat_ws('|',
      (select string_agg(slug || ':' || coalesce(content_hash, '') || ':' || coalesce(last_error, ''), ',' order by slug) from synced_documents),
      (select count(*)::text || ':' || coalesce(max(updated_at)::text, '') || ':' || coalesce(max(retired_at)::text, '') from standard_item),
      (select md5(coalesce(string_agg(t::text, ',' order by id), '')) from job_post_template t),
      (select md5(coalesce(string_agg(t::text, ',' order by id), '')) from pricing_rule_template t),
      (select count(*)::text || ':' || coalesce(max(removed_at)::text, '') from footprint_chair_removal),
      (select string_agg(dataset || ':' || agreed_at::text || ':' || md5(coalesce(baseline::text, '')), ',' order by dataset) from sync_state),
      (select count(*)::text || ':' || coalesce(max(greatest(created_at, logged_at, resolved_at))::text, '') from sync_change),
      (select count(*)::text || ':' || coalesce(max(greatest(recorded_at, changed_at, acknowledged_at))::text, '') from seed_baseline),
      (select coalesce(max(updated_at)::text, '') from document_setting)
    )) as key`);
  // The deployed commit too: a parser or rule changed by a deploy recomputes once.
  return `${rows[0]?.key ?? ""}:${process.env.VERCEL_GIT_COMMIT_SHA ?? "local"}`;
}

/**
 * How many things the dashboard's one line and Settings' one number report.
 *
 * The full comparison parses every document and the whole Manual, and grew to
 * seconds after ten years of Change Log; both screens asked for it on every
 * render. So the counts are kept on the settings row with the fingerprint they
 * were computed from, and recomputed only when the fingerprint moves. Sync now
 * clears it, so a press is always a fresh run.
 */
export async function countDifferences(): Promise<SyncSummary> {
  const [key, chapter] = await Promise.all([
    syncFingerprint(),
    db.query.settings.findFirst({ columns: { id: true, syncSummary: true, syncSummaryKey: true } }),
  ]);
  if (chapter?.syncSummary && chapter.syncSummaryKey === key) return chapter.syncSummary;
  const review = await loadSyncReview();
  const summary: SyncSummary = {
    differences: review.differences,
    justifications: review.changes.length,
    edits: review.edits.length,
    unreadable: [
      ...review.datasets.filter((d) => d.status === "unreadable").map((d) => `${d.label}: ${d.reason}`),
      ...(review.chain.unreadable ? [`Footprints: ${review.chain.unreadable}`] : []),
    ],
  };
  if (chapter) await db.update(settings).set({ syncSummary: summary, syncSummaryKey: key }).where(eq(settings.id, chapter.id));
  return summary;
}

/** Forgets the kept counts: the next look runs the comparison again, whatever the fingerprint says. */
export async function invalidateSyncSummary() {
  await db.update(settings).set({ syncSummaryKey: null });
}

/* ── The chain of chairs ─────────────────────────────────────────────────── */

/**
 * A chair the board knows from the Manual whose row is no longer in the
 * Footprints table: removed on purpose, or a reading problem? Until a removal
 * is recorded he stays on the chain and his ideas stay as they were; a chair
 * whose row is back clears his removal at the next sync.
 */
async function reviewChain(manual: string) {
  const parsed = parseFootprints(manual);
  const [known, removals] = await Promise.all([
    db.query.ideas.findMany({ where: eq(ideas.source, "MANUAL"), columns: { key: true, chair: true, chairClass: true, reign: true } }),
    db.query.footprintChairRemovals.findMany(),
  ]);
  const chain = chainWithKnown(parsed.ok ? parsed.chairs : [], chairsFromIdeas(known), removals.map((row) => row.chair));
  return {
    // Nothing is asked while the table itself cannot be read; the section says so instead of going quiet.
    unreadable: parsed.ok ? null : parsed.reason,
    missing: parsed.ok ? chain.missing.map((chair) => ({ ...chair, ideas: known.filter((idea) => idea.chair === chair.name).length })) : [],
    removed: removals.map((row) => ({ chair: row.chair, reason: row.reason, by: row.removedBy, at: row.removedAt.toISOString() })),
  };
}

/** Records that a chair's row left the Footprints table on purpose: he leaves the chain, and his ideas are settled like any that left the Manual. */
export async function removeChairFromChain(chair: string, reason: string, operator: Operator) {
  const known = await db.query.ideas.findFirst({ where: and(eq(ideas.source, "MANUAL"), eq(ideas.chair, chair)), columns: { key: true } });
  if (!known) return { ok: false as const, error: "The board knows no chair by that name." };
  // The page may be older than the Manual: a row that has come back is not removed.
  const table = parseFootprints((await documentText("manual")) ?? "");
  if (table.ok && table.chairs.some((row) => row.name === chair)) return { ok: false as const, error: "His row is in the Footprints table now: nothing to remove." };
  await db
    .insert(footprintChairRemovals)
    .values({ chair, reason, removedBy: operator.name, removedByUserId: operator.userId })
    .onConflictDoUpdate({ target: footprintChairRemovals.chair, set: { reason, removedBy: operator.name, removedByUserId: operator.userId, removedAt: new Date() } });
  await db.update(ideas).set({ inManual: false, updatedAt: new Date() }).where(and(eq(ideas.source, "MANUAL"), eq(ideas.chair, chair), eq(ideas.inManual, true)));
  await invalidateSyncSummary();
  return { ok: true as const };
}

/* ── Resolving mirrored differences ─────────────────────────────────────── */

export type Resolved = { ok: true; changeLog: string | null; paste: { where: string; text: string } | null; note?: string | null } | { ok: false; error: string };

/** "Price 15 → 20" for a figure; "Description reworded" for prose, whose before and after live in the history. */
function fieldChanges(columns: Column[], before: Fields, after: Fields) {
  const labels = new Map(columns.map((column) => [column.field, column]));
  // A post's count lives in three fields but is one thing to a chair: "Brothers 1 → 1–2".
  const counted = "brothersRequired" in before || "brothersRequired" in after;
  const count = counted ? countChange(before, after) : null;
  const rest = [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((field) => (before[field] ?? null) !== (after[field] ?? null) && labels.has(field))
    .filter((field) => !(counted && (COUNT_FIELDS as readonly string[]).includes(field)))
    .map((field) => {
      const column = labels.get(field)!;
      return fieldSummary(column.label, column.kind === "textarea", before[field] ?? null, after[field] ?? null);
    });
  return [...(count ? [count] : []), ...rest].join("; ");
}

/** Records a justified change for its operator and returns the Change Log line to paste. */
async function justify(
  datasetKey: string,
  itemKey: string,
  action: "AMEND" | "REMOVE" | "RENAME",
  summary: string,
  reason: string,
  operator: Operator,
  extra: { section?: string; paste?: string } = {},
) {
  const code = changeCode();
  const [row] = await db
    .insert(syncChanges)
    .values({ dataset: datasetKey, itemKey, action, summary, reason: reason.trim(), code, createdByUserId: operator.userId, operatorName: operator.name, section: extra.section ?? null, paste: extra.paste ?? null })
    .returning();
  return { id: row.id, line: lineOf(row) };
}

/**
 * The Change Log record first, then the write. A write that fails takes its
 * record back, and a record that fails stops the write: the app never holds a
 * change its Change Log does not know about.
 */
async function recorded(record: (() => ReturnType<typeof justify>) | null, write: () => Promise<unknown>) {
  const entry = record ? await record() : null;
  try {
    await write();
  } catch (error) {
    if (entry) await db.delete(syncChanges).where(eq(syncChanges.id, entry.id));
    throw error;
  }
  // A standard moved, by whichever path: the kept count is stale, whatever the fingerprint says.
  await invalidateSyncSummary();
  return entry?.line ?? null;
}

async function setAgreed(dataset: Dataset, key: string, item: Item | null, alsoRemove?: string) {
  const state = await db.query.syncStates.findFirst({ where: eq(syncStates.dataset, dataset.key) });
  const agreed = (state?.agreed ?? []).filter((entry) => entry.key !== key && entry.key !== alsoRemove);
  if (item) agreed.push(item);
  // Resolved: a later difference on the same item is no longer the baseline's.
  const baseline = state?.baseline ? Object.fromEntries(Object.entries(state.baseline).filter(([k]) => k !== key && k !== alsoRemove)) : null;
  await db.update(syncStates).set({ agreed, agreedAt: new Date(), baseline }).where(eq(syncStates.dataset, dataset.key));
}

async function currentDifference(dataset: Dataset, key: string) {
  const review = await syncDataset(dataset);
  if (review.status !== "ok") return { error: `${dataset.label}: ${review.reason}` } as const;
  const difference = review.differences.find((d) => d.key === key);
  return difference ? ({ difference, baselining: difference.baseline } as const) : ({ error: "That difference is already resolved." } as const);
}

/**
 * Takes the document's side: the app's standard becomes the document's. After
 * the baseline, an amendment, removal or rename needs a one-line reason; during
 * the first alignment it is the baseline itself and owes nothing, unless a
 * reason is given anyway.
 */
export async function applyDocument(datasetKey: string, key: string, reason: string | null, operator: Operator): Promise<Resolved> {
  const dataset = findDataset(datasetKey);
  if (!dataset) return { ok: false, error: "No such dataset." };
  const found = await currentDifference(dataset, key);
  if ("error" in found) return { ok: false, error: found.error! };
  const d = found.difference;
  const given = reason && reason.trim() ? reason : null;
  // During the first alignment nothing is owed; a reason given is still recorded.
  const record = !found.baselining || given !== null;
  const need = (why: string) => (found.baselining || given ? null : `Give the reason: ${why}`);
  let changeLog: string | null = null;

  if (d.kind === "doc-renamed") {
    const missing = need("a rename of the standard is an amendment.");
    if (missing) return { ok: false, error: missing };
    changeLog = await recorded(
      record ? () => justify(dataset.key, d.to.key, "RENAME", `${dataset.describe(d.from)} renamed to ${dataset.describe(d.to)}`, given!, operator) : null,
      async () => {
        await dataset.writeApp(d.from.key, null, operator.userId);
        await dataset.writeApp(d.to.key, d.to, operator.userId);
      },
    );
    await setAgreed(dataset, d.to.key, d.to, d.from.key);
    return { ok: true, changeLog, paste: null };
  }
  const doc = d.kind === "doc-changed" ? d.doc : d.kind === "conflict" ? d.doc : d.kind === "doc-removed" ? null : undefined;
  if (doc === undefined) return { ok: false, error: "That difference is the app's; paste it into the document instead." };
  const before = d.kind === "doc-removed" ? d.app : d.kind === "conflict" ? d.app : (d as { base: Item | null }).base;

  if (!doc) {
    const missing = need("every removal from the standard is justified.");
    if (missing) return { ok: false, error: missing };
    changeLog = await recorded(record ? () => justify(dataset.key, key, "REMOVE", `${dataset.describe(before!)} removed`, given!, operator) : null, () =>
      dataset.writeApp(key, null, operator.userId),
    );
  } else {
    if (before) {
      const missing = need("every amendment to the standard is justified.");
      if (missing) return { ok: false, error: missing };
    }
    changeLog = await recorded(
      before && record ? () => justify(dataset.key, key, "AMEND", `${dataset.describe(doc)}: ${fieldChanges(dataset.columns, before.fields, doc.fields)}`, given!, operator) : null,
      () => dataset.writeApp(key, doc, operator.userId),
    );
  }
  await setAgreed(dataset, key, doc);
  return { ok: true, changeLog, paste: null };
}

/**
 * Keeps the app's side of a conflict or a document-side change: the agreed
 * version becomes the document's, so the difference turns into text to paste.
 */
export async function keepApp(datasetKey: string, key: string): Promise<Resolved> {
  const dataset = findDataset(datasetKey);
  if (!dataset) return { ok: false, error: "No such dataset." };
  const found = await currentDifference(dataset, key);
  if ("error" in found) return { ok: false, error: found.error! };
  const d = found.difference;
  const doc = d.kind === "doc-changed" ? d.doc : d.kind === "conflict" ? d.doc : d.kind === "doc-removed" ? null : d.kind === "doc-renamed" ? d.to : undefined;
  if (doc === undefined) return { ok: false, error: "The app's side already stands; paste it into the document." };
  await setAgreed(dataset, d.kind === "doc-renamed" ? d.to.key : key, doc, d.kind === "doc-renamed" ? d.from.key : undefined);
  // A kept rename comes back as the app's rename, keyed by the name the document has now.
  const after = await currentDifference(dataset, d.kind === "doc-renamed" ? d.to.key : key);
  const fallback = d.kind === "doc-renamed" && !("difference" in after) ? await currentDifference(dataset, d.from.key) : after;
  return { ok: true, changeLog: null, paste: "difference" in fallback ? pasteFor(dataset, fallback.difference!) : null };
}

/** What to paste, and where, for a difference the document has to take. */
export function pasteFor(dataset: Dataset, d: Difference) {
  if (d.kind === "app-changed") return { where: dataset.where, text: `${d.base ? "Change it to:" : "Add:"}\n${dataset.paste(d.app)}` };
  if (d.kind === "app-removed") return { where: dataset.where, text: `Remove:\n${dataset.paste(d.doc)}` };
  if (d.kind === "app-renamed") return { where: dataset.where, text: `Change\n${dataset.paste(d.from)}\nto:\n${dataset.paste(d.to)}` };
  return null;
}

/* ── Editing a standard in the app ──────────────────────────────────────── */

/**
 * An edit to a mirrored standard in the app — add, amend or remove — with its
 * reason where one is owed, and at once the text the document needs.
 */
export async function saveStandardItem(
  datasetKey: string,
  originalKey: string | null,
  fields: Fields | null,
  reason: string | null,
  operator: Operator,
): Promise<Resolved> {
  const allowed = editableStandard(datasetKey);
  if (!allowed.ok) return { ok: false, error: allowed.reason };
  if (findOwned(datasetKey)) return saveOwnedItem(datasetKey, originalKey, fields, reason, operator);
  const dataset = findDataset(datasetKey)!;
  const review = await syncDataset(dataset);
  if (review.status !== "ok") return { ok: false, error: `${dataset.label} could not be read from its document (${review.reason}). Fix the document first, so the edit is not lost.` };
  const app = await dataset.readApp();
  const before = originalKey ? (app.find((item) => item.key === originalKey) ?? null) : null;
  if (originalKey && !before) return { ok: false, error: "That item is no longer in the standard." };
  if (before && fields && sameFields(before.fields, { ...before.fields, ...fields })) return { ok: false, error: "Nothing changed." };
  let key: string;
  try {
    key = fields ? (before && datasetKey === "beverage" ? before.key : dataset.keyOf(fields)) : originalKey!;
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
  // Adding, or renaming onto another item's key, must never overwrite that item.
  if (fields && key !== originalKey && app.some((item) => item.key === key)) return { ok: false, error: "The standard already has that item." };
  if (before && !(reason && reason.trim())) return { ok: false, error: fields ? "Give the reason for the amendment." : "Give the reason for the removal." };

  let changeLog: string | null = null;
  if (!fields) {
    changeLog = await recorded(
      () => justify(dataset.key, originalKey!, "REMOVE", `${dataset.describe(before!)} removed`, reason!, operator),
      () => dataset.writeApp(originalKey!, null, operator.userId),
    );
  } else {
    const item = { key, fields };
    const summary = before && (before.key !== key ? `${dataset.describe(before)} renamed to ${dataset.describe(item)}` : `${dataset.describe(item)}: ${fieldChanges(dataset.columns, before.fields, fields)}`);
    changeLog = await recorded(before ? () => justify(dataset.key, key, before.key !== key ? "RENAME" : "AMEND", summary!, reason!, operator) : null, async () => {
      if (before && before.key !== key) await dataset.writeApp(before.key, null, operator.userId);
      await dataset.writeApp(key, item, operator.userId);
    });
  }
  const after = await syncDataset(dataset);
  const d = after.differences.find((x) => x.key === key || x.key === originalKey);
  return { ok: true, changeLog, paste: d ? pasteFor(dataset, d) : null };
}

/**
 * An edit to an app-owned standard. Every change — additions too — needs a
 * reason, and hands back the sentence for the Manual's section and the Change
 * Log line. Dismissing the pop-up defers, never skips: the change stays open
 * in Sync review until a sync finds its code in the Change Log.
 */
/**
 * The text to paste into the Manual for a change to an app-owned standard. It
 * reads the synced Manual: a line the Manual does not have is added, never
 * "changed".
 */
export async function ownedSentence(owned: OwnedDataset, before: Fields | null, after: Fields | null) {
  const manual = (await documentText("manual")) ?? "";
  const section = owned.sectionOf(after ?? before!);
  return owned.sentence(before, after, before !== null && lineInManual(manual, section, owned.titleOf(before)));
}

export async function saveOwnedItem(datasetKey: string, originalKey: string | null, fields: Fields | null, reason: string | null, operator: Operator): Promise<Resolved> {
  const owned = findOwned(datasetKey);
  if (!owned) return { ok: false, error: "No such standard." };
  if (!(reason && reason.trim())) return { ok: false, error: "Give the reason: every change to this standard is recorded in the Manual, additions too." };
  if (owned.fixedSet && (!originalKey || !fields)) return { ok: false, error: `${owned.label} are a fixed set: edit them, never add or remove.` };
  const app = await owned.readApp();
  const before = originalKey ? (app.find((item) => item.key === originalKey) ?? null) : null;
  if (originalKey && !before) return { ok: false, error: "That item is no longer in the standard." };
  if (before && fields && sameFields(before.fields, { ...before.fields, ...fields })) return { ok: false, error: "Nothing changed." };
  const after = fields ? { ...(before?.fields ?? {}), ...fields } : null;
  const section = owned.sectionOf(after ?? before!.fields);
  const sentence = await ownedSentence(owned, before?.fields ?? null, after);
  const summary = !before
    ? `${owned.describe(after!)} added`
    : !after
      ? `${owned.describe(before.fields)} removed`
      : `${owned.describe(after)}: ${fieldChanges(owned.columns, before.fields, after) || "reworded"}`;
  // The events that read the standard keep the version they had: new events copy it at creation.
  if (owned.key === "pre-doors") await freezePreDoors();
  // The record first: a new item's key is only known once written, so it is filled in after.
  const entry = await justify(owned.key, originalKey ?? "new", before && after ? "AMEND" : before ? "REMOVE" : "AMEND", summary, reason, operator, { section, paste: sentence });
  let key: string;
  try {
    // The whole item: a change may name only the fields it moves, and the writers read every field.
    key = await owned.writeApp(originalKey, after);
  } catch (error) {
    await db.delete(syncChanges).where(eq(syncChanges.id, entry.id));
    return { ok: false, error: (error as Error).message };
  }
  if (key !== (originalKey ?? "new")) await db.update(syncChanges).set({ itemKey: key }).where(eq(syncChanges.id, entry.id));
  // The open handover follows: an amended step updates its unticked copy, a retired one leaves, a new one joins.
  const follow = owned.key === "handover" ? await followHandoverTemplate() : null;
  const kept = follow?.kept ?? [];
  return {
    ok: true,
    changeLog: entry.line,
    paste: { where: sectionWhere(section), text: sentence },
    // Ticked steps keep the words they were done under: said here, where the change was made.
    note: kept.length
      ? `${kept.length === 1 ? "A step" : `${kept.length} steps`} already ticked on the open handover ${kept.length === 1 ? "keeps" : "keep"} the words ${kept.length === 1 ? "it was" : "they were"} done under: ${kept.map((row) => row.title).join("; ")}.`
      : null,
  };
}

/**
 * Closes an open change as part of the first alignment: the baseline, not an
 * amendment, so it owes no Change Log line. For bookkeeping recorded as
 * amendments before the baseline existed.
 */
export async function closeAsBaseline(codes: string[]) {
  if (!codes.length) return 0;
  const closed = await db
    .update(syncChanges)
    .set({ closedAs: "BASELINE", loggedAt: new Date() })
    .where(and(inArray(syncChanges.code, codes), isNull(syncChanges.closedAs)))
    .returning({ id: syncChanges.id });
  return closed.length;
}

/**
 * The prices to calculate with: the app's beverage inputs, kept in sync with
 * the Beverage doc; the doc itself, then the constants, before the first sync.
 */
export async function loadBeverageFacts() {
  const items = await standardFor("beverage");
  if (items.length) return { facts: itemsToFacts(items), source: "standard" as const, reason: null, identity: [] as string[] };
  return beverageFactsFrom((await loadSyncedDocument("beverage"))?.content);
}

