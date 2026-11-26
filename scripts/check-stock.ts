/**
 * The stock ledger's arithmetic. Current stock is derived, never stored, so
 * this is the one place a wrong sign would otherwise go unnoticed.
 */
import { ethanolMl, formatStock, formatVariance, onHand, toBase, type LedgerEntry } from "@/lib/stock";

let failed = 0;
function is(actual: unknown, expected: unknown, what: string) {
  if (actual === expected) return;
  failed++;
  console.error(`FAIL ${what}: expected ${String(expected)}, got ${String(actual)}`);
}

const at = (day: number) => new Date(Date.UTC(2026, 8, day, 12));
const e = (kind: LedgerEntry["kind"], quantity: number, day: number): LedgerEntry => ({
  kind,
  quantity,
  recordedAt: at(day),
});

// No count yet: movements from zero.
is(onHand([e("PURCHASE", 3_500, 1), e("USED", 1_583, 2)]), 1_917, "movements alone");
// The latest count resets; only what follows it applies.
is(
  onHand([e("PURCHASE", 9_000, 1), e("COUNT", 2_000, 3), e("USED", 500, 4), e("PURCHASE", 1_750, 5)]),
  3_250,
  "latest count plus movements after it",
);
// Order is by time, not by array position.
is(onHand([e("USED", 500, 4), e("COUNT", 2_000, 3), e("COUNT", 100, 1)]), 1_500, "sorted by recordedAt");
// Corrections are signed; a ledger that goes negative stays negative.
is(onHand([e("COUNT", 10, 1), e("CORRECTION", -4, 2), e("USED", 8, 3)]), -2, "signed correction, negative shown");

const bottle = { unit: "ML" as const, purchaseUnit: "bottle", unitSize: 1_750 };
const mixer = { unit: "ML" as const, purchaseUnit: "bottle", unitSize: 2_000 };
const cup = { unit: "COUNT" as const, purchaseUnit: "cup", unitSize: 1 };
is(formatStock(5_650, bottle), "3 bottles + 400 mL", "bottles plus a partial");
is(formatStock(1_750, bottle), "1 bottle", "one bottle");
is(formatStock(400, bottle), "400 mL", "a partial alone");
is(formatStock(0, bottle), "0 bottles", "empty");
is(formatStock(24_000, mixer), "12 bottles", "mixers in 2 L bottles");
is(formatStock(240, cup), "240 cups", "counts");
is(formatStock(-400, bottle), "−400 mL", "negative");
is(formatStock(-2_150, bottle), "−(1 bottle + 400 mL)", "negative reads one way");
is(formatVariance(-2_500, bottle), "1 bottle + 750 mL short", "missing");
is(formatVariance(0, cup), "As expected", "no variance");
is(formatVariance(12, cup), "12 cups over", "surplus");
is(toBase(3, 400, bottle), 5_650, "sealed plus opened");
is(ethanolMl(1_500, "grain-750"), 1_425, "ethanol in stock");
is(ethanolMl(1_500, null), 0, "no product, no ethanol");

if (failed > 0) {
  console.error(`\n${failed} stock check${failed === 1 ? "" : "s"} failed.`);
  process.exit(1);
}
console.log("check:stock: all passed");
