import "server-only";

import { and, asc, eq, isNull } from "drizzle-orm";

import { parseAnnualCalendar } from "@/lib/annual-calendar";
import { formatTicketPrice } from "@/lib/chapter";
import { parseBeverageDoc } from "@/lib/beverage-doc";
import { DEFAULT_FACTS, PRODUCTS, type BeverageFacts, type ProductId } from "@/lib/beverage";
import { db } from "@/lib/db";
import { manualHeadcount } from "@/lib/headcount";
import { jobPostTemplates, pricingRuleTemplates, standardItems } from "@/lib/db/schema";
import { parseJobPosts } from "@/lib/job-posts-parse";
import type { Fields, Item } from "@/lib/sync-engine";
import { slug } from "@/lib/slug";
import { SYNC_NOTES } from "@/lib/sync-notes";
import { parseTariff } from "@/lib/tariff";

/*
 * Each mirrored dataset: how its document is read (the one-way readers the
 * app already had, now one direction of the mirror), how the app's standard
 * is read and written, and how an item is written back into the document.
 * The app never writes to Drive: `paste` is the text the chair pastes, and
 * `where` says where it goes.
 */

export type Column = { field: string; label: string; kind: "text" | "number" | "textarea" | "select" | "boolean"; options?: string[] };

export type Dataset = {
  key: string;
  label: string;
  /** The synced document it mirrors. */
  doc: "manual" | "beverage";
  where: string;
  /** The exact note to put above the section in the document. */
  note: string;
  /** What the reader needs, for the chair who edits the document. */
  format: string;
  columns: Column[];
  /** Whether "apply to upcoming events" applies: events hold their own copy. */
  perEvent: boolean;
  readDoc(markdown: string): { ok: true; items: Item[] } | { ok: false; reason: string };
  readApp(): Promise<Item[]>;
  writeApp(key: string, item: Item | null, userId: string | null): Promise<void>;
  /** A new item's key, from its fields: the same rule the reader uses. */
  keyOf(fields: Fields): string;
  describe(item: Item): string;
  paste(item: Item): string;
};

export { slug } from "@/lib/slug";

const cell = (value: unknown) => String(value ?? "").replace(/\|/g, "/").replace(/\s+/g, " ").trim();
const row = (...cells: unknown[]) => `| ${cells.map(cell).join(" | ")} |`;

/* ── Generic app store for datasets without a table of their own ── */

export async function readStandard(dataset: string): Promise<Item[]> {
  const rows = await db.query.standardItems.findMany({
    where: and(eq(standardItems.dataset, dataset), isNull(standardItems.retiredAt)),
    orderBy: [asc(standardItems.sortOrder), asc(standardItems.key)],
  });
  return rows.map((r) => ({ key: r.key, fields: r.fields }));
}

export async function writeStandard(dataset: string, key: string, item: Item | null, userId: string | null) {
  const existing = await db.query.standardItems.findFirst({ where: and(eq(standardItems.dataset, dataset), eq(standardItems.key, key)) });
  const stamp = { updatedAt: new Date(), updatedByUserId: userId };
  if (!item) {
    // Retired, not deleted: the history of the standard stays readable.
    if (existing) await db.update(standardItems).set({ retiredAt: new Date(), ...stamp }).where(eq(standardItems.id, existing.id));
    return;
  }
  if (existing) {
    await db.update(standardItems).set({ fields: item.fields, retiredAt: null, ...stamp }).where(eq(standardItems.id, existing.id));
  } else {
    const count = (await db.query.standardItems.findMany({ where: eq(standardItems.dataset, dataset), columns: { id: true } })).length;
    // Two first sights at once (a page renders its cards in parallel) must not collide.
    await db
      .insert(standardItems)
      .values({ dataset, key, fields: item.fields, sortOrder: count, ...stamp })
      .onConflictDoUpdate({ target: [standardItems.dataset, standardItems.key], set: { fields: item.fields, retiredAt: null, ...stamp } });
  }
}

/* ── Job posts: the templates new events copy ── */

const jobKey = (fields: { appliesTo?: unknown; name?: unknown }) => `${String(fields.appliesTo).toLowerCase()}:${slug(String(fields.name))}`;
// A darty post's area is not in the Manual's darty table, so it is not compared.
const jobFields = (post: { appliesTo: string; area: string; name: string; brothersRequired: number; brothersMax: number; brothersNote: string; description: string | null }): Fields => ({
  appliesTo: post.appliesTo,
  ...(post.appliesTo === "PARTY" ? { area: post.area } : {}),
  name: post.name,
  brothersRequired: post.brothersRequired,
  brothersMax: post.brothersMax,
  brothersNote: post.brothersNote ?? "",
  description: post.description ?? "",
});
/** The Manual's brothers cell for a post, in its own words, so it reads back the same. */
const countCell = (f: Fields) =>
  manualHeadcount({ min: Number(f.brothersRequired), max: Number(f.brothersMax ?? f.brothersRequired), note: String(f.brothersNote ?? "") });

const jobPosts: Dataset = {
  key: "job-posts",
  label: "Job posts",
  doc: "manual",
  where: "The Manual → Job Structure & Roster → the For Parties or For Darties table",
  note: SYNC_NOTES["job-posts"],
  format: "One table under “For Parties” and one under “For Darties”, headed Area | Post | # of Brothers on Job | Description (darties without Area). The brothers cell is a number or a range, with any condition after it: “1-2”, “2 (4 at close)”, “1, if needed”.",
  columns: [
    { field: "appliesTo", label: "Event type", kind: "select", options: ["PARTY", "DARTY"] },
    { field: "area", label: "Area", kind: "text" },
    { field: "name", label: "Post", kind: "text" },
    { field: "brothersRequired", label: "Brothers, at least", kind: "number" },
    { field: "brothersMax", label: "Brothers, at most", kind: "number" },
    { field: "brothersNote", label: "Condition, in the Manual's words", kind: "text" },
    { field: "description", label: "Description", kind: "textarea" },
  ],
  perEvent: true,
  readDoc(markdown) {
    const parsed = parseJobPosts(markdown);
    if (!parsed.ok) return parsed;
    return { ok: true, items: parsed.posts.map((post) => ({ key: jobKey(post), fields: jobFields(post) })) };
  },
  async readApp() {
    const rows = await db.query.jobPostTemplates.findMany({ where: isNull(jobPostTemplates.retiredAt), orderBy: [asc(jobPostTemplates.sortOrder)] });
    return rows.map((post) => ({ key: jobKey(post), fields: jobFields(post) }));
  },
  async writeApp(key, item) {
    const rows = await db.query.jobPostTemplates.findMany();
    const existing = rows.find((post) => jobKey(post) === key);
    if (!item) {
      if (existing) await db.update(jobPostTemplates).set({ retiredAt: new Date() }).where(eq(jobPostTemplates.id, existing.id));
      return;
    }
    const f = item.fields;
    const values = {
      appliesTo: f.appliesTo as "PARTY" | "DARTY",
      area: f.appliesTo === "PARTY" ? String(f.area ?? "General") : (existing?.area ?? "Darty"),
      name: String(f.name),
      brothersRequired: Number(f.brothersRequired),
      brothersMax: Math.max(Number(f.brothersRequired), Number(f.brothersMax ?? f.brothersRequired)),
      brothersNote: String(f.brothersNote ?? "").trim(),
      description: String(f.description ?? "") || null,
    };
    if (existing) await db.update(jobPostTemplates).set({ ...values, retiredAt: null }).where(eq(jobPostTemplates.id, existing.id));
    else await db.insert(jobPostTemplates).values({ ...values, sortOrder: Math.max(-1, ...rows.map((r) => r.sortOrder)) + 1 });
  },
  keyOf: jobKey,
  describe: (item) => `${item.fields.name} (${String(item.fields.appliesTo).toLowerCase()})`,
  paste: (item) =>
    item.fields.appliesTo === "PARTY"
      ? row(item.fields.area, item.fields.name, countCell(item.fields), item.fields.description)
      : row(item.fields.name, countCell(item.fields), item.fields.description),
};

/* ── The Annual Party Calendar ── */

const calendar: Dataset = {
  key: "calendar",
  label: "Annual Party Calendar",
  doc: "manual",
  where: "The Manual → Phase 0 → Annual Party Calendar table",
  note: SYNC_NOTES["calendar"],
  format: "One table headed When | Event | Theme Status | Scale & Purpose. The event's name is its first bold run; a leading range such as “2-3” is how many a year.",
  columns: [
    { field: "when", label: "When", kind: "text" },
    { field: "event", label: "Event", kind: "text" },
    { field: "theme", label: "Theme", kind: "text" },
    { field: "purpose", label: "Scale & purpose", kind: "textarea" },
  ],
  perEvent: false,
  readDoc(markdown) {
    const parsed = parseAnnualCalendar(markdown);
    if (!parsed.ok) return parsed;
    return {
      ok: true,
      items: parsed.slots.map((slot) => ({
        key: slug(slot.name),
        fields: { when: slot.when, event: slot.max > 1 ? `${slot.count}-${slot.max} ${slot.name}` : slot.count > 1 ? `${slot.count} ${slot.name}` : slot.name, theme: slot.theme, purpose: slot.purpose },
      })),
    };
  },
  readApp: () => readStandard("calendar"),
  writeApp: (key, item, userId) => writeStandard("calendar", key, item, userId),
  keyOf: (fields) => slug(String(fields.event).replace(/^\d+(\s*[-–]\s*\d+)?\s+/, "")),
  describe: (item) => String(item.fields.event),
  paste: (item) => row(item.fields.when, `**${item.fields.event}**`, item.fields.theme, item.fields.purpose),
};

/* ── Beverage inputs ── */

const BEVERAGE_LABELS: Record<string, string> = {
  hst: "Sales tax",
  deposit: "Bottle deposit",
  "shipping-1": "One bottle shipped",
  "shipping-12": "Twelve bottles shipped",
  "protection-1": "Shipping protection, one bottle",
  "protection-12": "Shipping protection, twelve bottles",
};

export function factsToItems(facts: BeverageFacts): Item[] {
  return [
    ...(Object.keys(facts.prices) as ProductId[]).map((id) => ({ key: `price:${id}`, fields: { value: facts.prices[id] } })),
    { key: "hst", fields: { value: facts.hst } },
    { key: "deposit", fields: { value: facts.deposit } },
    { key: "shipping-1", fields: { value: facts.shipping[1].amount, carrier: facts.shipping[1].carrier } },
    { key: "shipping-12", fields: { value: facts.shipping[12].amount, carrier: facts.shipping[12].carrier } },
    { key: "protection-1", fields: { value: facts.protection[1] } },
    { key: "protection-12", fields: { value: facts.protection[12] } },
  ];
}

/** The app's beverage inputs as facts, each missing one from the constants. */
export function itemsToFacts(items: Item[]): BeverageFacts {
  const get = (key: string) => items.find((item) => item.key === key)?.fields;
  const num = (key: string, fallback: number) => Number(get(key)?.value ?? fallback);
  return {
    prices: Object.fromEntries((Object.keys(DEFAULT_FACTS.prices) as ProductId[]).map((id) => [id, num(`price:${id}`, DEFAULT_FACTS.prices[id])])) as BeverageFacts["prices"],
    hst: num("hst", DEFAULT_FACTS.hst),
    deposit: num("deposit", DEFAULT_FACTS.deposit),
    shipping: {
      1: { amount: num("shipping-1", DEFAULT_FACTS.shipping[1].amount), carrier: String(get("shipping-1")?.carrier ?? DEFAULT_FACTS.shipping[1].carrier) },
      12: { amount: num("shipping-12", DEFAULT_FACTS.shipping[12].amount), carrier: String(get("shipping-12")?.carrier ?? DEFAULT_FACTS.shipping[12].carrier) },
    },
    protection: { 1: num("protection-1", DEFAULT_FACTS.protection[1]), 12: num("protection-12", DEFAULT_FACTS.protection[12]) },
  };
}

const beverage: Dataset = {
  key: "beverage",
  label: "Beverage inputs",
  doc: "beverage",
  where: "The Beverage doc → City Liquor table, and Spirits Direct, Grain spirit 190",
  note: SYNC_NOTES["beverage"],
  format: "The City Liquor table by its headers; the Spirits Direct figures by their wording. Every figure the doc derives from these is recomputed by the app and checked on the Reference page.",
  columns: [
    { field: "value", label: "Value", kind: "number" },
    { field: "carrier", label: "Carrier", kind: "text" },
  ],
  perEvent: false,
  readDoc(markdown) {
    const parsed = parseBeverageDoc(markdown);
    return parsed.ok ? { ok: true, items: factsToItems(parsed.facts) } : parsed;
  },
  readApp: () => readStandard("beverage"),
  writeApp: (key, item, userId) => writeStandard("beverage", key, item, userId),
  keyOf: () => {
    throw new Error("Beverage inputs are a fixed set; edit one, never add one.");
  },
  describe: (item) => (item.key.startsWith("price:") ? `Price of ${PRODUCTS[item.key.slice(6) as ProductId]?.name ?? item.key}` : (BEVERAGE_LABELS[item.key] ?? item.key)),
  paste: (item) => {
    const value = Number(item.fields.value);
    if (item.key.startsWith("price:")) {
      const id = item.key.slice(6) as ProductId;
      return id === "grain-750" ? `$${value.toFixed(2)} per 750 mL bottle` : `In City Liquor table, ${PRODUCTS[id].name}: Price $${value.toFixed(2)}`;
    }
    if (item.key === "hst") return `${Math.round(value * 1000) / 10}% sales tax`;
    if (item.key === "deposit") return `$${value.toFixed(2)} bottle deposit`;
    if (item.key.startsWith("shipping-")) return `${item.key === "shipping-1" ? "One bottle" : "Twelve bottles"}, shipped ${item.fields.carrier} for $${value.toFixed(2)}`;
    return `Shipping protection: $${value.toFixed(2)} (${item.key === "protection-1" ? "one bottle" : "twelve bottles"})`;
  },
};

/* ── The ticket tariff ── */

const tariff: Dataset = {
  key: "tariff",
  label: "Ticket tariff",
  doc: "manual",
  where: "The Manual → Party Info → Tickets & Access",
  note: SYNC_NOTES["tariff"],
  format: "Under Party Info, one bullet per tier: Girls: $N and Guys: $N.",
  columns: [
    { field: "label", label: "Tier", kind: "text" },
    { field: "unitPrice", label: "Price", kind: "number" },
  ],
  perEvent: true,
  readDoc(markdown) {
    const parsed = parseTariff(markdown);
    return parsed.ok ? { ok: true, items: parsed.tiers.map((tier) => ({ key: tier.field, fields: { label: tier.label, unitPrice: tier.unitPrice } })) } : parsed;
  },
  // The templates new events copy their pricing from.
  async readApp() {
    const rows = await db.query.pricingRuleTemplates.findMany({ where: isNull(pricingRuleTemplates.retiredAt), orderBy: [asc(pricingRuleTemplates.sortOrder)] });
    return rows.map((rule) => ({ key: rule.appliesToField, fields: { label: rule.label, unitPrice: Number(rule.unitPrice) } }));
  },
  async writeApp(key, item) {
    const existing = await db.query.pricingRuleTemplates.findFirst({ where: eq(pricingRuleTemplates.appliesToField, key) });
    if (!item) {
      if (existing) await db.update(pricingRuleTemplates).set({ retiredAt: new Date() }).where(eq(pricingRuleTemplates.id, existing.id));
      return;
    }
    const values = { label: String(item.fields.label), unitPrice: Number(item.fields.unitPrice).toFixed(2), appliesToField: key };
    if (existing) await db.update(pricingRuleTemplates).set({ ...values, retiredAt: null }).where(eq(pricingRuleTemplates.id, existing.id));
    else await db.insert(pricingRuleTemplates).values({ ...values, sortOrder: key === "girls" ? 0 : 1 });
  },
  keyOf: (fields) => (/^girl/i.test(String(fields.label)) ? "girls" : "guys"),
  describe: (item) => `${item.fields.label} ticket`,
  paste: (item) => `${item.fields.label}: ${formatTicketPrice(Number(item.fields.unitPrice))}`,
};

export const DATASETS: Dataset[] = [jobPosts, calendar, beverage, tariff];

export function findDataset(key: string) {
  return DATASETS.find((dataset) => dataset.key === key) ?? null;
}
