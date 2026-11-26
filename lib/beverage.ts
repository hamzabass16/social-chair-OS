/**
 * The beverage maths.
 *
 * Every figure is from **Beverage Management & Analysis** in Drive, mirrored
 * at `context/beverage-management.md`. The prices, sales tax, deposit, shipping and
 * protection are read from the synced doc (`lib/beverage-doc.ts`); the
 * constants here are the fallback, and `check:beverage` keeps them equal to
 * the mirror. Where the
 * document states a rule this file encodes the rule; where it states a number
 * this file either holds it or computes it from a rule the document spells out.
 * `npm run check:beverage` asserts each against the document's own text, so a
 * re-mirrored document that disagrees fails the build.
 *
 * Pure on purpose: the page is an interactive tool, so this runs in the browser.
 *
 * **Regular prices only.** Sales are temporary and must never become a default
 * or a constant. A chair can override a price for one calculation — passed in,
 * labelled, never stored.
 */

/* ── The batch ───────────────────────────────────────────────────────────── */

export const ETHANOL_PER_BATCH_ML = 600;
export const BATCH_VOLUME_ML = 10_000;
export const SODA_PER_BATCH_ML = 4_000;
export const PUNCH_PER_BATCH_ML = 4_000;
export const MIXER_PER_BATCH_ML = SODA_PER_BATCH_ML + PUNCH_PER_BATCH_ML;

/** 600 / 10 000 = 6.00%. */
export const BATCH_ABV = ETHANOL_PER_BATCH_ML / BATCH_VOLUME_ML;

/** A red Solo, poured half full. */
export const SOLO_CUP_ML = 473;
export const SERVING_ML = SOLO_CUP_ML / 2;

/** Canadian standard drink: 13.45 g ÷ 0.789 g/mL. */
export const STANDARD_DRINK_ML = 17.05;

/** 10 000 ÷ 236.5 = 42.28. Sizing divides by this, not by the rounded 42. */
export const SERVINGS_PER_BATCH = BATCH_VOLUME_ML / SERVING_ML;

export const DRINKS_PER_HALF_CUP = (SERVING_ML * BATCH_ABV) / STANDARD_DRINK_ML;
export const DRINKS_PER_FULL_CUP = DRINKS_PER_HALF_CUP * 2;

/** The Manual's defaults by floors. Kegs: the lower bound of 2–3 and 3–4. */
export const DEFAULTS = {
  ONE: { batches: 3, kegs: 2 },
  TWO: { batches: 5, kegs: 3 },
} as const;

export const SERVINGS_PER_GUEST_DEFAULT = 0.8;
/**
 * A planning figure, not a measurement: replace it with your own once the
 * door counts walk-ins as well as approved guests.
 */
export const SERVINGS_PER_GUEST_LAST_SEASON = 0.75;

export const KEG_VOLUME_ML = 58_600;
export const KEG_ABV = 0.05;

/** Display count of servings. The sizing maths keeps the fraction. */
export function servings(batches: number): number {
  return Math.round(batches * SERVINGS_PER_BATCH);
}

/* ── Products ────────────────────────────────────────────────────────────── */

export type ProductId = "vodka-1750" | "vodka-750" | "vodka-375" | "rectified-700" | "grain-750";

export type Product = {
  id: ProductId;
  name: string;
  short: string;
  volumeMl: number;
  abv: number;
  /** Regular price. City Liquor tax-in; Grain spirit before deposit, shipping and sales tax. */
  price: number;
  store?: string;
  url: string;
};

export const PRODUCTS: Record<ProductId, Product> = {
  "vodka-1750": {
    id: "vodka-1750",
    name: "House vodka, 1.75 L",
    short: "1.75 L",
    volumeMl: 1_750,
    abv: 0.45,
    price: 64.95,
    store: "100175",
    url: "https://cityliquor.example/products/house-vodka-1750",
  },
  "vodka-750": {
    id: "vodka-750",
    name: "House vodka, 750 mL",
    short: "750 mL",
    volumeMl: 750,
    abv: 0.45,
    price: 29.95,
    store: "100750",
    url: "https://cityliquor.example/products/house-vodka-750",
  },
  "vodka-375": {
    id: "vodka-375",
    name: "House vodka, 375 mL",
    short: "375 mL",
    volumeMl: 375,
    abv: 0.45,
    price: 16.95,
    store: "100375",
    url: "https://cityliquor.example/products/house-vodka-375",
  },
  "rectified-700": {
    id: "rectified-700",
    name: "Rectified spirit 76",
    short: "700 mL",
    volumeMl: 700,
    abv: 0.76,
    price: 44.95,
    store: "200700",
    url: "https://cityliquor.example/products/rectified-spirit-700",
  },
  "grain-750": {
    id: "grain-750",
    name: "Grain spirit 190",
    short: "750 mL",
    volumeMl: 750,
    abv: 0.95,
    price: 39.99,
    url: "https://spirits-direct.example/products/grain-spirit-750",
  },
};

/**
 * The figures a chair re-verifies each September, read from the Beverage doc
 * (`lib/beverage-doc.ts`). The constants in this file are the fallback, for a
 * doc that does not parse — so last year's prices never outlive the doc.
 */
export type BeverageFacts = {
  prices: Record<ProductId, number>;
  hst: number;
  deposit: number;
  shipping: { 1: { amount: number; carrier: string }; 12: { amount: number; carrier: string } };
  protection: { 1: number; 12: number };
};

/**
 * Per-calculation price overrides, for a sale — never stored — and, under
 * `facts`, the doc's figures they apply on top of.
 */
export type PriceOverrides = Partial<Record<ProductId, number>> & { facts?: BeverageFacts };

export function priceOf(id: ProductId, overrides: PriceOverrides = {}): number {
  return overrides[id] ?? overrides.facts?.prices[id] ?? PRODUCTS[id].price;
}

export function alcoholMl(id: ProductId): number {
  return PRODUCTS[id].volumeMl * PRODUCTS[id].abv;
}

export function costPerAlcoholMl(id: ProductId, overrides: PriceOverrides = {}): number {
  return priceOf(id, overrides) / alcoholMl(id);
}

/** Cents, rounded half up — how a checkout rounds each line. */
export function roundCents(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/* ── Grain spirit from Spirits Direct ────────────────────────────────────────── */

export const SALES_TAX = 0.13;
export const BOTTLE_DEPOSIT = 0.1;

/**
 * Quoted shipping by order size. The carrier changes with the order, so
 * shipping does not scale — quote a real cart before ordering.
 */
export const SHIPPING = {
  1: { amount: 29.5, carrier: "Parcel Expedited" },
  12: { amount: 89, carrier: "Freight Ground" },
} as const;
export const CASE_BOTTLES = 12;

/** The fallback facts: this file's constants, as the doc stood when it was last checked in. */
export const DEFAULT_FACTS: BeverageFacts = {
  prices: Object.fromEntries(Object.values(PRODUCTS).map((p) => [p.id, p.price])) as Record<ProductId, number>,
  hst: SALES_TAX,
  deposit: BOTTLE_DEPOSIT,
  shipping: SHIPPING,
  protection: { 1: 2.99, 12: 14.5 },
};

const factsOf = (overrides: PriceOverrides) => overrides.facts ?? DEFAULT_FACTS;

/**
 * Shipping protection: accepted, because it insures a box of glass against
 * loss, theft and breakage for about 2% of the order. Untaxed. Spirits Direct
 * prices it in tiers, and only two are quoted.
 */
export const SHIPPING_PROTECTION = DEFAULT_FACTS.protection;

/**
 * Protection for an order of `bottles`. Any size but the two quoted is an
 * estimate at the 12-bottle per-bottle rate, and says so.
 */
export function shippingProtection(bottles: number, overrides: PriceOverrides = {}): { amount: number; estimated: boolean } {
  const tiers = factsOf(overrides).protection;
  if (bottles === 1 || bottles === CASE_BOTTLES) return { amount: tiers[bottles], estimated: false };
  return { amount: roundCents((bottles * tiers[CASE_BOTTLES]) / CASE_BOTTLES), estimated: true };
}

/** The quoted shipping for an order of 1 or 12 bottles. */
export function shippingFor(bottles: 1 | 12, overrides: PriceOverrides = {}) {
  return factsOf(overrides).shipping[bottles];
}

export type ShippedOrder = {
  bottles: number;
  goods: number;
  deposit: number;
  shipping: number;
  hst: number;
  /** Zero when declined. */
  protection: number;
  /** True when the protection is not a quoted tier. */
  protectionEstimated: boolean;
  total: number;
  perAlcoholMl: number;
  perBottle: number;
};

/**
 * Sales tax is charged on the bottles and on shipping and **rounded on each line**;
 * the deposit and shipping protection are untaxed. Taxing the sum instead is a
 * cent off on the 12-bottle cart. `protect` defaults to true: the document
 * accepts it, and the calculator's toggle is how the figures without it are seen.
 */
export function shippedOrder(
  bottles: number,
  shipping: number,
  overrides: PriceOverrides = {},
  protect = true,
): ShippedOrder {
  const { hst: rate, deposit: perBottle } = factsOf(overrides);
  const goods = roundCents(bottles * priceOf("grain-750", overrides));
  const deposit = roundCents(bottles * perBottle);
  const hst = roundCents(goods * rate) + roundCents(shipping * rate);
  const cover = protect ? shippingProtection(bottles, overrides) : { amount: 0, estimated: false };
  const total = roundCents(goods + deposit + shipping + hst + cover.amount);
  return {
    bottles,
    goods,
    deposit,
    shipping,
    hst: roundCents(hst),
    protection: cover.amount,
    protectionEstimated: cover.estimated,
    total,
    perAlcoholMl: total / (bottles * alcoholMl("grain-750")),
    perBottle: total / bottles,
  };
}

export function bulkCase(overrides: PriceOverrides = {}, protect = true): ShippedOrder {
  return shippedOrder(CASE_BOTTLES, shippingFor(CASE_BOTTLES, overrides).amount, overrides, protect);
}

/** The City Liquor rate a bulk order has to beat: the 1.75 L handle. */
export function handleRate(overrides: PriceOverrides = {}): number {
  return costPerAlcoholMl("vodka-1750", overrides);
}

/**
 * Minimum order, solved: n = k × S, where
 * (price·n + S)(1 + tax) + deposit·n + protection·n = handle rate × alcohol per bottle × n,
 * protection at the 12-bottle per-bottle rate. The doc prints k and the
 * minimum order it gives. Approximate: protection is priced in tiers.
 * Approximate either way: protection is priced in tiers, not per bottle.
 */
export function breakEvenPerShippingDollar(overrides: PriceOverrides = {}, protect = true): number {
  const { hst, deposit, protection } = factsOf(overrides);
  const perBottleCost =
    priceOf("grain-750", overrides) * (1 + hst) +
    deposit +
    (protect ? protection[CASE_BOTTLES] / CASE_BOTTLES : 0);
  const perBottleValue = handleRate(overrides) * alcoholMl("grain-750");
  return (1 + hst) / (perBottleValue - perBottleCost);
}

/** The most a 12-bottle order's shipping can be and still beat the handle. */
export function caseShippingCeiling(overrides: PriceOverrides = {}, protect = true): number {
  const budget = handleRate(overrides) * CASE_BOTTLES * alcoholMl("grain-750");
  let low = 0;
  let high = 100_000; // cents
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (shippedOrder(CASE_BOTTLES, mid / 100, overrides, protect).total <= budget) low = mid;
    else high = mid - 1;
  }
  return low / 100;
}

/* ── Buying for one party ────────────────────────────────────────────────── */

export type PlanLine = { product: Product; units: number; price: number };

export type Plan = {
  key: "grain" | "store" | "rectified" | "mixed";
  label: string;
  lines: PlanLine[];
  alcoholMl: number;
  cost: number;
  /** 1 is exact. Always ≥ 1 for a plan this module builds. */
  coverage: number;
  /** True when any line uses an overridden (sale) price. */
  overridden: boolean;
  note: string;
};

export function alcoholNeededMl(batches: number): number {
  return batches * ETHANOL_PER_BATCH_ML;
}

function plan(
  key: Plan["key"],
  label: string,
  units: [ProductId, number][],
  needed: number,
  overrides: PriceOverrides,
  note: string,
  cost?: number,
): Plan {
  const lines = units
    .filter(([, n]) => n > 0)
    .map(([id, n]) => ({ product: PRODUCTS[id], units: n, price: priceOf(id, overrides) }));
  const alcohol = lines.reduce((sum, l) => sum + l.units * alcoholMl(l.product.id), 0);
  return {
    key,
    label,
    lines,
    alcoholMl: alcohol,
    cost: roundCents(cost ?? lines.reduce((sum, l) => sum + l.units * l.price, 0)),
    coverage: alcohol / needed,
    overridden: lines.some((l) => overrides[l.product.id] !== undefined),
    note,
  };
}

/** Bottles from the 12-bottle case, costed at the delivered per-bottle rate. */
export function grainPlan(batches: number, overrides: PriceOverrides = {}, protect = true): Plan {
  const needed = alcoholNeededMl(batches);
  const bottles = Math.ceil(needed / alcoholMl("grain-750"));
  const order = bulkCase(overrides, protect);
  const perBottle = order.perBottle;
  return plan(
    "grain",
    "Grain spirit case",
    [["grain-750", bottles]],
    needed,
    overrides,
    `From the 12-bottle case, ${money(order.total)} delivered, ${protect ? "with" : "without"} shipping protection.`,
    bottles * perBottle,
  );
}

/**
 * **The cheapest combination with at least 100% coverage — never nearest.**
 * Searched, not rounded, so a mix of sizes is never short of the batches.
 * Ties go to less waste, then fewer bottles.
 */
export function vodkaPlan(batches: number, overrides: PriceOverrides = {}): Plan {
  const needed = alcoholNeededMl(batches);
  const maxHandles = Math.ceil(needed / alcoholMl("vodka-1750"));
  let best: { units: [ProductId, number][]; cost: number; ml: number; bottles: number } | null = null;
  for (let h = 0; h <= maxHandles; h++) {
    for (let m = 0; m <= 3; m++) {
      for (let s = 0; s <= 3; s++) {
        const ml = h * alcoholMl("vodka-1750") + m * alcoholMl("vodka-750") + s * alcoholMl("vodka-375");
        if (ml < needed) continue;
        const cost = roundCents(
          h * priceOf("vodka-1750", overrides) + m * priceOf("vodka-750", overrides) + s * priceOf("vodka-375", overrides),
        );
        const bottles = h + m + s;
        if (
          !best ||
          cost < best.cost ||
          (cost === best.cost && (ml < best.ml || (ml === best.ml && bottles < best.bottles)))
        ) {
          best = { units: [["vodka-1750", h], ["vodka-750", m], ["vodka-375", s]], cost, ml, bottles };
        }
      }
    }
  }
  return plan(
    "store",
    "City Liquor, vodka",
    best!.units,
    needed,
    overrides,
    "Not every City Liquor carries every size. The 750 mL in particular is often missing.",
  );
}

export function rectifiedPlan(batches: number, overrides: PriceOverrides = {}): Plan {
  const needed = alcoholNeededMl(batches);
  return plan(
    "rectified",
    "Rectified spirit",
    [["rectified-700", Math.ceil(needed / alcoholMl("rectified-700"))]],
    needed,
    overrides,
    "flagship locations only — call ahead.",
  );
}

/**
 * The 750 mL is thin on the shelf and cannot be shipped to store. Each one
 * swaps for 2 × 375 mL: the same alcohol, a few dollars more at regular prices.
 */
export function swap750(store: Plan, overrides: PriceOverrides = {}) {
  const count = store.lines.find((l) => l.product.id === "vodka-750")?.units ?? 0;
  if (count === 0) return null;
  const each = roundCents(2 * priceOf("vodka-375", overrides) - priceOf("vodka-750", overrides));
  return { swaps: count, extra: roundCents(count * each), each, cost: roundCents(store.cost + count * each) };
}

/* ── Sizing ──────────────────────────────────────────────────────────────── */

/**
 * Batches = (approved guests + walk-ins) × servings per guest ÷ servings per batch, up.
 * Approved guests are not attendance, and do not include walk-ins; the
 * walk-ins figure is where a scanner-measured show rate will plug in.
 */
export function batchesFor(guests: number, walkIns: number, perGuest: number): number {
  const people = Math.max(0, guests) + Math.max(0, walkIns);
  return Math.max(1, Math.ceil((people * Math.max(0, perGuest)) / SERVINGS_PER_BATCH));
}

/* ── One batch, by spirit ────────────────────────────────────────────────── */

export type SpiritChoice = "grain" | "rectified" | "vodka";

export const SPIRIT_OF: Record<SpiritChoice, ProductId> = {
  grain: "grain-750",
  rectified: "rectified-700",
  vodka: "vodka-1750",
};

/**
 * Hold the batch at 10 L and the ethanol at 600 mL; only the water moves.
 * Spirit = 600 ÷ ABV; water = 10 L − spirit − 8 L of mixer.
 */
export function batchRecipe(spirit: SpiritChoice) {
  const abv = PRODUCTS[SPIRIT_OF[spirit]].abv;
  const spiritMl = ETHANOL_PER_BATCH_ML / abv;
  return {
    spiritMl,
    sodaMl: SODA_PER_BATCH_ML,
    punchMl: PUNCH_PER_BATCH_ML,
    waterMl: BATCH_VOLUME_ML - spiritMl - MIXER_PER_BATCH_ML,
    abv: ETHANOL_PER_BATCH_ML / BATCH_VOLUME_ML,
  };
}

export function planFor(spirit: SpiritChoice, batches: number, overrides: PriceOverrides = {}, protect = true): Plan {
  if (spirit === "grain") return grainPlan(batches, overrides, protect);
  if (spirit === "rectified") return rectifiedPlan(batches, overrides);
  return vodkaPlan(batches, overrides);
}

/** Soda and punch come in 2 L bottles. */
export const MIXER_BOTTLE_ML = 2_000;
export function mixerBottles(batches: number) {
  return {
    soda: Math.ceil((batches * SODA_PER_BATCH_ML) / MIXER_BOTTLE_ML),
    punch: Math.ceil((batches * PUNCH_PER_BATCH_ML) / MIXER_BOTTLE_ML),
  };
}

/* ── Mixed spirits and stock ────────────────────────────────────────────── */

/*
 * Ethanol is ethanol. A batch needs 600 mL of it in 10 L, and does not
 * care whether it came from one spirit or two — the water absorbs the
 * difference. That is what lets two leftover bottles of Grain spirit be used, with
 * the rest bought at City Liquor.
 */

export const SPIRIT_BY_PRODUCT: Record<ProductId, SpiritChoice> = {
  "grain-750": "grain",
  "rectified-700": "rectified",
  "vodka-1750": "vodka",
  "vodka-750": "vodka",
  "vodka-375": "vodka",
};

const SPIRIT_ABV: Record<SpiritChoice, number> = {
  grain: PRODUCTS["grain-750"].abv,
  rectified: PRODUCTS["rectified-700"].abv,
  vodka: PRODUCTS["vodka-1750"].abv,
};

/**
 * Where a purchase can be made. An **ordinary** City Liquor carries vodka;
 * Rectified spirit is at select flagship locations only, which is a second trip.
 */
export type Store = "ordinary" | "flagship";

/**
 * The cheapest City Liquor purchase holding at least `neededMl` of ethanol. Same rule
 * as the single-spirit plans — never under 100%; ties to less waste, then
 * fewer bottles. `store: "ordinary"` searches vodka sizes only;
 * `"flagship"` adds Rectified spirit, so a mix can come out cheapest.
 */
export function cheapestInStore(
  neededMl: number,
  overrides: PriceOverrides = {},
  store: Store = "ordinary",
): Plan | null {
  if (neededMl <= 1e-6) return null;
  const maxHandles = Math.ceil(neededMl / alcoholMl("vodka-1750"));
  const maxRectified = store === "flagship" ? Math.ceil(neededMl / alcoholMl("rectified-700")) : 0;
  let best: { units: [ProductId, number][]; cost: number; ml: number; bottles: number } | null = null;
  for (let h = 0; h <= maxHandles; h++) {
    for (let m = 0; m <= 3; m++) {
      for (let q = 0; q <= 3; q++) {
        for (let v = 0; v <= maxRectified; v++) {
          const ml =
            h * alcoholMl("vodka-1750") + m * alcoholMl("vodka-750") + q * alcoholMl("vodka-375") + v * alcoholMl("rectified-700");
          if (ml < neededMl - 1e-9) continue;
          const cost = roundCents(
            h * priceOf("vodka-1750", overrides) +
              m * priceOf("vodka-750", overrides) +
              q * priceOf("vodka-375", overrides) +
              v * priceOf("rectified-700", overrides),
          );
          const bottles = h + m + q + v;
          if (
            !best ||
            cost < best.cost ||
            (cost === best.cost && (ml < best.ml || (ml === best.ml && bottles < best.bottles)))
          ) {
            best = {
              units: [["vodka-1750", h], ["vodka-750", m], ["vodka-375", q], ["rectified-700", v]],
              cost,
              ml,
              bottles,
            };
          }
        }
      }
    }
  }
  const spirits = new Set(best!.units.filter(([, n]) => n > 0).map(([id]) => SPIRIT_BY_PRODUCT[id]));
  const mixed = spirits.size > 1;
  return plan(
    mixed ? "mixed" : spirits.has("rectified") ? "rectified" : "store",
    mixed ? "City Liquor, mixed" : spirits.has("rectified") ? "Rectified spirit" : "City Liquor, vodka",
    best!.units,
    neededMl,
    overrides,
    mixed
      ? "Two spirits, blended only in the batch where they meet. Rectified spirit is flagship only — call ahead."
      : "Not every City Liquor carries every size. The 750 mL in particular is often missing.",
  );
}

export type Alternative = { plan: Plan; saving: number; needs: string };

/**
 * **Recommended means one ordinary store.** The recommendation is the cheapest
 * plan a single ordinary City Liquor can fill; a cheaper plan that needs a flagship
 * location is offered beneath it with its saving, never in its place. One
 * The doc's example: four batches, where one rectified bottle in the mix is
 * cheaper and needs a second store.
 */
export function storeChoice(neededMl: number, overrides: PriceOverrides = {}) {
  const recommended = cheapestInStore(neededMl, overrides, "ordinary");
  const anywhere = cheapestInStore(neededMl, overrides, "flagship");
  const cheaper: Alternative | null =
    recommended && anywhere && anywhere.cost < recommended.cost
      ? { plan: anywhere, saving: roundCents(recommended.cost - anywhere.cost), needs: "a flagship location" }
      : null;
  return { recommended, cheaper };
}

export type SpiritPart = { spirit: SpiritChoice; ml: number };
export type BatchMix = { count: number; parts: SpiritPart[]; waterMl: number };

/**
 * Split spirit into batches of 600 mL ethanol each. **Single-spirit batches
 * first**, as many as each spirit's ethanol allows, largest supply first; the
 * remainders blend into the batches that are left, water adjusted so every
 * batch is still 10 L at 6.00%.
 *
 * `short` is the ethanol the last batches lacked — zero for any plan this
 * module builds.
 */
export function allocateBatches(batches: number, spirit: SpiritPart[]) {
  const ethanol = new Map<SpiritChoice, number>();
  for (const part of spirit) {
    ethanol.set(part.spirit, (ethanol.get(part.spirit) ?? 0) + part.ml * SPIRIT_ABV[part.spirit]);
  }
  const bySupply = () => [...ethanol.entries()].sort((a, b) => b[1] - a[1]);
  const mixes: BatchMix[] = [];
  const push = (parts: SpiritPart[]) => {
    const spiritMl = parts.reduce((sum, p) => sum + p.ml, 0);
    const waterMl = BATCH_VOLUME_ML - spiritMl - MIXER_PER_BATCH_ML;
    const last = mixes[mixes.length - 1];
    const same =
      last &&
      last.parts.length === parts.length &&
      last.parts.every((p, i) => p.spirit === parts[i].spirit && Math.abs(p.ml - parts[i].ml) < 0.5);
    if (same) last.count++;
    else mixes.push({ count: 1, parts, waterMl });
  };

  let left = batches;
  for (const [name] of bySupply()) {
    while (left > 0 && ethanol.get(name)! >= ETHANOL_PER_BATCH_ML - 1e-6) {
      push([{ spirit: name, ml: ETHANOL_PER_BATCH_ML / SPIRIT_ABV[name] }]);
      ethanol.set(name, ethanol.get(name)! - ETHANOL_PER_BATCH_ML);
      left--;
    }
  }

  let short = 0;
  for (; left > 0; left--) {
    let need = ETHANOL_PER_BATCH_ML;
    const parts: SpiritPart[] = [];
    for (const [name, available] of bySupply()) {
      if (need <= 1e-6) break;
      const take = Math.min(available, need);
      if (take <= 1e-6) continue;
      parts.push({ spirit: name, ml: take / SPIRIT_ABV[name] });
      ethanol.set(name, available - take);
      need -= take;
    }
    short += Math.max(0, need);
    push(parts);
  }

  const leftover = [...ethanol.entries()]
    .filter(([, e]) => e > 1e-6)
    .map(([name, e]) => ({ spirit: name, ml: e / SPIRIT_ABV[name] }));
  return { mixes, leftover, short };
}

/** Spirit on hand, in mL per product — the tracker's spirit items. */
export type SpiritStock = Partial<Record<ProductId, number>>;

/**
 * The T−2 plan. **Stock is drawn first**, largest supply of ethanol first; the
 * shortfall is bought as the cheapest plan one ordinary City Liquor can fill, with any
 * cheaper plan that needs a flagship location offered beside it. Grain spirit is
 * never in the purchase — two days is too late for Spirits Direct.
 */
export function stockPlan(batches: number, stock: SpiritStock, overrides: PriceOverrides = {}) {
  const need = alcoholNeededMl(batches);
  const onHand = (Object.entries(stock) as [ProductId, number][])
    .filter(([, ml]) => ml > 0)
    .map(([product, ml]) => ({ product, ml, ethanol: ml * PRODUCTS[product].abv }))
    .sort((a, b) => b.ethanol - a.ethanol);
  const stockEthanol = onHand.reduce((sum, s) => sum + s.ethanol, 0);

  let remaining = need;
  const drawn: { product: ProductId; ml: number }[] = [];
  for (const s of onHand) {
    if (remaining <= 1e-6) break;
    const take = Math.min(s.ethanol, remaining);
    drawn.push({ product: s.product, ml: take / PRODUCTS[s.product].abv });
    remaining -= take;
  }

  const { recommended: purchase, cheaper } = storeChoice(remaining, overrides);
  const spirit: SpiritPart[] = [
    ...drawn.map((d) => ({ spirit: SPIRIT_BY_PRODUCT[d.product], ml: d.ml })),
    ...(purchase?.lines ?? []).map((l) => ({
      spirit: SPIRIT_BY_PRODUCT[l.product.id],
      ml: l.units * l.product.volumeMl,
    })),
  ];
  return {
    needMl: need,
    stockEthanolMl: stockEthanol,
    drawn,
    shortfallMl: Math.max(0, remaining),
    purchase,
    /** A cheaper purchase that needs a flagship location, offered beneath. */
    cheaper,
    ...allocateBatches(batches, spirit),
  };
}

/** Mixers against sealed bottles in stock: buy only the shortfall. */
export function mixerShortfall(batches: number, stockMl: { soda: number; punch: number }) {
  const need = mixerBottles(batches);
  const have = {
    soda: Math.floor(Math.max(0, stockMl.soda) / MIXER_BOTTLE_ML),
    punch: Math.floor(Math.max(0, stockMl.punch) / MIXER_BOTTLE_ML),
  };
  return {
    need,
    have,
    buy: { soda: Math.max(0, need.soda - have.soda), punch: Math.max(0, need.punch - have.punch) },
  };
}

/** Fewest bottles a Spirits Direct order must be to beat City Liquor handle. */
export function caseMinimum(overrides: PriceOverrides = {}, protect = true) {
  return Math.ceil(breakEvenPerShippingDollar(overrides, protect) * shippingFor(CASE_BOTTLES, overrides).amount);
}

/**
 * The T−14 call: stock against the next two events' need. The case is worth
 * ordering when the shortfall needs at least the minimum order in bottles;
 * below that, City Liquor at T−2 is cheaper.
 */
export function bulkDecision(
  eventBatches: number[],
  stockEthanolMl: number,
  overrides: PriceOverrides = {},
  protect = true,
) {
  const needMl = eventBatches.reduce((sum, b) => sum + b, 0) * ETHANOL_PER_BATCH_ML;
  const shortMl = Math.max(0, needMl - stockEthanolMl);
  const bottles = Math.ceil(shortMl / alcoholMl("grain-750") - 1e-9);
  const minimum = caseMinimum(overrides, protect);
  if (shortMl <= 1e-6) {
    return { verdict: "covered" as const, needMl, shortMl, bottles: 0, minimum, saving: 0, store: null, rest: null };
  }
  const store = cheapestInStore(shortMl, overrides)!;
  if (bottles < minimum) {
    return { verdict: "store" as const, needMl, shortMl, bottles, minimum, saving: 0, store, rest: null };
  }
  const fromCase = Math.min(bottles, CASE_BOTTLES);
  const rest = cheapestInStore(shortMl - fromCase * alcoholMl("grain-750"), overrides);
  return {
    verdict: "case" as const,
    needMl,
    shortMl,
    bottles,
    minimum,
    // Against the same shortfall at City Liquor. The case's spare bottles carry to
    // the events after, so only the bottles used are charged here.
    saving: roundCents(store.cost - fromCase * bulkCase(overrides, protect).perBottle - (rest?.cost ?? 0)),
    store,
    rest,
  };
}

/* ── On site ─────────────────────────────────────────────────────────────── */

/** The kegs carry most of the alcohol; the punch is the smaller decision. */
export function onSite(batches: number, kegs: number) {
  const kegEthanol = kegs * KEG_VOLUME_ML * KEG_ABV;
  const punchEthanol = alcoholNeededMl(batches);
  const total = kegEthanol + punchEthanol;
  return {
    kegDrinks: kegEthanol / STANDARD_DRINK_ML,
    punchDrinks: punchEthanol / STANDARD_DRINK_ML,
    totalDrinks: total / STANDARD_DRINK_ML,
    totalMl: kegs * KEG_VOLUME_ML + batches * BATCH_VOLUME_ML,
    kegShare: total === 0 ? 0 : kegEthanol / total,
  };
}

/* ── ABV calculator ──────────────────────────────────────────────────────── */

export type MixResult = {
  totalMl: number;
  alcoholMl: number;
  abv: number;
  drinksPerHalfCup: number;
  drinksPerFullCup: number;
  servings: number;
  /** Stronger than the house batch — said plainly on the page. */
  stronger: boolean;
};

/** Forward: what a mix comes out at. ABV as a fraction (0.45, not 45). */
export function mixAbv(spiritAbv: number, spiritMl: number, otherMl: number): MixResult {
  const totalMl = Math.max(0, spiritMl) + Math.max(0, otherMl);
  const alcohol = Math.max(0, spiritMl) * Math.max(0, spiritAbv);
  const abv = totalMl === 0 ? 0 : alcohol / totalMl;
  const half = (SERVING_ML * abv) / STANDARD_DRINK_ML;
  return {
    totalMl,
    alcoholMl: alcohol,
    abv,
    drinksPerHalfCup: half,
    drinksPerFullCup: half * 2,
    servings: totalMl / SERVING_ML,
    stronger: abv > BATCH_ABV + 0.00005,
  };
}

/** Reverse: how much spirit makes a target strength in a given total volume. */
export function spiritForTarget(targetAbv: number, totalMl: number, spiritAbv: number) {
  const spiritMl = spiritAbv > 0 ? (Math.max(0, targetAbv) * Math.max(0, totalMl)) / spiritAbv : 0;
  return {
    spiritMl,
    otherMl: totalMl - spiritMl,
    /** The target is stronger than the spirit itself can reach. */
    impossible: targetAbv > spiritAbv || spiritMl > totalMl,
  };
}

/* ── Formatting shared with the page ─────────────────────────────────────── */

export function money(value: number): string {
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Coverage to one decimal, rounded normally — except a plan short of 100% never
 * reads as 100.0%. The rule exists so a short plan cannot look like enough:
 * 99.96% shows as 99.9%. Above 100% rounding cannot mislead, so 100.698% shows
 * as 100.7%, as the document prints it.
 */
export function coverageText(coverage: number): string {
  const shown = Math.round(coverage * 1000) / 10;
  return `${(coverage < 1 ? Math.min(shown, 99.9) : shown).toFixed(1)}%`;
}
