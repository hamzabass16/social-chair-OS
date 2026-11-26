import { PRODUCTS, type ProductId } from "@/lib/beverage";

/*
 * Stock arithmetic. Pure and client-safe, like lib/beverage.ts: the count form
 * shows variance as it is typed, and `npm run check:stock` runs it bare.
 */

export type LedgerKind = "PURCHASE" | "USED" | "COUNT" | "CORRECTION";

export type LedgerEntry = {
  kind: LedgerKind;
  quantity: number;
  recordedAt: Date | string;
};

export type ItemShape = {
  unit: "ML" | "COUNT";
  purchaseUnit: string;
  unitSize: number;
};

/**
 * What the ledger says is on hand: the latest COUNT, plus every movement after
 * it. With no count yet, the movements alone, from zero.
 *
 * Can go negative — more recorded as used than was ever bought. That is shown,
 * not clamped: it means a purchase was never recorded, and hiding it at zero
 * would hide the gap.
 */
export function onHand(entries: LedgerEntry[]) {
  const ordered = [...entries].sort(
    (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime(),
  );
  let lastCount = -1;
  ordered.forEach((entry, index) => {
    if (entry.kind === "COUNT") lastCount = index;
  });

  let quantity = lastCount >= 0 ? ordered[lastCount].quantity : 0;
  for (const entry of ordered.slice(lastCount + 1)) {
    if (entry.kind === "PURCHASE") quantity += entry.quantity;
    else if (entry.kind === "USED") quantity -= entry.quantity;
    else if (entry.kind === "CORRECTION") quantity += entry.quantity;
  }
  return quantity;
}

/** Physically there, minus what the ledger expected. Negative is missing. */
export function variance(counted: number, expected: number) {
  return counted - expected;
}

function plural(word: string, n: number) {
  if (n === 1) return word;
  return /(s|x|ch|sh)$/.test(word) ? `${word}es` : `${word}s`;
}

/**
 * Base units to purchase units: "3 bottles + 400 mL", "12 bottles", "240 cups".
 * A remainder is shown in the base unit because that is how it was measured.
 */
export function formatStock(quantity: number, item: ItemShape) {
  const sign = quantity < 0 ? "−" : "";
  const q = Math.abs(quantity);
  const whole = Math.floor(q / item.unitSize);
  const rest = q - whole * item.unitSize;
  const loose = item.unit === "ML" ? `${rest.toLocaleString("en-US")} mL` : `${rest} loose`;

  if (item.unitSize === 1) return `${sign}${whole.toLocaleString("en-US")} ${plural(item.purchaseUnit, whole)}`;
  if (whole === 0 && rest === 0) return `0 ${plural(item.purchaseUnit, 0)}`;
  if (rest === 0) return `${sign}${whole} ${plural(item.purchaseUnit, whole)}`;
  if (whole === 0) return `${sign}${loose}`;
  const both = `${whole} ${plural(item.purchaseUnit, whole)} + ${loose}`;
  return sign ? `−(${both})` : both;
}

/**
 * A variance in words. "−1 bottle + 750 mL" reads two ways; "1 bottle + 750 mL
 * short" reads one.
 */
export function formatVariance(delta: number, item: ItemShape) {
  if (delta === 0) return "As expected";
  return `${formatStock(Math.abs(delta), item)} ${delta < 0 ? "short" : "over"}`;
}

/** Whole purchase units plus a loose remainder, back to base units. */
export function toBase(whole: number, loose: number, item: Pick<ItemShape, "unitSize">) {
  return whole * item.unitSize + loose;
}

/** The ethanol a spirit item's stock holds, for planning against a batch. */
export function ethanolMl(quantity: number, product: string | null) {
  if (!product || !(product in PRODUCTS)) return 0;
  return quantity * PRODUCTS[product as ProductId].abv;
}
