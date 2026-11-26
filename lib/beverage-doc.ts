import {
  CASE_BOTTLES,
  DEFAULTS,
  DEFAULT_FACTS,
  PRODUCTS,
  shippedOrder,
  breakEvenPerShippingDollar,
  caseShippingCeiling,
  costPerAlcoholMl,
  bulkCase,
  grainPlan,
  handleRate,
  vodkaPlan,
  rectifiedPlan,
  type BeverageFacts,
  type ProductId,
} from "@/lib/beverage";

/*
 * The Beverage doc's inputs — City Liquor table and the Spirits Direct figures —
 * read so that the September re-verification reaches the calculator without a
 * developer. Everything else is computed. Pure.
 *
 * Three guards, as for the job posts: every input is found by its label
 * or column header, not position; a figure outside a sane range fails the
 * parse; and a sync that cannot parse keeps the last good copy.
 *
 * **What changes rarely is checked, not read.** A product's size and strength
 * are its identity: a doc listing a new size or a different ABV means the
 * product itself changed, and the app says so instead of guessing.
 */

export type BeverageParse = { ok: true; facts: BeverageFacts; identity: string[] } | { ok: false; reason: string };

const plain = (text: string) => text.replace(/\\/g, "").replace(/\*\*/g, "");
const money = (text: string) => Number(text.replace(/[$,\s]/g, ""));
const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => plain(cell).trim());

/** Which of the app's products a table row names, from its name and size. */
function productFor(name: string, sizeMl: number): ProductId | null {
  const lower = name.toLowerCase();
  for (const product of Object.values(PRODUCTS)) {
    const brand = product.name.split(",")[0].toLowerCase();
    if (lower.includes(brand.split(" ")[0]) && product.volumeMl === sizeMl) return product.id;
  }
  return null;
}

export function parseBeverageDoc(markdown: string): BeverageParse {
  const text = plain(markdown);
  const lines = text.split(/\r?\n/);
  const prices: Partial<Record<ProductId, number>> = {};
  const identity: string[] = [];

  // The City Liquor table: Product | Size | ABV | … | Price.
  const headerAt = lines.findIndex((line) => /^\|/.test(line.trim()) && /product/i.test(line) && /price/i.test(line) && /size/i.test(line));
  if (headerAt === -1) return { ok: false, reason: "The City Liquor price table (Product, Size, ABV, Price) was not found." };
  const header = cells(lines[headerAt]).map((cell) => cell.toLowerCase());
  const col = {
    product: header.findIndex((cell) => cell.startsWith("product")),
    size: header.findIndex((cell) => cell.startsWith("size")),
    abv: header.findIndex((cell) => cell.startsWith("abv")),
    price: header.findIndex((cell) => cell === "price"),
  };
  if (Object.values(col).some((index) => index < 0)) return { ok: false, reason: "The City Liquor price table lost its Product, Size, ABV or Price column." };
  for (const line of lines.slice(headerAt + 2)) {
    if (!line.trim().startsWith("|")) break;
    const row = cells(line);
    const size = Number((row[col.size] ?? "").replace(/[^\d.]/g, ""));
    const abv = Number((row[col.abv] ?? "").replace(/[^\d.]/g, "")) / 100;
    const price = money(row[col.price] ?? "");
    const id = productFor(row[col.product] ?? "", size);
    if (!id) {
      identity.push(`The doc lists ${row[col.product]} at ${row[col.size]}, which the app does not know.`);
      continue;
    }
    if (Math.abs(abv - PRODUCTS[id].abv) > 0.001) identity.push(`The doc gives ${PRODUCTS[id].name} at ${Math.round(abv * 100)}%; the app assumes ${Math.round(PRODUCTS[id].abv * 100)}%.`);
    prices[id] = price;
  }

  // Spirits Direct, by label.
  const find = (pattern: RegExp) => text.match(pattern);
  const grain = find(/\$\s?([\d.,]+)\s+per\s+750\s*mL\s+bottle/i);
  const deposit = find(/\$\s?([\d.,]+)\s+bottle\s+deposit/i);
  const hst = find(/(\d+(?:\.\d+)?)%\s+(?:HST|VAT|GST|sales tax)/i);
  const one = find(/One bottle,?\s*shipped\s+(.+?)\s+for\s+\$\s?([\d.,]+)/i);
  const twelve = find(/Twelve bottles,?\s*shipped\s+(.+?)\s+for\s+\$\s?([\d.,]+)/i);
  const block = (from: RegExp, to: RegExp) => {
    const start = text.search(from);
    if (start === -1) return "";
    const rest = text.slice(start);
    const end = rest.slice(1).search(to);
    return end === -1 ? rest : rest.slice(0, end + 1);
  };
  const protectionIn = (section: string) => {
    const match = section.match(/Shipping protection:\s*\$\s?([\d.,]+)/i);
    return match ? money(match[1]) : null;
  };
  const protectOne = protectionIn(block(/One bottle,/i, /Twelve bottles,|^#/im));
  const protectTwelve = protectionIn(block(/Twelve bottles,/i, /^#|The carrier changes/im));

  const missing = [
    !grain && "the Grain spirit price per bottle",
    !deposit && "the bottle deposit",
    !hst && "the sales tax rate",
    !one && "the one-bottle shipping quote",
    !twelve && "the twelve-bottle shipping quote",
    protectOne === null && "the one-bottle shipping protection",
    protectTwelve === null && "the twelve-bottle shipping protection",
    ...(["vodka-1750", "vodka-750", "vodka-375", "rectified-700"] as const).filter((id) => prices[id] === undefined).map((id) => `the price of ${PRODUCTS[id].name}`),
  ].filter(Boolean);
  if (missing.length > 0) return { ok: false, reason: `The Beverage doc no longer gives ${missing.join(", ")}.` };

  const facts: BeverageFacts = {
    prices: { ...DEFAULT_FACTS.prices, ...prices, "grain-750": money(grain![1]) },
    deposit: money(deposit![1]),
    hst: Number(hst![1]) / 100,
    shipping: {
      1: { amount: money(one![2]), carrier: one![1].trim() },
      [CASE_BOTTLES]: { amount: money(twelve![2]), carrier: twelve![1].trim() },
    } as BeverageFacts["shipping"],
    protection: { 1: protectOne!, [CASE_BOTTLES]: protectTwelve! } as BeverageFacts["protection"],
  };

  // Sane ranges: a price of $0 or $7,095 is a typo, not a sale.
  const insane = [
    ...Object.entries(facts.prices).filter(([, value]) => !(value > 0 && value < 1000)).map(([id]) => PRODUCTS[id as ProductId].name),
    !(facts.hst > 0 && facts.hst < 0.3) && "sales tax",
    !(facts.deposit >= 0 && facts.deposit < 5) && "the deposit",
    !(facts.shipping[1].amount > 0 && facts.shipping[1].amount < 500) && "one-bottle shipping",
    !(facts.shipping[12].amount > 0 && facts.shipping[12].amount < 1000) && "twelve-bottle shipping",
    !(facts.protection[1] >= 0 && facts.protection[1] < 100) && "one-bottle protection",
    !(facts.protection[12] >= 0 && facts.protection[12] < 200) && "twelve-bottle protection",
  ].filter(Boolean);
  if (insane.length > 0) return { ok: false, reason: `The Beverage doc's figure for ${insane.join(", ")} is outside any plausible range.` };

  return { ok: true, facts, identity };
}

/** Refuses a sync whose Beverage doc does not parse; the last good copy stays. */
export function validateBeverageSync(next: string): { ok: true } | { ok: false; reason: string } {
  const parsed = parseBeverageDoc(next);
  return parsed.ok ? { ok: true } : parsed;
}

const dollars = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * The doc's own derived figures, recomputed from its prices. Each one it no
 * longer prints is a figure the chair has to re-derive in the doc — shown on
 * its Reference page instead of failing a build nobody runs.
 */
export function beverageConsistency(markdown: string, facts: BeverageFacts) {
  const text = plain(markdown);
  const o = { facts };
  const one = shippedOrder(1, facts.shipping[1].amount, o);
  const caseOrder = bulkCase(o);
  const expected: { label: string; figure: string }[] = [
    { label: "one bottle delivered", figure: dollars(one.total) },
    { label: "the case delivered", figure: dollars(caseOrder.total) },
    { label: "the case per batch", figure: dollars(caseOrder.perBottle) },
    { label: "the case per mL of alcohol", figure: `$${caseOrder.perAlcoholMl.toFixed(4)}` },
    { label: "the handle per mL of alcohol", figure: `$${costPerAlcoholMl("vodka-1750", o).toFixed(4)}` },
    { label: "two floors at City Liquor", figure: dollars(vodkaPlan(DEFAULTS.TWO.batches, o).cost) },
    { label: "one floor at City Liquor", figure: dollars(vodkaPlan(DEFAULTS.ONE.batches, o).cost) },
    { label: "two floors from the case", figure: dollars(grainPlan(DEFAULTS.TWO.batches, o).cost) },
    { label: "one floor from the case", figure: dollars(grainPlan(DEFAULTS.ONE.batches, o).cost) },
    { label: "Rectified spirit for two floors", figure: dollars(rectifiedPlan(DEFAULTS.TWO.batches, o).cost) },
    { label: "the minimum order per shipping dollar", figure: breakEvenPerShippingDollar(o).toFixed(4) },
    { label: "the case's shipping ceiling", figure: dollars(caseShippingCeiling(o)) },
  ];
  return expected.filter(({ figure }) => !text.includes(figure));
}

/** The facts to calculate with: the doc's when it parses, the constants when it does not. */
export function beverageFactsFrom(markdown: string | null | undefined) {
  if (!markdown) return { facts: DEFAULT_FACTS, source: "fallback" as const, reason: "The Beverage doc has not synced yet.", identity: [] as string[] };
  const parsed = parseBeverageDoc(markdown);
  return parsed.ok
    ? { facts: parsed.facts, source: "doc" as const, reason: null, identity: parsed.identity }
    : { facts: DEFAULT_FACTS, source: "fallback" as const, reason: parsed.reason, identity: [] as string[] };
}

/** Kept so a handle rate is always read through the same facts. */
export const handleRateFrom = (facts: BeverageFacts) => handleRate({ facts });
