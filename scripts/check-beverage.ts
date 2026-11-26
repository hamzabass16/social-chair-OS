/**
 * The beverage arithmetic decides how much alcohol is in a full house, so it gets a check that fails loudly — in both directions.
 *
 * Every figure is asserted twice: the module computes it, and the document
 * (`context/beverage-management.md`, the mirror of the Drive doc) must still
 * print it. Change a price in Drive and re-mirror, and this fails until the
 * constant follows; change a constant without the doc, and it fails too. The
 * doc is the source of truth; this file is the copy that has to keep up.
 *
 *   npm run check:beverage
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { beverageConsistency, parseBeverageDoc } from "../lib/beverage-doc";

import {
  shippedOrder,
  allocateBatches,
  bulkDecision,
  caseMinimum,
  cheapestInStore,
  storeChoice,
  mixerShortfall,
  stockPlan,
  BATCH_ABV,
  batchesFor,
  batchRecipe,
  breakEvenPerShippingDollar,
  caseShippingCeiling,
  costPerAlcoholMl,
  coverageText,
  DEFAULTS,
  DRINKS_PER_FULL_CUP,
  DRINKS_PER_HALF_CUP,
  bulkCase,
  grainPlan,
  DEFAULT_FACTS,
  shippingProtection,
  SHIPPING_PROTECTION,
  handleRate,
  mixAbv,
  mixerBottles,
  onSite,
  vodkaPlan,
  SERVINGS_PER_BATCH,
  spiritForTarget,
  rectifiedPlan,
  swap750,
} from "../lib/beverage";

const DOC = readFileSync("context/beverage-management.md", "utf8");
let checks = 0;

/** The document must still print this figure. */
function inDoc(text: string, what: string) {
  checks++;
  assert.ok(
    DOC.includes(text),
    `${what}: the document no longer prints "${text}". Re-read the doc and update lib/beverage.ts to match it.`,
  );
}

/** Computed value matches the document to the precision the document prints. */
function figure(actual: number, printed: string, what: string, tol = 0.005) {
  const expected = Number(printed.replace(/[$,%]/g, ""));
  checks++;
  assert.ok(Math.abs(actual - expected) <= tol, `${what}: module gives ${actual}, doc prints ${printed}`);
  inDoc(printed, what);
}

/** A derived figure the document does not print: within a cent, no text check. */
function near(actual: number, expected: number, what: string, tol = 0.005) {
  checks++;
  assert.ok(Math.abs(actual - expected) <= tol, `${what}: module gives ${actual}, expected ${expected}`);
}

function is(actual: unknown, expected: unknown, what: string) {
  checks++;
  assert.deepStrictEqual(actual, expected, what);
}

const units = (p: ReturnType<typeof vodkaPlan>) => p.lines.map((l) => `${l.units}×${l.product.id}`).join(" + ");

/* ── The batch ───────────────────────────────────────────────────────────── */
figure(BATCH_ABV * 100, "6.00", "batch ABV");
figure(SERVINGS_PER_BATCH, "42.28", "servings per batch, the sizing divisor");
figure(DRINKS_PER_HALF_CUP, "0.83", "standard drinks per half cup");
figure(DRINKS_PER_FULL_CUP, "1.66", "standard drinks per full cup", 0.01);
figure(batchRecipe("grain").waterMl / 1000, "1.37", "grain spirit leaves 1.37 L of water");
figure(batchRecipe("rectified").waterMl / 1000, "1.21", "rectified spirit leaves 1.21 L of water");
figure(batchRecipe("vodka").waterMl / 1000, "0.67", "vodka leaves 0.67 L of water");
for (const s of ["grain", "rectified", "vodka"] as const) {
  near(batchRecipe(s).abv * 100, 6, `${s} still lands at 6.00%`);
}

/* ── City Liquor prices, per mL of alcohol ───────────────────────────────── */
figure(costPerAlcoholMl("vodka-1750"), "$0.0825", "handle per mL", 0.00005);
figure(costPerAlcoholMl("vodka-750"), "$0.0887", "750 mL per mL", 0.00005);
figure(costPerAlcoholMl("vodka-375"), "$0.1004", "375 mL per mL", 0.00005);
figure(costPerAlcoholMl("rectified-700"), "$0.0845", "rectified spirit per mL", 0.00005);
inDoc("$64.95", "handle price");
inDoc("$29.95", "750 mL price");
inDoc("$16.95", "375 mL price");
inDoc("$44.95", "rectified spirit price");

/* ── The bulk case, two real carts, tax per line, shipping protection accepted ─ */
{
  const one = shippedOrder(1, 29.5);
  near(one.hst, 9.04, "one-bottle tax, per line");
  figure(one.protection, "$2.99", "one-bottle shipping protection");
  is(one.protectionEstimated, false, "the one-bottle tier is quoted, not estimated");
  figure(one.total, "$81.62", "one bottle delivered");
  figure(one.perAlcoholMl, "$0.1146", "one bottle per mL", 0.00005);

  const c = bulkCase();
  near(c.hst, 73.95, "12-bottle tax, per line");
  figure(c.protection, "$14.50", "12-bottle shipping protection");
  is(c.protectionEstimated, false, "the 12-bottle tier is quoted, not estimated");
  figure(c.total, "$658.53", "the case delivered");
  figure(c.perAlcoholMl, "$0.0770", "the case per mL", 0.00005);
  figure(c.perBottle, "$54.88", "the case per batch");

  // Other sizes: the 12-bottle per-bottle rate, marked as an estimate.
  const six = shippingProtection(6);
  is([six.amount, six.estimated], [7.25, true], "6 bottles: 6 × $14.50 ÷ 12, an estimate");
  near(SHIPPING_PROTECTION[12] / 12, 1.2083, "protection per bottle at the 12-bottle rate", 0.00005);

  // Declined: the figures the toggle shows when it is off.
  near(shippedOrder(1, 29.5, {}, false).total, 78.63, "one bottle without protection");
  near(bulkCase({}, false).total, 644.03, "the case without protection");
  near(bulkCase({}, false).protection, 0, "no protection line when declined");
  is(caseMinimum({}, false), 8, "without protection the minimum is 8");
  near(caseShippingCeiling({}, false), 143.11, "without protection the ceiling is $143.11", 0);

  // Taxing the sum instead of each line can be a cent off: the reason for per-line.
  near(c.hst, Math.round(479.88 * 0.13 * 100) / 100 + Math.round(89 * 0.13 * 100) / 100, "tax is rounded on each line");

  figure((1 - c.perAlcoholMl / handleRate()) * 100, "6.6%", "the case is 6.6% cheaper per mL", 0.05);
  figure(breakEvenPerShippingDollar(), "0.0921", "break-even n per shipping dollar", 0.00005);
  figure(breakEvenPerShippingDollar() * 89, "8.20", "break-even at $89.00 shipping");
  is(Math.ceil(breakEvenPerShippingDollar() * 89), 9, "so order at least 9");
  figure(caseShippingCeiling(), "$130.27", "shipping ceiling for a 12-bottle order", 0);
  figure(one.perAlcoholMl / handleRate() * 100 - 100, "39%", "one bottle is 39% dearer than the handle", 0.5);
}

/* ── One party: cheapest combination at or above 100% ────────────────────── */
{
  const two = vodkaPlan(DEFAULTS.TWO.batches);
  is(units(two), "3×vodka-1750 + 2×vodka-750", "two floors: 3 handles + 2 × 750 mL");
  figure(two.cost, "$254.75", "two floors at City Liquor");
  inDoc("3,037.5 mL (101.3%)", "two-floor coverage as the doc prints it");
  is(coverageText(two.coverage), "101.3%", "two-floor coverage, rounded normally above 100%");

  const one = vodkaPlan(DEFAULTS.ONE.batches);
  is(units(one), "1×vodka-1750 + 3×vodka-750", "one floor: 1 handle + 3 × 750 mL");
  figure(one.cost, "$154.80", "one floor at City Liquor");
  is(coverageText(one.coverage), "100.0%", "one floor exactly 100.0%");
  // Below 100% it never rounds up to enough.
  is(coverageText(0.9996), "99.9%", "99.96% short never reads as 100.0%");
  is(coverageText(0.94666), "94.7%", "short coverage otherwise rounds normally");
  is(coverageText(1.00004), "100.0%", "just over 100% reads 100.0%");

  const swap = swap750(two)!;
  near(swap.each, 3.95, "each 750 mL swapped for 2 × 375 mL");

  const caseTwo = grainPlan(DEFAULTS.TWO.batches);
  figure(caseTwo.cost, "$274.39", "two floors from the case");
  const caseOne = grainPlan(DEFAULTS.ONE.batches);
  figure(caseOne.cost, "$164.63", "one floor from the case");
  near(grainPlan(DEFAULTS.TWO.batches, {}, false).cost, 268.35, "two floors from the case, protection declined");

  const rTwo = rectifiedPlan(DEFAULTS.TWO.batches);
  is(rTwo.lines[0].units, 6, "rectified spirit two floors: 6 bottles");
  figure(rTwo.cost, "$269.70", "rectified spirit two floors");
  const rOne = rectifiedPlan(DEFAULTS.ONE.batches);
  is(rOne.lines[0].units, 4, "rectified spirit one floor: 4 bottles");
  figure(rOne.cost, "$179.80", "rectified spirit one floor");

  // No plan this module builds is ever under 100%.
  for (let b = 1; b <= 20; b++) {
    for (const p of [vodkaPlan(b), grainPlan(b), rectifiedPlan(b)]) {
      checks++;
      assert.ok(p.coverage >= 1, `${p.label} at ${b} batches covers ${p.coverage}`);
    }
  }
}

/* ── A sale price overrides one calculation and nothing else ─────────────── */
{
  const sale = vodkaPlan(DEFAULTS.TWO.batches, { "vodka-1750": 55 });
  is(sale.overridden, true, "an override is marked");
  checks++;
  assert.ok(sale.cost < 254.75, "and changes the cost");
  is(vodkaPlan(DEFAULTS.TWO.batches).cost, 254.75, "the regular price is untouched afterwards");
}

/* ── Sizing from guests ──────────────────────────────────────────────────── */
is(batchesFor(320, 0, 0.8), 7, "doc example: 320 guests × 0.8 → 7 batches");
figure((320 * 0.8) / SERVINGS_PER_BATCH, "6.05", "doc example: 6.05 before rounding up", 0.005);
is(batchesFor(0, 0, 0.8), 1, "never zero batches");
is(mixerBottles(3), { soda: 6, punch: 6 }, "one floor: 6 × 2 L of each");
is(mixerBottles(5), { soda: 10, punch: 10 }, "two floors: 10 × 2 L of each");

/* ── On site ─────────────────────────────────────────────────────────────── */
{
  const site = onSite(5, 3);
  figure(site.kegDrinks, "516", "keg standard drinks", 0.5);
  figure(site.punchDrinks, "176", "punch standard drinks", 0.5);
  figure(site.totalDrinks, "691", "standard drinks on site", 0.5);
  figure(site.kegShare * 100, "75%", "the kegs carry 75%", 0.5);
}

/* ── ABV calculator ──────────────────────────────────────────────────────── */
{
  const house = mixAbv(0.95, 600 / 0.95, 10_000 - 600 / 0.95);
  checks++;
  assert.ok(Math.abs(house.abv - BATCH_ABV) < 1e-9 && !house.stronger, "the house batch is 6.00% and not 'stronger'");
  const strong = mixAbv(0.95, 1_300, 8_700);
  is(strong.stronger, true, "double the spirit is flagged stronger");
  checks++;
  assert.ok(strong.drinksPerHalfCup > 1.6, "and a half cup is now about two drinks");
  const back = spiritForTarget(BATCH_ABV, 10_000, 0.95);
  checks++;
  assert.ok(Math.abs(back.spiritMl - 600 / 0.95) < 1e-6, "reverse: 6.00% in 10 L needs 632 mL of grain spirit");
  is(spiritForTarget(0.5, 1_000, 0.45).impossible, true, "a target above the spirit's own ABV is impossible");
}

/* ── Mixed spirits and stock ─────────────────────────────────────────────── */
{
  const units = (p: { lines: { product: { id: string }; units: number }[] } | null) =>
    (p?.lines ?? []).map((l) => `${l.units}×${l.product.id}`).join(" + ");

  // Four batches: recommended is one ordinary store; the cheaper mix is offered beneath.
  const four = storeChoice(4 * 600);
  is(units(four.recommended), "2×vodka-1750 + 2×vodka-750 + 1×vodka-375", "four batches, recommended at one ordinary store");
  is(four.recommended?.cost, 206.75, "and costs $206.75");
  is(units(four.cheaper?.plan ?? null), "2×vodka-1750 + 1×vodka-750 + 1×rectified-700", "the rectified mix is offered beneath");
  is(four.cheaper?.saving, 1.95, "$1.95 cheaper");
  is(four.cheaper?.needs, "a flagship location", "and it says which store it needs");
  checks++;
  assert.ok((four.cheaper?.plan.coverage ?? 0) >= 1, "the alternative is still never under 100%");
  // Two floors: nothing beats 3 × 1.75 L + 2 × 750 mL, so nothing is offered.
  const two = storeChoice(5 * 600);
  is(units(two.recommended), "3×vodka-1750 + 2×vodka-750", "two floors stay vodka");
  is(two.cheaper, null, "no cheaper plan, no alternative line");
  is(cheapestInStore(0), null, "nothing short, nothing to buy");
  is(units(cheapestInStore(4 * 600, {}, "ordinary")).includes("rectified"), false, "the ordinary search never includes rectified spirit");

  // Every batch is 600 mL of ethanol in 10 L, however it is blended.
  const everyBatch = (mixes: ReturnType<typeof allocateBatches>["mixes"]) => {
    for (const mix of mixes) {
      const abv = { grain: 0.95, rectified: 0.76, vodka: 0.45 };
      const ethanol = mix.parts.reduce((sum, p) => sum + p.ml * abv[p.spirit], 0);
      const volume = mix.parts.reduce((sum, p) => sum + p.ml, 0) + mix.waterMl + 8_000;
      checks++;
      assert.ok(Math.abs(ethanol - 600) < 1e-6 && Math.abs(volume - 10_000) < 1e-6, "a batch holds 600 mL ethanol in 10 L");
    }
  };

  // Stock drawn first: two grain bottles, the rest bought at one ordinary store.
  const plan = stockPlan(5, { "grain-750": 1_500 });
  is(plan.shortfallMl, 1_575, "2 grain bottles on hand leave 1,575 mL of ethanol short");
  is(units(plan.purchase), "2×vodka-1750", "the shortfall is bought at one ordinary store");
  is(plan.cheaper, null, "nothing cheaper to offer");
  is(plan.short, 0, "the plan fills every batch");
  is(plan.mixes.reduce((sum, m) => sum + m.count, 0), 5, "five batches");
  // Single-spirit first; the remainders blend in the one batch where they meet.
  is(
    plan.mixes.map((m) => `${m.count}:${m.parts.map((p) => p.spirit).join("+")}`).join(" "),
    "2:vodka 2:grain 1:vodka+grain",
    "single-spirit batches where the numbers allow",
  );
  everyBatch(plan.mixes);

  const six = stockPlan(6, { "grain-750": 1_500 });
  is(six.cheaper?.saving, 5, "with more to buy, the flagship mix is offered beneath, $5.00 cheaper");
  everyBatch(six.mixes);

  const blended = allocateBatches(3, [
    { spirit: "vodka", ml: 3_200 },
    { spirit: "rectified", ml: 700 },
  ]);
  is(
    blended.mixes.map((m) => `${m.count}:${m.parts.map((p) => p.spirit).join("+")}`).join(" "),
    "2:vodka 1:rectified+vodka",
    "one blend where the spirits meet",
  );
  everyBatch(blended.mixes);

  // Stock alone covers it: nothing to buy, nothing blended.
  const covered = stockPlan(3, { "grain-750": 2_250 });
  is(covered.purchase, null, "three grain bottles cover a one-floor party");
  is(covered.mixes.length, 1, "three identical grain batches");
  everyBatch(covered.mixes);

  // Partial bottles blend: 300 mL of grain spirit plus vodka.
  const partial = stockPlan(1, { "grain-750": 300, "vodka-1750": 1_750 });
  everyBatch(partial.mixes);
  is(partial.purchase, null, "a handle and an opened grain bottle make one batch");

  // Mixers: buy only the shortfall, sealed bottles only.
  const mixers = mixerShortfall(5, { soda: 9_000, punch: 0 });
  is(mixers.have.soda, 4, "9 L of soda is 4 sealed 2 L bottles");
  is(mixers.buy.soda, 6, "10 needed, 4 on hand, buy 6");
  is(mixers.buy.punch, 10, "no punch, buy all 10");

  // T−14: the case is worth it only at or above the minimum order.
  is(caseMinimum(), 9, "the minimum order is 9 bottles, as the document says");
  is(bulkDecision([5, 4], 0).verdict, "store", "eight short: under the minimum with protection");
  is(bulkDecision([5, 4], 0, {}, false).verdict, "case", "…and enough without it");
  is(bulkDecision([5, 5], 0).verdict, "case", "nine bottles short across two events: order the case");
  is(bulkDecision([5, 4], 1_200).verdict, "store", "six short: City Liquor is cheaper");
  is(bulkDecision([3, 3], 3_600).verdict, "covered", "stock covers both events");
  checks++;
  assert.ok(bulkDecision([5, 5], 0).saving > 0, "the case saves money when it is recommended");
}

// The doc parser: the synced doc is where prices come from; the constants are
// the fallback, so they must equal what the mirror parses to.
{
  const parsed = parseBeverageDoc(DOC);
  checks++;
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.reason);
  if (parsed.ok) {
    checks++;
    assert.deepEqual(parsed.facts, DEFAULT_FACTS, "the fallback constants match the Beverage doc");
    checks++;
    assert.deepEqual(parsed.identity, [], "every product in the doc is one the app knows, at its strength");
    checks++;
    assert.deepEqual(beverageConsistency(DOC, parsed.facts), [], "the doc prints every figure its prices give");
    // A re-verified price with a stale derived figure is caught.
    const moved = DOC.replace("$39.99 per 750 mL bottle", "$41.99 per 750 mL bottle");
    const next = parseBeverageDoc(moved);
    checks++;
    assert.ok(next.ok && next.facts.prices["grain-750"] === 41.99, "a new grain spirit price is read");
    checks++;
    assert.ok(next.ok && beverageConsistency(moved, next.facts).length > 0, "…and its stale derived figures are listed");
  }
  checks++;
  assert.ok(!parseBeverageDoc(DOC.replace(/Twelve bottles/g, "A dozen")).ok, "a lost quote fails the parse");
  checks++;
  assert.ok(!parseBeverageDoc(DOC.replace("13% sales tax", "130% sales tax")).ok, "an absurd tax rate fails the parse");
  checks++;
  assert.ok(!parseBeverageDoc("# Beverage\n\nNothing here.").ok, "an emptied doc fails the parse");
}

console.log(`beverage: all checks passed (${checks} assertions against the document)`);
